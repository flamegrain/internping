"""
Lightweight Link Health & Dead-Posting Checker (backend/check_dead_links.py)

Checks active postings (prioritizing user-reported closed URLs, ATS URLs,
and oldest-verified rows) for definitive closure signals:
  - Public ATS JSON API returns HTTP 404 / 410 or unlisted status
  - Standard HTTP GET/HEAD returns 404 / 410
  - HTML body contains unambiguous closed-posting banners
    (e.g. "This job is no longer available", "no longer accepting applications")

Confirmed closed rows are updated to status='closed' so students do not waste
time clicking dead links between full daily crawls.
"""

import logging
import os
import re
import sqlite3
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from typing import Dict, Optional, Tuple

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if not __package__:
    VENV_SITE = os.path.join(ROOT_DIR, "venv", "lib", "python3.11", "site-packages")
    for p in (BACKEND_DIR, ROOT_DIR, VENV_SITE):
        if os.path.exists(p) and p not in sys.path:
            sys.path.insert(0, p)

import requests

if __package__:
    from .enrich_community_ats import parse_ats_target, fetch_single_ats_enrichment
else:
    from enrich_community_ats import parse_ats_target, fetch_single_ats_enrichment

DB_PATH = os.path.join(BACKEND_DIR, "database.db")

CLOSED_TEXT_PATTERNS = [
    re.compile(r"this\s+job\s+(?:is\s+)?no\s+longer\s+available", re.IGNORECASE),
    re.compile(r"no\s+longer\s+accepting\s+applications", re.IGNORECASE),
    re.compile(r"(?:position|job|opening|requisition)\s+has\s+been\s+(?:filled|closed)", re.IGNORECASE),
    re.compile(r"the\s+job\s+you\s+are\s+looking\s+for\s+is\s+no\s+longer\s+open", re.IGNORECASE),
    re.compile(r"sorry,\s+this\s+(?:job|position)\s+(?:has\s+expired|was\s+not\s+found)", re.IGNORECASE),
    re.compile(r"job\s+posting\s+has\s+expired", re.IGNORECASE),
]

HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
}


def verify_url_liveness(url: str, role: str = "", timeout: int = 8) -> Tuple[str, str]:
    """
    Lightweight verification of whether a posting URL is still live or definitively closed.
    Returns tuple (state, reason) where state is:
      - 'confirmed_closed': definitive 404/410, ATS unlisted, or closed banner text
      - 'still_active': confirmed live (200 OK without closed banner)
      - 'unknown': timeout, 403 bot protection, or transient error (never falsely closes!)
    """
    if not url or not url.startswith("http"):
        return "unknown", "Invalid URL"

    # 1. Prefer deterministic ATS JSON check whenever supported
    if parse_ats_target(url):
        res = fetch_single_ats_enrichment(url, role=role, timeout=timeout)
        if res is not None:
            if res.get("status") == "closed":
                return "confirmed_closed", res.get("reason") or "ATS returned closed/unlisted"
            return "still_active", f"ATS ({res.get('provider')}) confirmed active"

    # 2. Fallback lightweight HTTP check
    try:
        resp = requests.get(url, headers=HTTP_HEADERS, timeout=timeout, allow_redirects=True)
        if resp.status_code in (404, 410):
            return "confirmed_closed", f"HTTP {resp.status_code}"
        if resp.status_code in (401, 403, 429, 500, 502, 503):
            return "unknown", f"HTTP {resp.status_code} (inconclusive)"
        if resp.status_code == 200:
            body_head = (resp.text or "")[:120000]
            for pat in CLOSED_TEXT_PATTERNS:
                m = pat.search(body_head)
                if m:
                    return "confirmed_closed", f"Matched closed banner: '{m.group(0)}'"
            return "still_active", "HTTP 200 OK"
    except Exception as exc:
        return "unknown", f"Request error: {exc}"

    return "unknown", "Inconclusive"


def run_dead_link_check(conn: sqlite3.Connection, max_items: int = 120, max_workers: int = 8) -> Dict[str, int]:
    """
    Checks pending user closed reports first, then oldest-verified active postings.
    """
    cur = conn.cursor()
    stats = {"checked": 0, "confirmed_closed": 0, "still_active": 0, "unknown": 0}

    # Check if closedreport table exists
    tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    reported_ids = []
    if "closedreport" in tables:
        reported_ids = [
            r[0]
            for r in cur.execute(
                "SELECT DISTINCT internship_id FROM closedreport WHERE verified_status = 'pending'"
            ).fetchall()
        ]

    rows = []
    seen_ids = set()
    if reported_ids:
        placeholders = ",".join("?" for _ in reported_ids)
        for r in cur.execute(
            f"SELECT id, role, url FROM internship WHERE status = 'active' AND id IN ({placeholders})",
            reported_ids,
        ).fetchall():
            rows.append(r)
            seen_ids.add(r["id"])

    remaining = max(0, max_items - len(rows))
    if remaining > 0:
        for r in cur.execute(
            """
            SELECT id, role, url
            FROM internship
            WHERE status = 'active'
            ORDER BY last_verified_at ASC
            LIMIT ?
            """,
            (remaining,),
        ).fetchall():
            if r["id"] not in seen_ids:
                rows.append(r)
                seen_ids.add(r["id"])

    if not rows:
        return stats

    def _check(row):
        state, reason = verify_url_liveness(row["url"], role=row["role"], timeout=8)
        return row["id"], state, reason

    results = []
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = [executor.submit(_check, r) for r in rows]
        for fut in as_completed(futures):
            try:
                results.append(fut.result())
            except Exception:
                pass

    now_iso = datetime.utcnow().isoformat()
    for job_id, state, reason in results:
        stats["checked"] += 1
        if state == "confirmed_closed":
            stats["confirmed_closed"] += 1
            cur.execute(
                """
                UPDATE internship
                SET status = 'closed', status_authority = 'public_ats', last_verified_at = ?
                WHERE id = ?
                """,
                (now_iso, job_id),
            )
            if "closedreport" in tables:
                cur.execute(
                    "UPDATE closedreport SET verified_status = 'confirmed_closed' WHERE internship_id = ?",
                    (job_id,),
                )
        elif state == "still_active":
            stats["still_active"] += 1
            cur.execute(
                "UPDATE internship SET last_verified_at = ? WHERE id = ?",
                (now_iso, job_id),
            )
            if "closedreport" in tables:
                cur.execute(
                    "UPDATE closedreport SET verified_status = 'still_active' WHERE internship_id = ? AND verified_status = 'pending'",
                    (job_id,),
                )
        else:
            stats["unknown"] += 1

    conn.commit()
    logging.info(
        f"[Link Health] Checked={stats['checked']}, closed={stats['confirmed_closed']}, "
        f"active={stats['still_active']}, unknown={stats['unknown']}"
    )
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    max_n = 120
    for arg in sys.argv[1:]:
        if arg.startswith("--limit="):
            max_n = int(arg.split("=", 1)[1])
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        run_dead_link_check(conn, max_items=max_n)
    finally:
        conn.close()
