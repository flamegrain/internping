#!/usr/bin/env python3
"""
InternPing (实习雷达) — IndexNow Publisher (Bing / ChatGPT Search / DuckDuckGo / Yandex)

Notifies https://api.indexnow.org/indexnow of live SSR URLs so Microsoft Bing and
partner search engines index new and updated internship pages within hours.

Modes:
  --mode full   : Fetches https://internping.com/sitemap.xml and submits all live URLs.
  --mode daily  : Submits core hub/category URLs + newly discovered jobs (last 48h)
                  and their company SSR pages from backend/database.db.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

HOST = "internping.com"
SITE_URL = f"https://{HOST}"
INDEXNOW_KEY = "1387e3c6a73947eae89658f5f74ec17b"
KEY_LOCATION = f"{SITE_URL}/{INDEXNOW_KEY}.txt"
INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow"
MAX_BATCH_SIZE = 10000

CORE_HUB_URLS = [
    f"{SITE_URL}/",
    f"{SITE_URL}/?lang=zh",
    f"{SITE_URL}/categories",
    f"{SITE_URL}/categories/swe-intern",
    f"{SITE_URL}/categories/ai-intern",
    f"{SITE_URL}/categories/quant-intern",
    f"{SITE_URL}/categories/data-intern",
    f"{SITE_URL}/categories/research-intern",
    f"{SITE_URL}/companies",
    f"{SITE_URL}/digest/latest",
]


def slugify_company(name: str) -> str:
    s = (name or "").lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:80]


def collect_full_sitemap_urls(sitemap_url: str) -> list[str]:
    req = urllib.request.Request(
        sitemap_url,
        headers={"User-Agent": "InternPing-IndexNow/1.0"},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        xml_text = resp.read().decode("utf-8", errors="replace")
    root = ET.fromstring(xml_text)
    ns = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    urls = [
        el.text.strip()
        for el in root.findall("sm:url/sm:loc", ns)
        if el.text and el.text.strip().startswith(SITE_URL)
    ]
    return list(dict.fromkeys(urls))


def collect_daily_urls(db_path: Path, lookback_days: int = 2) -> list[str]:
    urls: list[str] = list(CORE_HUB_URLS)
    if not db_path.exists():
        return urls

    conn = sqlite3.connect(str(db_path))
    try:
        cur = conn.cursor()
        rows = cur.execute(
            """
            SELECT id, company
            FROM internship
            WHERE status = 'active'
              AND job_type IN ('internship', 'co-op', 'fellowship')
              AND first_seen_at >= datetime('now', ?)
            ORDER BY first_seen_at DESC, id DESC
            LIMIT 1000
            """,
            (f"-{int(lookback_days)} days",),
        ).fetchall()

        seen_cos: set[str] = set()
        for job_id, company in rows:
            urls.append(f"{SITE_URL}/jobs/{int(job_id)}")
            slug = slugify_company(company)
            if slug and slug not in seen_cos:
                seen_cos.add(slug)
                urls.append(f"{SITE_URL}/companies/{slug}")
    finally:
        conn.close()

    return list(dict.fromkeys(urls))


def verify_key_live() -> bool:
    req = urllib.request.Request(
        KEY_LOCATION,
        headers={"User-Agent": "InternPing-IndexNow/1.0"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = resp.read().decode("utf-8", errors="replace").strip()
        return resp.status == 200 and body == INDEXNOW_KEY


def submit_batch(urls: list[str], dry_run: bool = False) -> tuple[int, str]:
    payload = {
        "host": HOST,
        "key": INDEXNOW_KEY,
        "keyLocation": KEY_LOCATION,
        "urlList": urls,
    }
    if dry_run:
        print(f"[DRY-RUN] Would submit {len(urls)} URLs to {INDEXNOW_ENDPOINT}")
        for sample in urls[:10]:
            print(f"  - {sample}")
        return 200, "dry-run"

    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        INDEXNOW_ENDPOINT,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "User-Agent": "InternPing-IndexNow/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8", errors="replace").strip()
            return resp.status, body
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace").strip()
        return exc.code, body


def main() -> int:
    parser = argparse.ArgumentParser(description="Submit InternPing URLs to IndexNow.")
    parser.add_argument(
        "--mode",
        choices=["full", "daily"],
        default="daily",
        help="'full' submits every URL from live sitemap.xml; 'daily' submits hubs + recent drops.",
    )
    parser.add_argument("--days", type=int, default=2, help="Lookback days for --mode daily (default: 2).")
    parser.add_argument("--dry-run", action="store_true", help="Print URLs without calling IndexNow.")
    parser.add_argument("--soft-fail", action="store_true", help="Exit 0 on transient network/API errors (for CI).")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    db_path = repo_root / "backend" / "database.db"

    try:
        if not args.dry_run:
            if not verify_key_live():
                msg = f"IndexNow key verification failed at {KEY_LOCATION}"
                print(f"[ERROR] {msg}", file=sys.stderr)
                return 0 if args.soft_fail else 1
            print(f"[OK] Verified live IndexNow key at {KEY_LOCATION}")

        if args.mode == "full":
            urls = collect_full_sitemap_urls(f"{SITE_URL}/sitemap.xml")
        else:
            urls = collect_daily_urls(db_path, lookback_days=args.days)

        if not urls:
            print("[INFO] No URLs to submit.")
            return 0

        print(f"[INFO] Collected {len(urls)} URLs (mode={args.mode})")

        all_ok = True
        for i in range(0, len(urls), MAX_BATCH_SIZE):
            batch = urls[i : i + MAX_BATCH_SIZE]
            status, body = submit_batch(batch, dry_run=args.dry_run)
            print(f"[INDEXNOW] Batch {i // MAX_BATCH_SIZE + 1}: submitted {len(batch)} URLs -> HTTP {status} {body[:200]}")
            if status not in (200, 202):
                all_ok = False

        if not all_ok:
            return 0 if args.soft_fail else 1
        return 0
    except Exception as exc:
        print(f"[WARN] IndexNow submission error: {exc}", file=sys.stderr)
        return 0 if args.soft_fail else 1


if __name__ == "__main__":
    raise SystemExit(main())
