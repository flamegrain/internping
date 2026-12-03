"""
Community ATS Enrichment Pipeline (backend/enrich_community_ats.py)

Inspects active `community_verified` postings whose application URLs point to
public ATS endpoints (Greenhouse, Lever, Ashby, SmartRecruiters, Workday CXS),
fetches the authoritative posting JSON directly from the employer's ATS API,
and enriches:
  - Authentic employer `posted_at`
  - Structured compensation (`salary`, `salary_min/max`, `salary_period`, `currency`) + verbatim quote
  - Structured skills (`required_skills`, `preferred_skills`) + verbatim quotes
  - Auditable `visa_status` & `visa_evidence` (preserving existing flags if richer)
  - Auditable `degree_level` & `degree_evidence`
  - Dead-link auto-closure when the ATS API definitively returns HTTP 404/410
    or marks the posting unlisted.

Upon successful live ATS verification, promotes `source_type` to `public_ats`
and appends `ats_enriched_<provider>` to `sources_list` so audit checks and
subsequent syncs treat the employer-verified metadata authoritatively.
"""

import html
import json
import logging
import os
import re
import sqlite3
import sys
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlparse

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if not __package__:
    VENV_SITE = os.path.join(ROOT_DIR, "venv", "lib", "python3.11", "site-packages")
    for p in (BACKEND_DIR, ROOT_DIR, VENV_SITE):
        if os.path.exists(p) and p not in sys.path:
            sys.path.insert(0, p)

import requests
from bs4 import BeautifulSoup

if __package__:
    from . import data_quality as dq
else:
    import data_quality as dq

DB_PATH = os.path.join(BACKEND_DIR, "database.db")

CUSTOM_DOMAIN_GREENHOUSE_BOARDS: Dict[str, str] = {
    "careers.withwaymo.com": "waymo",
    "withwaymo.com": "waymo",
    "c3.ai": "c3iot",
    "www.c3.ai": "c3iot",
    "stripe.com": "stripe",
    "www.databricks.com": "databricks",
    "databricks.com": "databricks",
    "scale.com": "scaleai",
    "www.figma.com": "figma",
    "figma.com": "figma",
    "www.pinterestcareers.com": "pinterest",
    "careers.duolingo.com": "duolingo",
    "www.cloudflare.com": "cloudflare",
    "careers.nintendo.com": "nintendo",
    "lucidmotors.com": "lucidmotors",
    "www.lucidmotors.com": "lucidmotors",
    "sambanova.ai": "sambanovasystems",
    "www.sambanova.ai": "sambanovasystems",
    "www.riotgames.com": "riotgames",
    "riotgames.com": "riotgames",
    "www.calicolabs.com": "calicolabs",
    "careers.roblox.com": "roblox",
    "careers.formlabs.com": "formlabs",
    "www.hudsonrivertrading.com": "hudsonrivertrading",
    "www.mongodb.com": "mongodb",
    "www.rubrik.com": "rubrik",
    "www.weareroku.com": "roku",
    "www.zipline.com": "flyzipline",
    "amperity.com": "amperity",
    "www.biodesix.com": "biodesix",
    "pqshield.com": "pqshield",
    "www.acadian-asset.com": "acadianassetmanagement",
    "peakenergy.com": "peakenergy",
    "triafed.com": "triafederal",
    "www.playfly.com": "playflysports",
    "boards.greenhouse.io": "",
}

DEFAULT_HEADERS = {
    "Accept": "application/json",
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
}


def _strip_html(raw_html: str) -> str:
    if not raw_html:
        return ""
    unescaped = html.unescape(raw_html)
    soup = BeautifulSoup(unescaped, "html.parser")
    return soup.get_text(" ", strip=True)


def parse_ats_target(url: str) -> Optional[Dict[str, str]]:
    """
    Identifies whether a job URL belongs to a supported public ATS JSON API
    and extracts its provider + routing parameters.
    """
    if not url:
        return None
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return None

    host = parsed.netloc.lower()
    path = parsed.path.rstrip("/")
    query_dict = {k.lower(): v for k, v in parse_qsl(parsed.query)}

    # 1. Greenhouse direct board URL
    m_gh = re.match(r"^/([^/]+)/jobs/(\d+)", path)
    if "greenhouse.io" in host and m_gh:
        return {
            "provider": "greenhouse",
            "board": m_gh.group(1),
            "job_id": m_gh.group(2),
        }

    # 1b. Custom domain with ?gh_jid=
    if "gh_jid" in query_dict and re.fullmatch(r"\d+", str(query_dict["gh_jid"]).strip()):
        mapped_board = CUSTOM_DOMAIN_GREENHOUSE_BOARDS.get(host)
        if mapped_board:
            return {
                "provider": "greenhouse",
                "board": mapped_board,
                "job_id": str(query_dict["gh_jid"]).strip(),
            }

    # 2. Lever (US & EU)
    if "lever.co" in host:
        m_lv = re.match(
            r"^/([^/]+)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
            path,
            re.IGNORECASE,
        )
        if m_lv:
            region = "eu" if ".eu." in host else "us"
            return {
                "provider": "lever",
                "site": m_lv.group(1),
                "job_id": m_lv.group(2).lower(),
                "region": region,
            }

    # 3. Ashby
    if "ashbyhq.com" in host:
        m_ash = re.match(
            r"^/([^/]+)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
            path,
            re.IGNORECASE,
        )
        if m_ash:
            return {
                "provider": "ashby",
                "board": m_ash.group(1),
                "job_id": m_ash.group(2).lower(),
            }

    # 4. SmartRecruiters
    if "smartrecruiters.com" in host:
        m_sr = re.match(r"^/([^/]+)/(\d+)", path)
        if m_sr:
            return {
                "provider": "smartrecruiters",
                "company_id": m_sr.group(1),
                "job_id": m_sr.group(2),
            }

    # 5. Workday CXS
    if "myworkdayjobs.com" in host:
        m_wd = re.match(
            r"^(?:/[a-z]{2}-[A-Z]{2})?/([^/]+)/(?:job|details)/(.+)$",
            path,
        )
        if m_wd:
            tenant = host.split(".")[0]
            return {
                "provider": "workday",
                "host": f"{parsed.scheme}://{host}",
                "tenant": tenant,
                "site": m_wd.group(1),
                "job_path": f"/job/{m_wd.group(2)}",
            }

    return None


def _build_enriched_fields(
    role: str,
    job_url: str,
    plain_text: str,
    posted_at: Optional[datetime],
    provider: str,
    source_id: Optional[str] = None,
    structured_salary: Optional[Dict[str, Any]] = None,
    ashby_comp_override: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    comp = ashby_comp_override or dq.extract_structured_compensation(plain_text, structured_salary)
    skills = dq.extract_structured_skills(plain_text)
    role_category, category_evidence = dq.classify_role_category(role, plain_text)
    degree_level, degree_evidence = dq.classify_degree_level(role, plain_text)
    season_term = dq.classify_season_term(role, plain_text, source_id)
    visa_info = dq.classify_visa_status(plain_text, job_url)

    evidence_dict: Dict[str, str] = {}
    if comp.get("salary_quote"):
        evidence_dict["salary_quote"] = comp["salary_quote"]
    if skills.get("required_skills_quote"):
        evidence_dict["required_skills_quote"] = skills["required_skills_quote"]
    if skills.get("preferred_skills_quote"):
        evidence_dict["preferred_skills_quote"] = skills["preferred_skills_quote"]

    return {
        "provider": provider,
        "status": "active",
        "posted_at": posted_at,
        "salary": comp.get("salary"),
        "salary_min": comp.get("salary_min"),
        "salary_max": comp.get("salary_max"),
        "salary_period": comp.get("salary_period"),
        "currency": comp.get("currency"),
        "required_skills": skills.get("required_skills"),
        "preferred_skills": skills.get("preferred_skills"),
        "extraction_evidence": json.dumps(evidence_dict) if evidence_dict else None,
        "role_category": role_category,
        "category_evidence": category_evidence,
        "degree_level": degree_level,
        "degree_evidence": degree_evidence,
        "season_term": season_term,
        "visa_status": visa_info["visa_status"],
        "visa_evidence": visa_info["visa_evidence"],
        "visa_source_url": visa_info["visa_source_url"],
        "visa_verified_at": visa_info["visa_verified_at"],
    }


def fetch_single_ats_enrichment(
    url: str,
    role: str,
    session: Optional[requests.Session] = None,
    ashby_cache: Optional[Dict[str, Optional[Dict[str, Any]]]] = None,
    timeout: Any = (4, 8),
    host_rate_guard: Optional[Dict[str, Any]] = None,
    source_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Fetches live JSON metadata for a single ATS posting URL.
    Returns:
      - dict with status="active" and enriched fields when found & open
      - dict with status="closed" when ATS API definitively returns 404/410 or unlisted
      - None when unsupported URL or transient network error
    """
    target = parse_ats_target(url)
    if not target:
        return None

    sess = session or requests.Session()
    provider = target["provider"]

    try:
        if provider == "greenhouse":
            api_url = f"https://boards-api.greenhouse.io/v1/boards/{target['board']}/jobs/{target['job_id']}"
            resp = sess.get(api_url, headers=DEFAULT_HEADERS, timeout=timeout)
            if resp.status_code in (404, 410):
                return {"provider": "greenhouse", "status": "closed", "reason": f"Greenhouse HTTP {resp.status_code}"}
            if resp.status_code != 200:
                return None
            job = resp.json()
            plain_text = _strip_html(job.get("content") or "")
            for meta in (job.get("metadata") or []):
                if isinstance(meta, dict) and meta.get("value"):
                    plain_text += f" {meta.get('name', '')}: {meta.get('value')}"
            pub_str = job.get("first_published") or job.get("updated_at")
            posted_at = None
            if pub_str:
                try:
                    posted_at = datetime.fromisoformat(pub_str.replace("Z", "+00:00")).replace(tzinfo=None)
                except Exception:
                    posted_at = None
            return _build_enriched_fields(
                role=job.get("title") or role,
                job_url=url,
                plain_text=plain_text,
                posted_at=posted_at,
                provider="greenhouse",
            )

        if provider == "lever":
            base = "https://api.eu.lever.co" if target.get("region") == "eu" else "https://api.lever.co"
            api_url = f"{base}/v0/postings/{target['site']}/{target['job_id']}?mode=json"
            resp = sess.get(api_url, headers=DEFAULT_HEADERS, timeout=timeout)
            if resp.status_code in (404, 410):
                return {"provider": "lever", "status": "closed", "reason": f"Lever HTTP {resp.status_code}"}
            if resp.status_code != 200:
                return None
            job = resp.json()
            desc_plain = job.get("descriptionPlain") or _strip_html(job.get("description") or "")
            lists_text = " ".join(
                f"{lst.get('text', '')}: {_strip_html(lst.get('content') or '')}"
                for lst in (job.get("lists") or [])
                if isinstance(lst, dict)
            )
            additional_plain = job.get("additionalPlain") or _strip_html(job.get("additional") or "")
            full_text = f"{desc_plain} {lists_text} {additional_plain}".strip()
            posted_at = None
            created_ms = job.get("createdAt")
            if isinstance(created_ms, (int, float)) and created_ms > 0:
                try:
                    posted_at = datetime.utcfromtimestamp(created_ms / 1000.0)
                except Exception:
                    posted_at = None
            return _build_enriched_fields(
                role=job.get("text") or role,
                job_url=url,
                plain_text=full_text,
                posted_at=posted_at,
                provider="lever",
                structured_salary=job.get("salaryRange"),
            )

        if provider == "ashby":
            board = target["board"]
            board_data = None
            if ashby_cache is not None and board in ashby_cache:
                board_data = ashby_cache[board]
            else:
                api_url = f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true"
                resp = sess.get(api_url, headers=DEFAULT_HEADERS, timeout=timeout)
                if resp.status_code == 200:
                    board_data = resp.json()
                else:
                    board_data = None
                if ashby_cache is not None:
                    ashby_cache[board] = board_data

            if not board_data or not isinstance(board_data.get("jobs"), list):
                return None

            matched = None
            for j in board_data["jobs"]:
                if str(j.get("id") or "").lower() == target["job_id"]:
                    matched = j
                    break

            if not matched or not matched.get("isListed", True):
                return {"provider": "ashby", "status": "closed", "reason": "Ashby job unlisted or removed"}

            plain_text = (matched.get("descriptionPlain") or "").strip()
            if not plain_text and matched.get("descriptionHtml"):
                plain_text = _strip_html(matched.get("descriptionHtml"))

            comp_override = None
            comp = dq.extract_structured_compensation(plain_text)
            if comp["salary"] is None and isinstance(matched.get("compensation"), dict):
                comp_obj = matched["compensation"]
                summary = comp_obj.get("compensationTierSummary")
                for sc in comp_obj.get("summaryComponents") or []:
                    if sc.get("compensationType") == "Salary" and sc.get("minValue"):
                        s_min = float(sc["minValue"])
                        s_max = float(sc.get("maxValue") or s_min)
                        interval = (sc.get("interval") or "").upper()
                        period = "hour" if "HOUR" in interval else ("month" if "MONTH" in interval else "year")
                        curr = sc.get("currencyCode") or "USD"
                        if period == "hour":
                            sal_fmt = f"${int(round(s_min))} - ${int(round(s_max))} / hr" if s_max > s_min else f"${int(round(s_min))} / hr"
                        elif period == "month":
                            sal_fmt = f"${int(round(s_min)):,} - ${int(round(s_max)):,} / mo" if s_max > s_min else f"${int(round(s_min)):,} / mo"
                        else:
                            sal_fmt = f"${int(round(s_min)):,} - ${int(round(s_max)):,} / yr" if s_max > s_min else f"${int(round(s_min)):,} / yr"
                        comp_override = {
                            "salary": sal_fmt,
                            "salary_min": s_min,
                            "salary_max": s_max,
                            "salary_period": period,
                            "currency": curr,
                            "salary_quote": f"{summary} (${int(round(s_min)):,})" if summary else f"${int(round(s_min)):,} / {period}",
                        }
                        break

            posted_at = None
            pub_str = matched.get("publishedAt")
            if pub_str:
                try:
                    posted_at = datetime.fromisoformat(pub_str.replace("Z", "+00:00")).replace(tzinfo=None)
                except Exception:
                    posted_at = None

            return _build_enriched_fields(
                role=matched.get("title") or role,
                job_url=url,
                plain_text=plain_text,
                posted_at=posted_at,
                provider="ashby",
                ashby_comp_override=comp_override,
            )

        if provider == "smartrecruiters":
            api_url = f"https://api.smartrecruiters.com/v1/companies/{target['company_id']}/postings/{target['job_id']}"
            resp = sess.get(api_url, headers=DEFAULT_HEADERS, timeout=timeout)
            if resp.status_code in (404, 410):
                return {"provider": "smartrecruiters", "status": "closed", "reason": f"SmartRecruiters HTTP {resp.status_code}"}
            if resp.status_code != 200:
                return None
            det = resp.json()
            if (det.get("status") or "").upper() in ("CANCELLED", "FILLED", "CLOSED"):
                return {"provider": "smartrecruiters", "status": "closed", "reason": f"SmartRecruiters status {det.get('status')}"}
            sections = (det.get("jobAd") or {}).get("sections") or {}
            plain_sections = [
                _strip_html(v.get("text"))
                for v in sections.values()
                if isinstance(v, dict) and v.get("text")
            ]
            full_plain = " ".join(plain_sections).strip()
            posted_at = None
            released = det.get("releasedDate")
            if released:
                try:
                    posted_at = datetime.fromisoformat(released.replace("Z", "+00:00")).replace(tzinfo=None)
                except Exception:
                    posted_at = None
            return _build_enriched_fields(
                role=det.get("name") or role,
                job_url=url,
                plain_text=full_plain,
                posted_at=posted_at,
                provider="smartrecruiters",
            )

        if provider == "workday":
            api_url = f"{target['host']}/wday/cxs/{target['tenant']}/{target['site']}{target['job_path']}"
            wd_host = urlparse(target["host"]).netloc.lower()
            wd_headers = {
                **DEFAULT_HEADERS,
                "Origin": target["host"],
                "Referer": url,
            }
            # Per-host rate limiting & 429 circuit breaker so we don't hammer a single Workday tenant
            if host_rate_guard is not None:
                if host_rate_guard["blocked_hosts"].get(wd_host, 0) >= 2:
                    return None
                host_lock = host_rate_guard["locks"][wd_host]
                with host_lock:
                    if host_rate_guard["blocked_hosts"].get(wd_host, 0) >= 2:
                        return None
                    last_ts = host_rate_guard["last_req"].get(wd_host, 0.0)
                    wait_s = 0.45 - (time.monotonic() - last_ts)
                    if wait_s > 0:
                        time.sleep(wait_s)
                    resp = sess.get(api_url, headers=wd_headers, timeout=timeout)
                    host_rate_guard["last_req"][wd_host] = time.monotonic()
                    if resp.status_code == 429:
                        host_rate_guard["blocked_hosts"][wd_host] = host_rate_guard["blocked_hosts"].get(wd_host, 0) + 1
                        return None
            else:
                resp = sess.get(api_url, headers=wd_headers, timeout=timeout)
            if resp.status_code in (404, 410):
                return {"provider": "workday", "status": "closed", "reason": f"Workday HTTP {resp.status_code}"}
            if resp.status_code != 200:
                return None
            info = resp.json().get("jobPostingInfo") or {}
            if not info:
                return None
            plain_text = _strip_html(info.get("jobDescription") or "")
            posted_at = None
            start_date = info.get("startDate")
            if start_date:
                try:
                    posted_at = datetime.fromisoformat(start_date.replace("Z", "+00:00")).replace(tzinfo=None)
                except Exception:
                    posted_at = None
            if not posted_at and info.get("postedOn"):
                posted_str = str(info.get("postedOn")).strip().lower()
                now = datetime.utcnow()
                if "today" in posted_str:
                    posted_at = now.replace(hour=0, minute=0, second=0, microsecond=0)
                elif "yesterday" in posted_str:
                    posted_at = (now - timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
                else:
                    m_days = re.search(r"(\d+)\s+days?\s+ago", posted_str)
                    if m_days:
                        posted_at = (now - timedelta(days=int(m_days.group(1)))).replace(hour=0, minute=0, second=0, microsecond=0)
            return _build_enriched_fields(
                role=info.get("title") or role,
                job_url=url,
                plain_text=plain_text,
                posted_at=posted_at,
                provider="workday",
            )
    except Exception as exc:
        logging.debug(f"[ATS Enrich] Failed fetching {provider} for {url}: {exc}")
        return None

    return None


def enrich_community_ats_postings(
    conn: sqlite3.Connection,
    max_items: int = 350,
    max_workers: int = 16,
    include_existing_public_ats_missing_degree: bool = False,
) -> Dict[str, int]:
    """
    Incrementally enriches `community_verified` rows whose URLs point to public ATS
    JSON endpoints. Processes Ashby boards first (1 API call per board) and then
    Greenhouse, Lever, SmartRecruiters, and Workday concurrently.
    """
    cur = conn.cursor()
    where_clause = "status = 'active' AND source_type = 'community_verified'"
    if include_existing_public_ats_missing_degree:
        where_clause = "status = 'active' AND (source_type = 'community_verified' OR (source_type = 'public_ats' AND degree_level IS NULL))"

    rows = cur.execute(
        f"""
        SELECT id, company, role, url, source, source_type, sources_list,
               salary, salary_min, salary_max, salary_period, currency,
               required_skills, preferred_skills, extraction_evidence,
               visa_status, visa_evidence, visa_source_url, visa_verified_at,
               role_category, category_evidence, degree_level, degree_evidence,
               season_term, posted_at
        FROM internship
        WHERE {where_clause}
        ORDER BY first_seen_at DESC
        """
    ).fetchall()

    candidates: List[Tuple[sqlite3.Row, Dict[str, str]]] = []
    for r in rows:
        target = parse_ats_target(r["url"])
        if target:
            candidates.append((r, target))

    # Interleave Workday candidates round-robin by host so concurrent workers hit distinct tenants
    non_workday = [pair for pair in candidates if pair[1]["provider"] != "workday"]
    workday_only = [pair for pair in candidates if pair[1]["provider"] == "workday"]
    provider_order = {"ashby": 0, "greenhouse": 1, "lever": 2, "smartrecruiters": 3}
    non_workday.sort(key=lambda pair: provider_order.get(pair[1]["provider"], 9))

    wd_buckets: Dict[str, List[Tuple[sqlite3.Row, Dict[str, str]]]] = defaultdict(list)
    for pair in workday_only:
        wd_buckets[pair[1]["host"]].append(pair)
    interleaved_wd: List[Tuple[sqlite3.Row, Dict[str, str]]] = []
    while wd_buckets:
        for h in list(wd_buckets.keys()):
            interleaved_wd.append(wd_buckets[h].pop(0))
            if not wd_buckets[h]:
                del wd_buckets[h]

    candidates = (non_workday + interleaved_wd)[:max_items]

    logging.info(f"[ATS Enrich] Found {len(candidates)} enrichable ATS candidates (cap={max_items})")
    if not candidates:
        return {"candidates": 0, "enriched": 0, "closed": 0, "with_salary": 0, "with_degree": 0, "with_posted_at": 0}

    # Pre-warm Ashby board cache concurrently (one request per unique board)
    ashby_boards = sorted({t["board"] for _, t in candidates if t["provider"] == "ashby"})
    ashby_cache: Dict[str, Optional[Dict[str, Any]]] = {}
    if ashby_boards:
        logging.info(f"[ATS Enrich] Pre-fetching {len(ashby_boards)} unique Ashby boards concurrently...")

        def _fetch_ashby_board(board: str):
            try:
                resp = requests.get(
                    f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true",
                    headers=DEFAULT_HEADERS,
                    timeout=(4, 8),
                )
                return board, (resp.json() if resp.status_code == 200 else None)
            except Exception:
                return board, None

        with ThreadPoolExecutor(max_workers=min(12, len(ashby_boards))) as ash_exec:
            for b, data in ash_exec.map(_fetch_ashby_board, ashby_boards):
                ashby_cache[b] = data
        logging.info(f"[ATS Enrich] Ashby boards pre-fetched ({sum(1 for v in ashby_cache.values() if v)}/{len(ashby_boards)} ok)")

    results: List[Tuple[sqlite3.Row, Optional[Dict[str, Any]]]] = []
    host_rate_guard = {
        "locks": defaultdict(threading.Lock),
        "last_req": {},
        "blocked_hosts": {},
    }

    def _worker(row_and_target):
        row, _ = row_and_target
        with requests.Session() as sess:
            res = fetch_single_ats_enrichment(
                url=row["url"],
                role=row["role"],
                session=sess,
                ashby_cache=ashby_cache,
                timeout=(4, 8),
                host_rate_guard=host_rate_guard,
                source_id=row["source"],
            )
        return row, res

    completed_count = 0
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = [executor.submit(_worker, item) for item in candidates]
        for fut in as_completed(futures):
            completed_count += 1
            try:
                results.append(fut.result())
            except Exception as exc:
                logging.debug(f"[ATS Enrich] Worker exception: {exc}")
            if completed_count % 100 == 0 or completed_count == len(candidates):
                logging.info(f"[ATS Enrich] Fetched {completed_count}/{len(candidates)} candidates...")

    now_iso = datetime.utcnow().isoformat()
    stats = {
        "candidates": len(candidates),
        "enriched": 0,
        "closed": 0,
        "with_salary": 0,
        "with_degree": 0,
        "with_posted_at": 0,
    }

    for row, res in results:
        if not res:
            continue

        if res.get("status") == "closed":
            cur.execute(
                """
                UPDATE internship
                SET status = 'closed', status_authority = 'public_ats', last_verified_at = ?
                WHERE id = ?
                """,
                (now_iso, row["id"]),
            )
            stats["closed"] += 1
            continue

        # Merge enriched ATS data with existing row without losing stricter flags (e.g. Simplify 🛂/🇺🇸)
        provider = res["provider"]
        enrich_tag = f"ats_enriched_{provider}"
        existing_sources = dq.parse_sources_list(row["sources_list"], row["source"])
        if enrich_tag not in existing_sources:
            existing_sources.append(enrich_tag)

        final_sal = res["salary"] or row["salary"]
        final_smin = res["salary_min"] if res["salary_min"] is not None else row["salary_min"]
        final_smax = res["salary_max"] if res["salary_max"] is not None else row["salary_max"]
        final_sper = res["salary_period"] or row["salary_period"]
        final_curr = res["currency"] or row["currency"]

        final_req = res["required_skills"] or row["required_skills"]
        final_pref = res["preferred_skills"] or row["preferred_skills"]
        final_ev = res["extraction_evidence"] or row["extraction_evidence"]

        # Visa: upgrade from not_specified when ATS JD has explicit evidence; preserve existing explicit evidence
        if row["visa_status"] in (None, "", "not_specified") and res["visa_status"] != "not_specified":
            final_vstatus = res["visa_status"]
            final_vev = res["visa_evidence"]
            final_vurl = res["visa_source_url"]
            final_vver = res["visa_verified_at"].isoformat() if isinstance(res["visa_verified_at"], datetime) else now_iso
        else:
            final_vstatus = row["visa_status"] or "not_specified"
            final_vev = row["visa_evidence"]
            final_vurl = row["visa_source_url"] or row["url"]
            final_vver = row["visa_verified_at"] or now_iso

        final_cat = res["role_category"] if (row["role_category"] in (None, "", "unclassified") and res["role_category"] != "unclassified") else row["role_category"]
        final_cat_ev = res["category_evidence"] if final_cat != row["role_category"] else row["category_evidence"]

        final_deg = res["degree_level"] or row["degree_level"]
        final_deg_ev = res["degree_evidence"] if res["degree_level"] else row["degree_evidence"]
        final_term = res.get("season_term") if (res.get("season_term") and res.get("season_term") != "rolling") else (row["season_term"] or res.get("season_term"))

        posted_at_dt = res.get("posted_at")
        posted_at_iso = posted_at_dt.isoformat() if isinstance(posted_at_dt, datetime) else row["posted_at"]

        cur.execute(
            """
            UPDATE internship
            SET source_type = 'public_ats',
                sources_list = ?,
                status_authority = 'public_ats',
                role_category = ?,
                category_evidence = ?,
                ai_label = ?,
                degree_level = ?,
                degree_evidence = ?,
                season_term = ?,
                salary = ?,
                salary_min = ?,
                salary_max = ?,
                salary_period = ?,
                currency = ?,
                requirements = ?,
                required_skills = ?,
                preferred_skills = ?,
                extraction_evidence = ?,
                visa_status = ?,
                visa_evidence = ?,
                visa_source_url = ?,
                visa_verified_at = ?,
                posted_at = ?,
                posted_date = COALESCE(?, posted_date),
                last_verified_at = ?
            WHERE id = ?
            """,
            (
                json.dumps(existing_sources),
                final_cat,
                final_cat_ev,
                1 if final_cat == "ai_ml" else 0,
                final_deg,
                final_deg_ev,
                final_term,
                final_sal,
                final_smin,
                final_smax,
                final_sper,
                final_curr,
                final_req,
                final_req,
                final_pref,
                final_ev,
                final_vstatus,
                final_vev,
                final_vurl,
                final_vver,
                posted_at_iso,
                posted_at_iso,
                now_iso,
                row["id"],
            ),
        )
        stats["enriched"] += 1
        if final_sal:
            stats["with_salary"] += 1
        if final_deg:
            stats["with_degree"] += 1
        if posted_at_iso:
            stats["with_posted_at"] += 1

    conn.commit()
    logging.info(
        f"[ATS Enrich] Completed: enriched={stats['enriched']}, closed={stats['closed']}, "
        f"salary={stats['with_salary']}, degree={stats['with_degree']}, posted_at={stats['with_posted_at']}"
    )
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    max_n = 400
    for arg in sys.argv[1:]:
        if arg.startswith("--limit="):
            max_n = int(arg.split("=", 1)[1])
    include_existing = "--backfill-degree" in sys.argv
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        enrich_community_ats_postings(
            conn,
            max_items=max_n,
            include_existing_public_ats_missing_degree=include_existing,
        )
    finally:
        conn.close()
