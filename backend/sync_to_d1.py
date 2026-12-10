"""
Diff-only incremental sync of verified SQLite internship data, USCIS H-1B tiers,
audit report, data sources, and precomputed aggregate snapshots to Cloudflare D1
(internping-db).

Designed to minimize D1 rows_written & rows_read:
  - Never runs full `DELETE FROM internship;` on normal daily syncs.
  - Compares canonical content hashes (excluding heartbeat `last_verified_at` and `id`)
    against `app_metadata['sync_row_hashes']` (1 single D1 read).
  - Upserts ONLY new or substantively modified rows via `ON CONFLICT(url) DO UPDATE`
    and deletes ONLY removed URLs.
  - Precomputes `/api/stats`, `/api/companies/featured`, `/api/insights`, and
    `/digest/latest` + `/sitemap.xml` metadata into `app_metadata` (1 row read per API hit).

Usage:
  1) Incremental diff sync to Cloudflare D1 (default in GitHub Actions):
     CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... D1_DATABASE_ID=... \
       python backend/sync_to_d1.py

  2) Force full reset + sync (rarely needed):
     python backend/sync_to_d1.py --full

  3) Export chunked SQL batches offline:
     python backend/sync_to_d1.py --export-dir /tmp/d1_export
"""

import argparse
import hashlib
import json
import logging
import os
import sqlite3
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import requests

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from h1b_sponsor_data import lookup_company_h1b_history

DB_PATH = os.path.join(BACKEND_DIR, "database.db")
AUDIT_PATH = os.path.join(BACKEND_DIR, "data_quality_audit.json")
SOURCES_PATH = os.path.join(BACKEND_DIR, "data_sources.json")
SCHEMA_PATH = os.path.join(ROOT_DIR, "cloudflare-worker", "schema.sql")

DEFAULT_ACCOUNT_ID = "f33817303826ddd8786fca8dbe9e43ae"
DEFAULT_D1_ID = "80302f0f-c16c-4e4e-9f98-0ac5b335e3e1"

ACTIVE_STUDENT_TYPES = {"internship", "co-op", "fellowship"}

H1B_SHORT_LABELS = {
    "high_volume": "H-1B High Vol",
    "active": "H-1B Active",
    "rare_or_restricted": "H-1B Rare",
}

INTERNSHIP_COLUMNS = [
    "id",
    "company",
    "role",
    "location",
    "industry",
    "job_type",
    "role_category",
    "category_evidence",
    "ai_label",
    "degree_level",
    "degree_evidence",
    "season_term",
    "region",
    "summary",
    "salary",
    "salary_min",
    "salary_max",
    "salary_period",
    "currency",
    "requirements",
    "required_skills",
    "preferred_skills",
    "extraction_evidence",
    "deadline",
    "visa_status",
    "visa_evidence",
    "visa_source_url",
    "visa_verified_at",
    "international_score",
    "logo_url",
    "url",
    "source",
    "source_type",
    "sources_list",
    "canonical_key",
    "posted_at",
    "posted_date",
    "first_seen_at",
    "last_verified_at",
    "status",
    "status_authority",
    "h1b_tier",
    "role_zh",
    "location_zh",
    "visa_evidence_zh",
    "degree_evidence_zh",
    "category_evidence_zh",
    "extraction_evidence_zh",
]

# Columns included in content-change detection (exclude id & daily heartbeat last_verified_at)
HASH_COLUMNS = [c for c in INTERNSHIP_COLUMNS if c not in ("id", "last_verified_at")]
# Omit `id` on incremental upserts so D1 owns auto-assigned INTEGER PRIMARY KEY
# and URL-keyed upserts can never fail with `UNIQUE constraint failed: internship.id`.
UPSERT_INSERT_COLUMNS = [c for c in INTERNSHIP_COLUMNS if c != "id"]
UPSERT_UPDATE_COLUMNS = [c for c in INTERNSHIP_COLUMNS if c not in ("id", "url")]

# Cloudflare D1 caps SQL statement/payload size at 100 KB; keep generous headroom.
MAX_SQL_BATCH_BYTES = 65_000
MAX_HASH_SHARD_BYTES = 45_000
HASH_SHARD_PREFIX = "sync_row_hashes_"


def sql_literal(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    s = str(val).replace("'", "''")
    return f"'{s}'"


def normalize_row_value(col: str, val: Any) -> Any:
    if val is None:
        return None
    if col == "ai_label":
        return 1 if val else 0
    if col in ("salary_min", "salary_max"):
        try:
            return round(float(val), 4)
        except (TypeError, ValueError):
            return None
    if col == "international_score":
        try:
            return int(val)
        except (TypeError, ValueError):
            return None
    return str(val) if not isinstance(val, (int, float)) else val


def compute_row_hash(row: Dict[str, Any]) -> str:
    payload = [normalize_row_value(c, row.get(c)) for c in HASH_COLUMNS]
    encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()[:16]


def load_rows_from_sqlite() -> List[Dict[str, Any]]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    src_cols = [c for c in INTERNSHIP_COLUMNS if c != "h1b_tier"]
    rows = cur.execute(f"SELECT {', '.join(src_cols)} FROM internship ORDER BY id ASC").fetchall()
    conn.close()

    enriched: List[Dict[str, Any]] = []
    for r in rows:
        d = dict(r)
        h1b = lookup_company_h1b_history(d.get("company") or "")
        d["h1b_tier"] = h1b["tier"] if h1b else None
        d["ai_label"] = 1 if d.get("ai_label") else 0
        enriched.append(d)
    return enriched


def _parse_iso_ms(ts: Optional[str]) -> Optional[float]:
    if not ts:
        return None
    s = str(ts).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    elif "+" not in s[10:] and "-" not in s[10:]:
        s = s + "+00:00"
    try:
        return datetime.fromisoformat(s).timestamp() * 1000.0
    except ValueError:
        return None


def _summarize_pay(vals: List[float]) -> Dict[str, Any]:
    if not vals:
        return {
            "count": 0,
            "median_hourly": None,
            "p25_hourly": None,
            "p75_hourly": None,
            "max_hourly": None,
        }
    s = sorted(vals)
    n = len(s)
    mid = s[(n - 1) // 2] if n % 2 == 1 else (s[n // 2 - 1] + s[n // 2]) / 2.0
    p25 = s[max(0, int(0.25 * (n - 1)))]
    p75 = s[min(n - 1, int(0.75 * (n - 1)))]
    return {
        "count": n,
        "median_hourly": round(mid, 1),
        "p25_hourly": round(p25, 1),
        "p75_hourly": round(p75, 1),
        "max_hourly": round(s[-1], 1),
    }


def build_precomputed_metadata(
    rows: List[Dict[str, Any]],
    audit_report: Dict[str, Any],
    now_iso: str,
) -> Dict[str, Any]:
    active_rows = [
        r for r in rows if r.get("status") == "active" and (r.get("job_type") or "") in ACTIVE_STUDENT_TYPES
    ]
    closed_or_expired = sum(1 for r in rows if r.get("status") != "active")

    now_ms = datetime.now(timezone.utc).timestamp() * 1000.0
    companies_map: Dict[str, Dict[str, Any]] = {}
    latest_verified = ""
    latest_first_seen = ""
    ai_roles = 0
    swe_roles = 0
    official_ats = 0
    verified_salary = 0
    degree_tagged = 0
    visa_supported = 0
    visa_restricted = 0
    visa_unstated = 0
    unstated_active_h1b = 0
    h1b_active_postings = 0

    fresh_24h = 0
    fresh_7d = 0
    fresh_30d = 0
    first_seen_7d = 0
    category_counts: Dict[str, int] = {}
    degree_counts: Dict[str, int] = {}
    season_counts: Dict[str, int] = {}
    skill_counts: Dict[str, int] = {}
    source_tier_counts: Dict[str, int] = {}
    hourly_by_cat: Dict[str, List[float]] = {}
    all_hourly: List[float] = []
    digest_hourly: List[float] = []

    for j in active_rows:
        lv = str(j.get("last_verified_at") or "")
        fs = str(j.get("first_seen_at") or "")
        if lv > latest_verified:
            latest_verified = lv
        if fs > latest_first_seen:
            latest_first_seen = fs

        comp = j.get("company") or ""
        if comp:
            entry = companies_map.get(comp)
            if not entry:
                entry = {"company": comp, "count": 0, "logo_url": None, "h1b_tier": None}
                companies_map[comp] = entry
            entry["count"] += 1
            if j.get("logo_url") and (not entry["logo_url"] or str(j["logo_url"]) > str(entry["logo_url"])):
                entry["logo_url"] = j["logo_url"]
            if j.get("h1b_tier"):
                entry["h1b_tier"] = j["h1b_tier"]

        cat = j.get("role_category") or "unclassified"
        category_counts[cat] = category_counts.get(cat, 0) + 1
        if cat == "ai_ml":
            ai_roles += 1
        elif cat == "software_engineering":
            swe_roles += 1

        st = j.get("source_type") or "community_verified"
        source_tier_counts[st] = source_tier_counts.get(st, 0) + 1
        if st in ("official_api", "public_ats", "official_portal"):
            official_ats += 1

        deg = j.get("degree_level")
        if deg:
            degree_tagged += 1
            degree_counts[deg] = degree_counts.get(deg, 0) + 1
        else:
            degree_counts["unspecified"] = degree_counts.get("unspecified", 0) + 1

        sterm = j.get("season_term") or "rolling"
        season_counts[sterm] = season_counts.get(sterm, 0) + 1

        req_skills = j.get("required_skills") or ""
        if req_skills:
            for raw_sk in str(req_skills).split(","):
                sk = raw_sk.strip()
                if sk:
                    skill_counts[sk] = skill_counts.get(sk, 0) + 1

        ts_ms = _parse_iso_ms(j.get("posted_at") or j.get("first_seen_at"))
        if ts_ms is not None:
            diff_h = (now_ms - ts_ms) / 3600000.0
            if diff_h <= 24:
                fresh_24h += 1
            if diff_h <= 24 * 7:
                fresh_7d += 1
            if diff_h <= 24 * 30:
                fresh_30d += 1

        fs_ms = _parse_iso_ms(j.get("first_seen_at"))
        if fs_ms is not None and (now_ms - fs_ms) <= 7 * 86400000.0:
            first_seen_7d += 1

        smin = j.get("salary_min")
        smax = j.get("salary_max")
        sper = j.get("salary_period")
        if smin is not None:
            verified_salary += 1
            if smax is not None and sper:
                mid = (float(smin) + float(smax)) / 2.0
                hv = None
                if sper == "hour":
                    hv = mid
                elif sper == "month":
                    hv = mid / 160.0
                elif sper == "year":
                    hv = mid / 2080.0
                if hv is not None:
                    if 15.0 <= hv <= 250.0:
                        rounded = round(hv, 2)
                        hourly_by_cat.setdefault(cat, []).append(rounded)
                        all_hourly.append(rounded)
                    if 10.0 <= hv <= 250.0:
                        digest_hourly.append(hv)

        is_h1b_active = j.get("h1b_tier") in ("high_volume", "active")
        if is_h1b_active:
            h1b_active_postings += 1

        vs = j.get("visa_status") or "not_specified"
        if vs == "sponsorship_explicitly_supported":
            visa_supported += 1
        elif vs == "explicitly_restricted":
            visa_restricted += 1
        else:
            visa_unstated += 1
            if is_h1b_active:
                unstated_active_h1b += 1

    total = len(active_rows)
    audit_passed = bool(audit_report.get("passed_all_targets"))
    audit_sample_size = int(audit_report.get("sample_size") or 0)
    latest_update = latest_verified or latest_first_seen or now_iso

    precomputed_stats = {
        "total_internships": total,
        "latest_update": latest_update,
        "companies_count": len(companies_map),
        "ai_roles_count": ai_roles,
        "swe_roles_count": swe_roles,
        "official_and_ats_count": official_ats,
        "verified_salary_count": verified_salary,
        "degree_tagged_count": degree_tagged,
        "visa_supported_count": visa_supported,
        "visa_restricted_count": visa_restricted,
        "international_friendly_count": max(0, total - visa_restricted),
        "closed_or_expired_count": closed_or_expired,
        "audit_passed": audit_passed,
        "audit_sample_size": audit_sample_size,
        "audit_summary": {
            "passed_all_targets": audit_passed,
            "sample_size": audit_sample_size,
        },
        "audit_metrics": audit_report.get("metrics") or {},
    }

    sorted_companies = sorted(companies_map.values(), key=lambda x: (-x["count"], x["company"]))
    precomputed_featured_companies = sorted_companies[:40]

    comp_by_cat = {
        cat: _summarize_pay(vals)
        for cat, vals in sorted(hourly_by_cat.items(), key=lambda kv: -len(kv[1]))
        if vals
    }
    top_companies_10 = [
        {
            "company": c["company"],
            "count": c["count"],
            "h1b_tier": c["h1b_tier"],
            "h1b_label": H1B_SHORT_LABELS.get(c["h1b_tier"]) if c["h1b_tier"] else None,
        }
        for c in sorted_companies[:10]
    ]
    top_skills_12 = [
        {"skill": sk, "count": cnt}
        for sk, cnt in sorted(skill_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:12]
    ]
    precomputed_insights = {
        "generated_at": now_iso,
        "total_active": total,
        "freshness": {"last_24h": fresh_24h, "last_7d": fresh_7d, "last_30d": fresh_30d},
        "role_categories": category_counts,
        "degree_distribution": degree_counts,
        "season_distribution": season_counts,
        "top_skills": top_skills_12,
        "source_tiers": source_tier_counts,
        "compensation_overall": _summarize_pay(all_hourly),
        "compensation_by_category": comp_by_cat,
        "visa_and_h1b_landscape": {
            "explicitly_supported": visa_supported,
            "explicitly_restricted": visa_restricted,
            "unstated": visa_unstated,
            "unstated_with_active_h1b_history": unstated_active_h1b,
            "total_active_h1b_company_postings": h1b_active_postings,
        },
        "top_companies": top_companies_10,
    }

    digest_hourly.sort()
    median_hourly = round(digest_hourly[len(digest_hourly) // 2]) if digest_hourly else 47
    precomputed_digest_meta = {
        "total_active": total,
        "total_companies": len(companies_map),
        "new_7d": first_seen_7d,
        "active_h1b": h1b_active_postings,
        "median_hourly": median_hourly,
        "latest_date": latest_update[:10],
    }

    return {
        "precomputed_stats": precomputed_stats,
        "precomputed_featured_companies": precomputed_featured_companies,
        "precomputed_insights": precomputed_insights,
        "precomputed_digest_meta": precomputed_digest_meta,
    }


def build_upsert_statement(row: Dict[str, Any]) -> str:
    cols_sql = ", ".join(UPSERT_INSERT_COLUMNS)
    vals_sql = ", ".join(sql_literal(row.get(c)) for c in UPSERT_INSERT_COLUMNS)
    updates_sql = ", ".join(f"{c} = excluded.{c}" for c in UPSERT_UPDATE_COLUMNS)
    return (
        f"INSERT INTO internship ({cols_sql}) VALUES ({vals_sql}) "
        f"ON CONFLICT(url) DO UPDATE SET {updates_sql};"
    )


def chunk_statements_by_bytes(
    stmts: List[str],
    max_items: int = 20,
    max_bytes: int = MAX_SQL_BATCH_BYTES,
) -> List[str]:
    batches: List[str] = []
    cur: List[str] = []
    cur_bytes = 0
    for st in stmts:
        st_bytes = len(st.encode("utf-8")) + 1
        if cur and (len(cur) >= max_items or cur_bytes + st_bytes > max_bytes):
            batches.append("\n".join(cur))
            cur = []
            cur_bytes = 0
        cur.append(st)
        cur_bytes += st_bytes
    if cur:
        batches.append("\n".join(cur))
    return batches


def shard_row_hashes(
    local_hashes: Dict[str, str],
    max_shard_bytes: int = MAX_HASH_SHARD_BYTES,
) -> List[Tuple[str, str]]:
    """Split URL->hash map into compact JSON shards safely below D1 100 KB statement limit."""
    shards: List[Dict[str, str]] = []
    cur: Dict[str, str] = {}
    cur_bytes = 2  # "{}"

    for url in sorted(local_hashes.keys()):
        h = local_hashes[url]
        entry_bytes = len(json.dumps(url, ensure_ascii=False).encode("utf-8")) + len(h) + 4
        if cur and cur_bytes + entry_bytes > max_shard_bytes:
            shards.append(cur)
            cur = {}
            cur_bytes = 2
        cur[url] = h
        cur_bytes += entry_bytes

    if cur or not shards:
        shards.append(cur)

    return [
        (f"{HASH_SHARD_PREFIX}{idx}", json.dumps(shard, ensure_ascii=False, separators=(",", ":")))
        for idx, shard in enumerate(shards)
    ]


def build_metadata_entries(
    rows: List[Dict[str, Any]],
    local_hashes: Dict[str, str],
) -> Tuple[Dict[str, str], List[str]]:
    audit_report: Dict[str, Any] = {}
    meta_entries: Dict[str, str] = {}

    if os.path.exists(AUDIT_PATH):
        with open(AUDIT_PATH, "r", encoding="utf-8") as f:
            audit_json = f.read()
        meta_entries["data_quality_audit"] = audit_json
        try:
            audit_report = json.loads(audit_json)
        except json.JSONDecodeError:
            audit_report = {}

    if os.path.exists(SOURCES_PATH):
        with open(SOURCES_PATH, "r", encoding="utf-8") as f:
            meta_entries["data_sources"] = f.read()

    now_iso = datetime.now(timezone.utc).isoformat()
    precomputed = build_precomputed_metadata(rows, audit_report, now_iso)
    for k, v in precomputed.items():
        meta_entries[k] = json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    shard_keys: List[str] = []
    for shard_key, shard_json in shard_row_hashes(local_hashes):
        meta_entries[shard_key] = shard_json
        shard_keys.append(shard_key)

    return meta_entries, shard_keys


def build_metadata_statements(
    rows: List[Dict[str, Any]],
    local_hashes: Dict[str, str],
    now_iso: str,
) -> List[str]:
    meta_entries, shard_keys = build_metadata_entries(rows, local_hashes)
    stmts = []
    for k, val_str in meta_entries.items():
        stmts.append(
            f"INSERT INTO app_metadata (key, value, updated_at) VALUES "
            f"({sql_literal(k)}, {sql_literal(val_str)}, {sql_literal(now_iso)}) "
            f"ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;"
        )
    keep_list = ", ".join(sql_literal(k) for k in shard_keys)
    stmts.append(
        f"DELETE FROM app_metadata WHERE key = 'sync_row_hashes' "
        f"OR (key LIKE '{HASH_SHARD_PREFIX}%' AND key NOT IN ({keep_list}));"
    )
    return stmts


def build_full_sql_batches(rows: List[Dict[str, Any]], batch_size: int = 20) -> List[str]:
    batches: List[str] = ["DELETE FROM internship;"]
    cols_sql = ", ".join(INTERNSHIP_COLUMNS)
    insert_stmts = []
    for row in rows:
        vals = ", ".join(sql_literal(row.get(c)) for c in INTERNSHIP_COLUMNS)
        insert_stmts.append(f"INSERT INTO internship ({cols_sql}) VALUES ({vals});")
    batches.extend(chunk_statements_by_bytes(insert_stmts, max_items=batch_size))

    now_iso = datetime.now(timezone.utc).isoformat()
    local_hashes = {r["url"]: compute_row_hash(r) for r in rows if r.get("url")}
    meta_stmts = build_metadata_statements(rows, local_hashes, now_iso)
    batches.extend(chunk_statements_by_bytes(meta_stmts, max_items=4))
    return batches


def build_incremental_sql_batches(
    rows: List[Dict[str, Any]],
    remote_hashes: Dict[str, str],
    batch_size: int = 20,
) -> Tuple[List[str], Dict[str, str], Dict[str, int]]:
    local_hashes: Dict[str, str] = {}
    to_upsert: List[Dict[str, Any]] = []

    for row in rows:
        url = row.get("url")
        if not url:
            continue
        h = compute_row_hash(row)
        local_hashes[url] = h
        if remote_hashes.get(url) != h:
            to_upsert.append(row)

    to_delete_urls = [u for u in remote_hashes.keys() if u not in local_hashes]

    batches: List[str] = []
    # 1. Delete ONLY removed URLs (byte-bounded)
    delete_stmts: List[str] = []
    for i in range(0, len(to_delete_urls), 25):
        chunk_urls = to_delete_urls[i : i + 25]
        in_list = ", ".join(sql_literal(u) for u in chunk_urls)
        delete_stmts.append(f"DELETE FROM internship WHERE url IN ({in_list});")
    batches.extend(chunk_statements_by_bytes(delete_stmts, max_items=5))

    # 2. Upsert ONLY new or substantively changed rows (byte-bounded < 65 KB)
    upsert_stmts = [build_upsert_statement(r) for r in to_upsert]
    batches.extend(chunk_statements_by_bytes(upsert_stmts, max_items=batch_size))

    summary = {
        "total_local": len(local_hashes),
        "unchanged": len(local_hashes) - len(to_upsert),
        "upserted": len(to_upsert),
        "deleted": len(to_delete_urls),
    }
    return batches, local_hashes, summary


def d1_query(
    account_id: str,
    database_id: str,
    api_token: str,
    sql: str,
    params: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database/{database_id}/query"
    payload: Dict[str, Any] = {"sql": sql}
    if params is not None:
        payload["params"] = params
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=60,
    )
    if resp.status_code >= 400:
        raise RuntimeError(
            f"D1 API HTTP {resp.status_code} (sql_bytes={len(sql.encode('utf-8'))}): {resp.text[:500]}"
        )
    data = resp.json()
    if not data.get("success"):
        raise RuntimeError(
            f"D1 query error (sql_bytes={len(sql.encode('utf-8'))}): {data.get('errors')}"
        )
    return data


def sync_metadata_to_d1(
    account_id: str,
    database_id: str,
    api_token: str,
    rows: List[Dict[str, Any]],
    local_hashes: Dict[str, str],
) -> Tuple[int, int, int]:
    """Write metadata & sharded row hashes via parameterized single-row queries (avoids D1 100 KB SQL limit)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    meta_entries, shard_keys = build_metadata_entries(rows, local_hashes)
    upsert_sql = (
        "INSERT INTO app_metadata (key, value, updated_at) VALUES (?, ?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;"
    )
    total_rr = 0
    total_rw = 0
    for key, val_str in meta_entries.items():
        r = d1_query(account_id, database_id, api_token, upsert_sql, params=[key, val_str, now_iso])
        rr, rw = sum_d1_metrics(r)
        total_rr += rr
        total_rw += rw

    keep_list = ", ".join(sql_literal(k) for k in shard_keys)
    cleanup_sql = (
        f"DELETE FROM app_metadata WHERE key = 'sync_row_hashes' "
        f"OR (key LIKE '{HASH_SHARD_PREFIX}%' AND key NOT IN ({keep_list}));"
    )
    r_clean = d1_query(account_id, database_id, api_token, cleanup_sql)
    rr, rw = sum_d1_metrics(r_clean)
    total_rr += rr
    total_rw += rw

    return len(meta_entries), total_rr, total_rw


def sum_d1_metrics(resp_data: Dict[str, Any]) -> Tuple[int, int]:
    rows_read = 0
    rows_written = 0
    for item in resp_data.get("result") or []:
        meta = item.get("meta") or {}
        rows_read += int(meta.get("rows_read") or 0)
        rows_written += int(meta.get("rows_written") or 0)
    return rows_read, rows_written


def fetch_remote_hashes(account_id: str, database_id: str, api_token: str) -> Tuple[Dict[str, str], int]:
    # Fast path: read sharded (or legacy single) sync_row_hashes from app_metadata (~4 rows read)
    res = d1_query(
        account_id,
        database_id,
        api_token,
        f"SELECT key, value FROM app_metadata WHERE key = 'sync_row_hashes' OR key LIKE '{HASH_SHARD_PREFIX}%' ORDER BY key ASC;",
    )
    rr, _ = sum_d1_metrics(res)
    results = (res.get("result") or [{}])[0].get("results") or []
    merged: Dict[str, str] = {}
    shard_count = 0
    for row in results:
        val = row.get("value")
        if not val:
            continue
        try:
            parsed = json.loads(val)
            if isinstance(parsed, dict) and parsed:
                merged.update(parsed)
                shard_count += 1
        except json.JSONDecodeError:
            pass
    if merged:
        logging.info(
            f"Loaded {len(merged)} cached remote hashes from {shard_count} app_metadata shard(s) ({rr} rows_read)."
        )
        return merged, rr

    # One-time bootstrap fallback: compute hashes from existing D1 rows (0 writes!)
    logging.info("sync_row_hashes missing on D1; bootstrapping remote hashes from existing internship table...")
    cols = ", ".join(HASH_COLUMNS)
    res2 = d1_query(account_id, database_id, api_token, f"SELECT {cols} FROM internship;")
    rr2, _ = sum_d1_metrics(res2)
    remote_rows = (res2.get("result") or [{}])[0].get("results") or []
    hashes = {r["url"]: compute_row_hash(r) for r in remote_rows if r.get("url")}
    logging.info(f"Bootstrapped {len(hashes)} remote hashes from D1 ({rr2} rows_read).")
    return hashes, rr + rr2


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    parser = argparse.ArgumentParser(description="Incremental diff-only sync of SQLite DB to Cloudflare D1")
    parser.add_argument("--export-dir", default="", help="Write SQL batch files to this directory instead of calling API")
    parser.add_argument("--batch-size", type=int, default=20, help="Max rows per SQL batch (also byte-capped at 65 KB)")
    parser.add_argument("--full", action="store_true", help="Force full DELETE + INSERT resync instead of diff-only")
    parser.add_argument("--metadata-only", action="store_true", help="Only refresh app_metadata snapshots & hashes")
    args = parser.parse_args()

    rows = load_rows_from_sqlite()

    if args.export_dir:
        os.makedirs(args.export_dir, exist_ok=True)
        if args.metadata_only:
            now_iso = datetime.now(timezone.utc).isoformat()
            local_hashes = {r["url"]: compute_row_hash(r) for r in rows if r.get("url")}
            batches = chunk_statements_by_bytes(build_metadata_statements(rows, local_hashes, now_iso), max_items=4)
        else:
            batches = build_full_sql_batches(rows, batch_size=args.batch_size)
        for idx, sql in enumerate(batches):
            path = os.path.join(args.export_dir, f"batch_{idx:03d}.sql")
            with open(path, "w", encoding="utf-8") as f:
                f.write(sql)
        logging.info(f"Exported {len(batches)} SQL batch files to {args.export_dir}")
        return

    api_token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", DEFAULT_ACCOUNT_ID).strip()
    database_id = os.getenv("D1_DATABASE_ID", DEFAULT_D1_ID).strip()

    if not api_token:
        logging.warning("CLOUDFLARE_API_TOKEN is not set; skipping remote Cloudflare D1 sync.")
        return

    total_read = 0
    total_written = 0

    # Ensure schema & pruned partial indexes exist
    if os.path.exists(SCHEMA_PATH):
        with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
            schema_sql = f.read()
        r = d1_query(account_id, database_id, api_token, schema_sql)
        rr, rw = sum_d1_metrics(r)
        total_read += rr
        total_written += rw
        logging.info(f"D1 schema verified (rows_read={rr}, rows_written={rw}).")

    local_hashes = {r["url"]: compute_row_hash(r) for r in rows if r.get("url")}

    if args.metadata_only:
        batches: List[str] = []
        logging.info("Running --metadata-only refresh.")
    elif args.full:
        batches = build_full_sql_batches(rows, batch_size=args.batch_size)
        logging.info(f"Running --full resync: {len(rows)} rows across {len(batches)} batches.")
    else:
        remote_hashes, hash_reads = fetch_remote_hashes(account_id, database_id, api_token)
        total_read += hash_reads
        batches, local_hashes, summary = build_incremental_sql_batches(rows, remote_hashes, batch_size=args.batch_size)
        logging.info(
            "Incremental diff summary: local=%d, unchanged=%d (skipped), upserted=%d, deleted=%d (%d row batches)",
            summary["total_local"],
            summary["unchanged"],
            summary["upserted"],
            summary["deleted"],
            len(batches),
        )

    for idx, sql in enumerate(batches, start=1):
        r = d1_query(account_id, database_id, api_token, sql)
        rr, rw = sum_d1_metrics(r)
        total_read += rr
        total_written += rw
        if idx % 5 == 0 or idx == len(batches):
            logging.info(
                f"Synced batch {idx}/{len(batches)} (bytes={len(sql.encode('utf-8'))}, batch rows_written={rw})."
            )

    if not args.full:
        meta_count, meta_rr, meta_rw = sync_metadata_to_d1(account_id, database_id, api_token, rows, local_hashes)
        total_read += meta_rr
        total_written += meta_rw
        logging.info(f"Synced {meta_count} app_metadata entries via parameterized queries (rows_written={meta_rw}).")

    logging.info(
        f"D1 sync complete ({database_id}): total rows_read={total_read}, total rows_written={total_written}."
    )


if __name__ == "__main__":
    main()
