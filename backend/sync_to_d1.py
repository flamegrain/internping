"""
Syncs verified SQLite internship data, USCIS H-1B tiers, audit report, and
data sources metadata to Cloudflare D1 (internping-db).

Usage:
  1) Push directly to Cloudflare D1 via REST API (used in GitHub Actions):
     CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... D1_DATABASE_ID=... \
       python backend/sync_to_d1.py

  2) Export chunked JSON batches for MCP or offline import:
     python backend/sync_to_d1.py --export-dir /tmp/d1_export
"""

import argparse
import json
import logging
import os
import sqlite3
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List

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


def sql_literal(val: Any) -> str:
    if val is None:
        return "NULL"
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, (int, float)):
        return str(val)
    s = str(val).replace("'", "''")
    return f"'{s}'"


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


def build_sql_batches(rows: List[Dict[str, Any]], batch_size: int = 80) -> List[str]:
    batches: List[str] = []
    cols_sql = ", ".join(INTERNSHIP_COLUMNS)

    # 1. Clear stale internships and re-insert current verified snapshot cleanly
    batches.append("DELETE FROM internship;")

    for i in range(0, len(rows), batch_size):
        chunk = rows[i : i + batch_size]
        stmts = []
        for row in chunk:
            vals = ", ".join(sql_literal(row.get(c)) for c in INTERNSHIP_COLUMNS)
            stmts.append(f"INSERT OR REPLACE INTO internship ({cols_sql}) VALUES ({vals});")
        batches.append("\n".join(stmts))

    # 2. Metadata (audit report & data sources)
    now_iso = datetime.now(timezone.utc).isoformat()
    meta_stmts = []
    if os.path.exists(AUDIT_PATH):
        with open(AUDIT_PATH, "r", encoding="utf-8") as f:
            audit_json = f.read()
        meta_stmts.append(
            f"INSERT OR REPLACE INTO app_metadata (key, value, updated_at) VALUES "
            f"('data_quality_audit', {sql_literal(audit_json)}, {sql_literal(now_iso)});"
        )
    if os.path.exists(SOURCES_PATH):
        with open(SOURCES_PATH, "r", encoding="utf-8") as f:
            sources_json = f.read()
        meta_stmts.append(
            f"INSERT OR REPLACE INTO app_metadata (key, value, updated_at) VALUES "
            f"('data_sources', {sql_literal(sources_json)}, {sql_literal(now_iso)});"
        )
    if meta_stmts:
        batches.append("\n".join(meta_stmts))

    return batches


def d1_query(account_id: str, database_id: str, api_token: str, sql: str) -> Dict[str, Any]:
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/d1/database/{database_id}/query"
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/json",
        },
        json={"sql": sql},
        timeout=60,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"D1 API HTTP {resp.status_code}: {resp.text[:400]}")
    data = resp.json()
    if not data.get("success"):
        raise RuntimeError(f"D1 query error: {data.get('errors')}")
    return data


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    parser = argparse.ArgumentParser(description="Sync SQLite internship DB to Cloudflare D1")
    parser.add_argument("--export-dir", default="", help="Write SQL batch files to this directory instead of calling API")
    parser.add_argument("--batch-size", type=int, default=80, help="Rows per SQL batch")
    args = parser.parse_args()

    rows = load_rows_from_sqlite()
    batches = build_sql_batches(rows, batch_size=args.batch_size)
    logging.info(f"Prepared {len(rows)} internship rows across {len(batches)} SQL batches.")

    if args.export_dir:
        os.makedirs(args.export_dir, exist_ok=True)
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

    # Ensure schema exists
    if os.path.exists(SCHEMA_PATH):
        with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
            schema_sql = f.read()
        d1_query(account_id, database_id, api_token, schema_sql)
        logging.info("D1 schema verified.")

    # Ensure bilingual columns exist on existing D1 tables
    zh_columns = [
        "role_zh",
        "location_zh",
        "visa_evidence_zh",
        "degree_evidence_zh",
        "category_evidence_zh",
        "extraction_evidence_zh",
    ]
    for col in zh_columns:
        try:
            d1_query(account_id, database_id, api_token, f"ALTER TABLE internship ADD COLUMN {col} TEXT;")
            logging.info(f"Added D1 column internship.{col}")
        except RuntimeError as exc:
            if "duplicate column" not in str(exc).lower():
                raise

    for idx, sql in enumerate(batches, start=1):
        d1_query(account_id, database_id, api_token, sql)
        if idx % 5 == 0 or idx == len(batches):
            logging.info(f"Synced batch {idx}/{len(batches)} to Cloudflare D1.")

    logging.info(f"Successfully synced {len(rows)} internships to Cloudflare D1 ({database_id}).")


if __name__ == "__main__":
    main()
