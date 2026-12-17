#!/usr/bin/env python3
"""
Stateless R2 State Persistence & Optional Feishu Webhook Notifier for InternPing.

Keeps Git history 100% clean (zero daily binary SQLite commits) by storing
incremental sync state (database.db, translation_cache_zh.json,
data_quality_audit.json, social_posted_cache.json) as a single compressed
tar.gz object in Cloudflare R2 via the Cloudflare REST API.

Usage:
  python backend/sync_state_r2.py pull
  python backend/sync_state_r2.py push
  python backend/sync_state_r2.py notify --status success|failure
"""
from __future__ import annotations

import argparse
import io
import json
import logging
import os
import sqlite3
import tarfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"

DEFAULT_ACCOUNT_ID = "f33817303826ddd8786fca8dbe9e43ae"
DEFAULT_R2_BUCKET = "site-sync-state"
DEFAULT_R2_KEY = "internping/state.tar.gz"

STATE_FILES = [
    "backend/database.db",
    "backend/translation_cache_zh.json",
    "backend/data_quality_audit.json",
    "backend/social_posted_cache.json",
]


def _r2_object_url(account_id: str, bucket: str, key: str) -> str:
    return f"https://api.cloudflare.com/client/v4/accounts/{account_id}/r2/buckets/{bucket}/objects/{key}"


def pull_state(account_id: str, bucket: str, key: str, api_token: str) -> bool:
    if not api_token:
        logging.warning("CLOUDFLARE_API_TOKEN not set; skipping R2 state pull (using local files).")
        return False

    url = _r2_object_url(account_id, bucket, key)
    req = urllib.request.Request(
        url,
        method="GET",
        headers={"Authorization": f"Bearer {api_token}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            logging.info("R2 object %s/%s not found yet (first bootstrap); using repo seed files.", bucket, key)
            return False
        body = e.read().decode("utf-8", errors="ignore")[:300]
        logging.warning("R2 pull HTTP %s (%s); falling back to local seed files.", e.code, body)
        return False
    except Exception as exc:
        logging.warning("R2 pull failed (%s); falling back to local seed files.", exc)
        return False

    allowed = set(STATE_FILES)
    extracted = []
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tf:
        for member in tf.getmembers():
            norm = member.name.lstrip("./")
            if norm not in allowed or not member.isfile():
                continue
            target = ROOT_DIR / norm
            target.parent.mkdir(parents=True, exist_ok=True)
            fobj = tf.extractfile(member)
            if fobj is None:
                continue
            tmp_path = target.with_suffix(target.suffix + ".tmp")
            with open(tmp_path, "wb") as out:
                out.write(fobj.read())
            tmp_path.replace(target)
            extracted.append(norm)

    logging.info("Pulled R2 state %s/%s (%.1f KB): %s", bucket, key, len(raw) / 1024.0, ", ".join(extracted))
    return True


def push_state(account_id: str, bucket: str, key: str, api_token: str) -> bool:
    if not api_token:
        logging.warning("CLOUDFLARE_API_TOKEN not set; skipping R2 state push.")
        return False

    buf = io.BytesIO()
    packed = []
    with tarfile.open(fileobj=buf, mode="w:gz", compresslevel=6) as tf:
        for rel in STATE_FILES:
            fpath = ROOT_DIR / rel
            if fpath.is_file():
                tf.add(fpath, arcname=rel)
                packed.append(rel)

    if not packed:
        logging.warning("No state files found to push to R2.")
        return False

    payload = buf.getvalue()
    url = _r2_object_url(account_id, bucket, key)
    req = urllib.request.Request(
        url,
        data=payload,
        method="PUT",
        headers={
            "Authorization": f"Bearer {api_token}",
            "Content-Type": "application/gzip",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            status = resp.status
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"R2 push failed HTTP {e.code}: {body}") from e

    logging.info(
        "Pushed R2 state %s/%s (HTTP %s, %.1f KB): %s",
        bucket,
        key,
        status,
        len(payload) / 1024.0,
        ", ".join(packed),
    )
    return True


def send_feishu_notification(status: str) -> None:
    webhook = os.getenv("FEISHU_WEBHOOK_URL", "").strip()
    if not webhook:
        logging.info("FEISHU_WEBHOOK_URL not set; skipping Feishu notification.")
        return

    active_cnt = 0
    company_cnt = 0
    db_path = BACKEND_DIR / "database.db"
    if db_path.is_file():
        try:
            conn = sqlite3.connect(str(db_path))
            row = conn.execute(
                "SELECT COUNT(*), COUNT(DISTINCT company) FROM internship WHERE status = 'active' AND job_type IN ('internship','co-op','fellowship')"
            ).fetchone()
            conn.close()
            if row:
                active_cnt, company_cnt = int(row[0] or 0), int(row[1] or 0)
        except Exception:
            pass

    audit_passed = "unknown"
    audit_path = BACKEND_DIR / "data_quality_audit.json"
    if audit_path.is_file():
        try:
            audit_data = json.loads(audit_path.read_text(encoding="utf-8"))
            audit_passed = "PASS" if audit_data.get("passed_all_targets") else "FAIL"
        except Exception:
            pass

    icon = "✅" if status == "success" else "❌"
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    text = (
        f"{icon} InternPing 每日数据同步: {status.upper()}\n"
        f"时间: {now_utc}\n"
        f"在招岗位: {active_cnt} 个 | 覆盖企业: {company_cnt} 家\n"
        f"质量审计: {audit_passed} | 存储: D1 + R2 (零 Git 污染)"
    )
    body = json.dumps({"msg_type": "text", "content": {"text": text}}).encode("utf-8")
    req = urllib.request.Request(
        webhook,
        data=body,
        method="POST",
        headers={"Content-Type": "application/json; charset=utf-8"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            logging.info("Feishu webhook notified (HTTP %s).", resp.status)
    except Exception as exc:
        logging.warning("Feishu webhook notification failed (non-fatal): %s", exc)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    parser = argparse.ArgumentParser(description="R2 state sync & notification helper for InternPing")
    parser.add_argument("action", choices=["pull", "push", "notify"])
    parser.add_argument("--status", default="success", help="Sync status for notify action")
    args = parser.parse_args()

    api_token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", DEFAULT_ACCOUNT_ID).strip()
    bucket = os.getenv("SYNC_STATE_R2_BUCKET", DEFAULT_R2_BUCKET).strip()
    key = os.getenv("SYNC_STATE_R2_KEY", DEFAULT_R2_KEY).strip()

    if args.action == "pull":
        pull_state(account_id, bucket, key, api_token)
    elif args.action == "push":
        push_state(account_id, bucket, key, api_token)
    elif args.action == "notify":
        send_feishu_notification(args.status)


if __name__ == "__main__":
    main()
