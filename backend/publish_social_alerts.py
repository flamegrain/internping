"""
Automated high-signal social distributor for InternPing (实习雷达).

Supports:
  1) X (Twitter) API v2 via pure-Python OAuth 1.0a (zero extra dependencies):
     - Main tweet contains structured verified job/market signal WITHOUT external links
       (avoids X link-throttling penalty), optionally with an uploaded PNG visual card.
     - Immediate self-reply contains tracked InternPing URL (?utm_source=x&...).
  2) Discord Webhook rich embeds in Warm Editorial terracotta (#C2410C) with tracked
     InternPing links (?utm_source=discord&...) and direct official ATS apply links.

Gracefully skips any channel whose secrets are not configured (exits 0 in CI).

Environment variables (GitHub Actions Secrets):
  - X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET
  - DISCORD_WEBHOOK_URL

Usage:
  python backend/publish_social_alerts.py --mode daily --max-posts 2 --dry-run
  python backend/publish_social_alerts.py --mode weekly --image docs/launch-kit/card_04_x_market_pulse.png --dry-run
"""

import argparse
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import sqlite3
import sys
import time
import urllib.parse
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import requests

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from h1b_sponsor_data import lookup_company_h1b_history

DB_PATH = os.path.join(BACKEND_DIR, "database.db")
CACHE_PATH = os.path.join(BACKEND_DIR, "social_posted_cache.json")
SITE_URL = "https://internping.com"

DEGREE_LABELS = {
    "underclassmen": "Fr/So",
    "bachelors": "BS",
    "masters": "MS",
    "phd": "PhD",
    "bs_ms": "BS/MS",
    "ms_phd": "MS/PhD",
    "bs_ms_phd": "BS/MS/PhD",
}

H1B_LABELS = {
    "high_volume": "USCIS High-Vol H-1B Sponsor",
    "active": "USCIS Active H-1B Sponsor",
}

SOURCE_LABELS = {
    "official_api": "Official API",
    "public_ats": "Direct ATS",
    "official_portal": "Official Portal",
    "community_verified": "Verified Feed",
}

CAT_HASHTAGS = {
    "ai_ml": "#AIInternship #MLIntern",
    "software_engineering": "#SWEIntern #CSMajors",
    "quant": "#QuantIntern #TechInternships",
    "research": "#ResearchIntern #PhDIntern",
    "data_analytics": "#DataScienceIntern #TechInternships",
}


def load_posted_cache() -> Dict[str, Dict[str, Any]]:
    if os.path.exists(CACHE_PATH):
        try:
            with open(CACHE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                data.setdefault("x", {})
                data.setdefault("discord", {})
                return data
        except (OSError, json.JSONDecodeError):
            pass
    return {"x": {}, "discord": {}}


def save_posted_cache(cache: Dict[str, Dict[str, Any]]) -> None:
    with open(CACHE_PATH, "w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2, ensure_ascii=False, sort_keys=True)


def normalize_hourly(row: Dict[str, Any]) -> Optional[float]:
    smin = row.get("salary_min")
    smax = row.get("salary_max")
    sper = row.get("salary_period")
    if smin is None or not sper:
        return None
    hi = float(smax if smax is not None else smin)
    mid = (float(smin) + hi) / 2.0
    if sper == "hour":
        hv = mid
    elif sper == "month":
        hv = mid / 160.0
    elif sper == "year":
        hv = mid / 2080.0
    else:
        return None
    return round(hv, 1) if 15.0 <= hv <= 250.0 else None


def compact_location(loc: str, max_len: int = 38) -> str:
    s = (loc or "North America").strip()
    parts = [p.strip() for p in s.split(";") if p.strip()]
    if len(parts) > 2:
        s = f"{parts[0]} +{len(parts) - 1} locs"
    if len(s) > max_len:
        s = s[: max_len - 1].rstrip(" ,;-") + "…"
    return s


def compact_text(text: str, max_len: int) -> str:
    s = " ".join(str(text or "").split())
    if len(s) <= max_len:
        return s
    return s[: max_len - 1].rstrip(" ,;-") + "…"


def load_active_internships() -> List[Dict[str, Any]]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    rows = conn.execute(
        """
        SELECT id, company, role, role_zh, location, location_zh, role_category,
               degree_level, season_term, salary, salary_min, salary_max, salary_period,
               visa_status, source_type, url, first_seen_at, posted_at
        FROM internship
        WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
        ORDER BY first_seen_at DESC, id DESC
        """
    ).fetchall()
    conn.close()

    out = []
    for r in rows:
        d = dict(r)
        h1b = lookup_company_h1b_history(d.get("company") or "")
        d["h1b_tier"] = h1b["tier"] if h1b else None
        d["hourly_est"] = normalize_hourly(d)
        out.append(d)
    return out


def score_candidate(row: Dict[str, Any], now_ts: float) -> float:
    if row.get("visa_status") == "explicitly_restricted":
        return -100.0
    if row.get("h1b_tier") == "rare_or_restricted":
        return -50.0

    score = 0.0
    # Freshness weight
    ts_str = str(row.get("first_seen_at") or "")
    try:
        s = ts_str.replace("Z", "+00:00")
        if "+" not in s[10:] and "-" not in s[10:]:
            s += "+00:00"
        age_days = max(0.0, (now_ts - datetime.fromisoformat(s).timestamp()) / 86400.0)
    except ValueError:
        age_days = 14.0

    if age_days <= 2:
        score += 40.0
    elif age_days <= 7:
        score += 28.0
    elif age_days <= 14:
        score += 15.0
    elif age_days <= 30:
        score += 5.0

    # Disclosed compensation is the #1 high-signal hook
    hv = row.get("hourly_est")
    if row.get("salary") and hv:
        score += 32.0 + min(25.0, hv * 0.35)
    elif row.get("salary"):
        score += 20.0

    # Official direct ATS & USCIS H-1B history
    if row.get("source_type") in ("official_api", "public_ats", "official_portal"):
        score += 14.0
    if row.get("h1b_tier") == "high_volume":
        score += 18.0
    elif row.get("h1b_tier") == "active":
        score += 12.0

    if row.get("visa_status") == "sponsorship_explicitly_supported":
        score += 14.0

    if row.get("role_category") in ("ai_ml", "quant", "software_engineering", "research"):
        score += 8.0

    if row.get("season_term") == "summer_2027":
        score += 6.0

    return score


def select_daily_drops(
    rows: List[Dict[str, Any]],
    posted_urls: Dict[str, Any],
    max_posts: int,
) -> List[Dict[str, Any]]:
    now_ts = time.time()
    scored = []
    for r in rows:
        if r["url"] in posted_urls:
            continue
        sc = score_candidate(r, now_ts)
        if sc >= 35.0:
            scored.append((sc, r))
    scored.sort(key=lambda item: (-item[0], item[1]["company"]))

    chosen = []
    seen_companies = set()
    for _, r in scored:
        comp_key = (r.get("company") or "").strip().lower()
        if comp_key in seen_companies:
            continue
        seen_companies.add(comp_key)
        chosen.append(r)
        if len(chosen) >= max_posts:
            break
    return chosen


def format_daily_tweets(job: Dict[str, Any], total_active: int) -> Tuple[str, str]:
    company = compact_text(job["company"], 32)
    role = compact_text(job["role"], 64)
    loc = compact_location(job.get("location") or "", 38)
    season = "Summer 2027" if job.get("season_term") == "summer_2027" else "Verified"
    sal = job.get("salary")
    deg = DEGREE_LABELS.get(job.get("degree_level") or "", "")
    h1b = H1B_LABELS.get(job.get("h1b_tier") or "", "")
    src = SOURCE_LABELS.get(job.get("source_type") or "", "Verified")
    tags = CAT_HASHTAGS.get(job.get("role_category") or "", "#TechInternships #CSMajors")

    lines = [
        f"🚨 {season} Drop: {company}",
        f"Role: {role}",
        f"Loc: {loc}",
    ]
    if sal:
        lines.append(f"Pay (JD): {sal}" + (f" · {deg}" if deg else ""))
    elif deg:
        lines.append(f"Degree: {deg}")

    visa_bits = []
    if job.get("visa_status") == "sponsorship_explicitly_supported":
        visa_bits.append("JD: Sponsor OK")
    if h1b:
        visa_bits.append(h1b)
    if visa_bits:
        lines.append(" · ".join(visa_bits))

    lines.append(f"Source: {src} · Direct link + {total_active:,} live roles 👇")
    lines.append(tags)

    main_tweet = "\n".join(lines)
    if len(main_tweet) > 278:
        # Compact gracefully to always stay within X 280-char limit
        lines[-1] = "#TechInternships"
        main_tweet = "\n".join(lines)
    if len(main_tweet) > 278:
        main_tweet = main_tweet[:275].rstrip() + "…"

    comp_qs = urllib.parse.urlencode(
        {
            "company": job["company"],
            "utm_source": "x",
            "utm_medium": "bot",
            "utm_campaign": "daily_drop",
        }
    )
    reply_tweet = (
        f"Direct apply + verbatim JD evidence (zero ads):\n"
        f"{SITE_URL}/?{comp_qs}\n\n"
        f"Weekly Top 20:\n"
        f"{SITE_URL}/digest/latest?utm_source=x&utm_campaign=daily_drop"
    )
    return main_tweet, reply_tweet


def compute_weekly_snapshot(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    companies = {r["company"] for r in rows if r.get("company")}
    all_hr = sorted(r["hourly_est"] for r in rows if r.get("hourly_est"))
    ai_hr = sorted(r["hourly_est"] for r in rows if r.get("hourly_est") and r.get("role_category") == "ai_ml")
    swe_hr = sorted(
        r["hourly_est"] for r in rows if r.get("hourly_est") and r.get("role_category") == "software_engineering"
    )
    med = lambda arr: round(arr[len(arr) // 2], 1) if arr else None
    active_h1b = sum(1 for r in rows if r.get("h1b_tier") in ("high_volume", "active"))
    top3 = select_daily_drops(rows, {}, max_posts=3)
    return {
        "total_active": len(rows),
        "companies_count": len(companies),
        "median_overall": med(all_hr),
        "median_ai": med(ai_hr),
        "median_swe": med(swe_hr),
        "active_h1b": active_h1b,
        "top3": top3,
    }


def format_weekly_tweets(snap: Dict[str, Any]) -> Tuple[str, str]:
    week_label = datetime.now(timezone.utc).strftime("%Y-W%V")
    lines = [
        f"📡 NA Tech Internship Pulse ({week_label})",
        f"• {snap['total_active']:,} live roles · {snap['companies_count']} employers",
        f"• Median: ${snap['median_overall']}/hr (AI ${snap['median_ai']} · SWE ${snap['median_swe']})",
        f"• {snap['active_h1b']:,} roles at active H-1B sponsors",
    ]
    for r in snap["top3"][:2]:
        sal_part = f" · {r['salary']}" if r.get("salary") else ""
        lines.append(f"→ {compact_text(r['company'], 14)}{sal_part}")
    lines.append("Top 20 & filters in reply 👇 #CSMajors")
    main_tweet = "\n".join(lines)
    if len(main_tweet) > 278:
        main_tweet = main_tweet[:275].rstrip() + "…"

    reply_tweet = (
        f"Weekly Top 20 Digest (EN / 中文, zero ads):\n"
        f"{SITE_URL}/digest/latest?utm_source=x&utm_campaign=weekly_pulse\n\n"
        f"Live RSS 2.0 (Discord/Slack):\n"
        f"{SITE_URL}/api/rss?utm_source=x&utm_campaign=weekly_pulse"
    )
    return main_tweet, reply_tweet


def build_discord_daily_payload(jobs: List[Dict[str, Any]], total_active: int) -> Dict[str, Any]:
    embeds = []
    for job in jobs:
        comp_qs = urllib.parse.urlencode(
            {
                "company": job["company"],
                "utm_source": "discord",
                "utm_medium": "webhook",
                "utm_campaign": "daily_drop",
            }
        )
        radar_url = f"{SITE_URL}/?{comp_qs}"
        fields = [
            {"name": "Location", "value": compact_location(job.get("location") or "", 60), "inline": True},
            {"name": "Disclosed Pay", "value": job.get("salary") or "Unstated in JD", "inline": True},
            {
                "name": "Degree",
                "value": DEGREE_LABELS.get(job.get("degree_level") or "", "Open / Unspecified"),
                "inline": True,
            },
            {
                "name": "Work Auth & H-1B Ref",
                "value": (
                    ("JD: Sponsor OK · " if job.get("visa_status") == "sponsorship_explicitly_supported" else "JD: Unstated · ")
                    + H1B_LABELS.get(job.get("h1b_tier") or "", "No USCIS Tier")
                ),
                "inline": False,
            },
            {
                "name": "Links",
                "value": f"[Apply Direct ({SOURCE_LABELS.get(job.get('source_type') or '', 'ATS')})]({job['url']}) · [Inspect JD Evidence on InternPing]({radar_url})",
                "inline": False,
            },
        ]
        embeds.append(
            {
                "title": f"{job['company']} — {compact_text(job['role'], 90)}",
                "url": radar_url,
                "color": 0xC2410C,
                "fields": fields,
                "footer": {
                    "text": f"InternPing · 实习雷达 · {total_active:,} verified live openings · Zero ads",
                },
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
    return {
        "username": "InternPing Radar",
        "content": "📡 **Fresh Verified Internship Drop** (Direct ATS · Zero Ads)",
        "embeds": embeds,
    }


def build_discord_weekly_payload(snap: Dict[str, Any]) -> Dict[str, Any]:
    week_label = datetime.now(timezone.utc).strftime("%Y-W%V")
    digest_url = f"{SITE_URL}/digest/latest?utm_source=discord&utm_medium=webhook&utm_campaign=weekly_pulse"
    lines = []
    for r in snap["top3"]:
        sal_part = f" · **{r['salary']}**" if r.get("salary") else ""
        lines.append(f"• **{r['company']}** — [{compact_text(r['role'], 56)}]({r['url']}){sal_part}")
    return {
        "username": "InternPing Radar",
        "embeds": [
            {
                "title": f"📡 InternPing Weekly Market Pulse ({week_label})",
                "url": digest_url,
                "color": 0xC2410C,
                "description": (
                    f"**{snap['total_active']:,}** verified active openings across **{snap['companies_count']}** employers.\n"
                    f"Disclosed hourly median: **${snap['median_overall']}/hr** (AI/ML **${snap['median_ai']}/hr** · SWE **${snap['median_swe']}/hr**).\n"
                    f"Active USCIS H-1B sponsor openings: **{snap['active_h1b']:,}**."
                ),
                "fields": [
                    {"name": "Standout Verified Drops", "value": "\n".join(lines) or "See digest", "inline": False},
                    {
                        "name": "Browse & Subscribe",
                        "value": f"[Open Weekly Top 20 Digest →]({digest_url}) · [Explore All Roles]({SITE_URL}/?utm_source=discord)",
                        "inline": False,
                    },
                ],
                "footer": {"text": "InternPing · 实习雷达 · 100% Daily Stratified Audit Pass"},
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        ],
    }


def _pct_encode(val: str) -> str:
    return urllib.parse.quote(str(val), safe="~")


def _oauth1_header(
    method: str,
    url: str,
    api_key: str,
    api_secret: str,
    access_token: str,
    access_secret: str,
    extra_params: Optional[Dict[str, str]] = None,
) -> str:
    oauth_params = {
        "oauth_consumer_key": api_key,
        "oauth_nonce": secrets.token_hex(16),
        "oauth_signature_method": "HMAC-SHA1",
        "oauth_timestamp": str(int(time.time())),
        "oauth_token": access_token,
        "oauth_version": "1.0",
    }
    parsed = urllib.parse.urlsplit(url)
    base_url = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
    sig_params: List[Tuple[str, str]] = list(oauth_params.items())
    for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True):
        sig_params.append((k, v))
    if extra_params:
        for k, v in extra_params.items():
            sig_params.append((k, v))

    param_str = "&".join(
        f"{_pct_encode(k)}={_pct_encode(v)}"
        for k, v in sorted(sig_params, key=lambda kv: (_pct_encode(kv[0]), _pct_encode(kv[1])))
    )
    base_string = "&".join([method.upper(), _pct_encode(base_url), _pct_encode(param_str)])
    signing_key = f"{_pct_encode(api_secret)}&{_pct_encode(access_secret)}"
    digest = hmac.new(signing_key.encode("utf-8"), base_string.encode("utf-8"), hashlib.sha1).digest()
    oauth_params["oauth_signature"] = base64.b64encode(digest).decode("ascii")

    header_val = ", ".join(f'{_pct_encode(k)}="{_pct_encode(v)}"' for k, v in sorted(oauth_params.items()))
    return f"OAuth {header_val}"


def x_upload_media(
    image_path: str,
    api_key: str,
    api_secret: str,
    access_token: str,
    access_secret: str,
) -> Optional[str]:
    if not image_path or not os.path.exists(image_path):
        return None
    url = "https://upload.twitter.com/1.1/media/upload.json"
    auth = _oauth1_header("POST", url, api_key, api_secret, access_token, access_secret)
    with open(image_path, "rb") as f:
        resp = requests.post(url, headers={"Authorization": auth}, files={"media": f}, timeout=30)
    if resp.status_code >= 400:
        logging.warning(f"X media upload failed ({resp.status_code}): {resp.text[:250]}")
        return None
    return resp.json().get("media_id_string")


def x_post_tweet(
    text: str,
    api_key: str,
    api_secret: str,
    access_token: str,
    access_secret: str,
    reply_to_id: Optional[str] = None,
    media_id: Optional[str] = None,
) -> str:
    url = "https://api.twitter.com/2/tweets"
    payload: Dict[str, Any] = {"text": text}
    if reply_to_id:
        payload["reply"] = {"in_reply_to_tweet_id": reply_to_id}
    if media_id:
        payload["media"] = {"media_ids": [media_id]}
    auth = _oauth1_header("POST", url, api_key, api_secret, access_token, access_secret)
    resp = requests.post(
        url,
        headers={"Authorization": auth, "Content-Type": "application/json"},
        json=payload,
        timeout=30,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"X API HTTP {resp.status_code}: {resp.text[:300]}")
    tweet_id = (resp.json().get("data") or {}).get("id")
    if not tweet_id:
        raise RuntimeError(f"Unexpected X API response: {resp.text[:200]}")
    return str(tweet_id)


def post_discord_webhook(webhook_url: str, payload: Dict[str, Any]) -> None:
    resp = requests.post(webhook_url, json=payload, timeout=20)
    if resp.status_code >= 400:
        raise RuntimeError(f"Discord webhook HTTP {resp.status_code}: {resp.text[:300]}")


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
    parser = argparse.ArgumentParser(description="Publish high-signal InternPing alerts to X and Discord")
    parser.add_argument("--mode", choices=["daily", "weekly"], default="daily")
    parser.add_argument("--max-posts", type=int, default=1, help="Max daily job drops to publish per run")
    parser.add_argument("--image", default="", help="Optional PNG visual card to attach to X main tweet")
    parser.add_argument("--dry-run", action="store_true", help="Print formatted payloads without posting")
    args = parser.parse_args()

    x_api_key = os.getenv("X_API_KEY", "").strip()
    x_api_secret = os.getenv("X_API_SECRET", "").strip()
    x_access_token = os.getenv("X_ACCESS_TOKEN", "").strip()
    x_access_secret = os.getenv("X_ACCESS_TOKEN_SECRET", "").strip()
    has_x = all([x_api_key, x_api_secret, x_access_token, x_access_secret])
    discord_url = os.getenv("DISCORD_WEBHOOK_URL", "").strip()
    has_discord = bool(discord_url)

    if not args.dry_run and not has_x and not has_discord:
        logging.info("No X API or Discord Webhook secrets configured; skipping social dispatch cleanly.")
        return

    rows = load_active_internships()
    if not rows:
        logging.warning("No active internships in SQLite; skipping.")
        return

    cache = load_posted_cache()
    now_iso = datetime.now(timezone.utc).isoformat()
    cache_dirty = False

    if args.mode == "weekly":
        snap = compute_weekly_snapshot(rows)
        main_tweet, reply_tweet = format_weekly_tweets(snap)
        discord_payload = build_discord_weekly_payload(snap)

        if args.dry_run:
            print("=== [DRY RUN] X WEEKLY MAIN TWEET ({} chars) ===".format(len(main_tweet)))
            print(main_tweet)
            print("\n=== [DRY RUN] X WEEKLY REPLY ({} chars) ===".format(len(reply_tweet)))
            print(reply_tweet)
            print("\n=== [DRY RUN] DISCORD WEEKLY PAYLOAD ===")
            print(json.dumps(discord_payload, indent=2, ensure_ascii=False))
            return

        if has_x:
            media_id = x_upload_media(args.image, x_api_key, x_api_secret, x_access_token, x_access_secret)
            tid = x_post_tweet(main_tweet, x_api_key, x_api_secret, x_access_token, x_access_secret, media_id=media_id)
            rid = x_post_tweet(reply_tweet, x_api_key, x_api_secret, x_access_token, x_access_secret, reply_to_id=tid)
            logging.info(f"Published weekly pulse to X: main={tid}, reply={rid}")
        if has_discord:
            post_discord_webhook(discord_url, discord_payload)
            logging.info("Published weekly pulse to Discord.")
        return

    # Daily mode: select top unposted high-signal drops
    if args.dry_run:
        drops = select_daily_drops(rows, cache.get("x", {}), max_posts=max(1, args.max_posts))
        for idx, job in enumerate(drops, 1):
            main_t, reply_t = format_daily_tweets(job, len(rows))
            print(f"=== [DRY RUN] X DAILY DROP #{idx} MAIN ({len(main_t)} chars) ===")
            print(main_t)
            print(f"\n=== [DRY RUN] X DAILY DROP #{idx} REPLY ({len(reply_t)} chars) ===")
            print(reply_t)
            print()
        if drops:
            print("=== [DRY RUN] DISCORD DAILY PAYLOAD ===")
            print(json.dumps(build_discord_daily_payload(drops, len(rows)), indent=2, ensure_ascii=False))
        return

    if has_x:
        x_drops = select_daily_drops(rows, cache.get("x", {}), max_posts=max(1, args.max_posts))
        for job in x_drops:
            main_t, reply_t = format_daily_tweets(job, len(rows))
            media_id = x_upload_media(args.image, x_api_key, x_api_secret, x_access_token, x_access_secret)
            tid = x_post_tweet(main_t, x_api_key, x_api_secret, x_access_token, x_access_secret, media_id=media_id)
            rid = x_post_tweet(reply_t, x_api_key, x_api_secret, x_access_token, x_access_secret, reply_to_id=tid)
            cache["x"][job["url"]] = {"posted_at": now_iso, "tweet_id": tid, "reply_id": rid, "company": job["company"]}
            cache_dirty = True
            logging.info(f"Posted daily drop to X: {job['company']} — {job['role']} (tweet={tid})")

    if has_discord:
        d_drops = select_daily_drops(rows, cache.get("discord", {}), max_posts=max(1, args.max_posts))
        if d_drops:
            post_discord_webhook(discord_url, build_discord_daily_payload(d_drops, len(rows)))
            for job in d_drops:
                cache["discord"][job["url"]] = {"posted_at": now_iso, "company": job["company"]}
            cache_dirty = True
            logging.info(f"Posted {len(d_drops)} daily drop(s) to Discord webhook.")

    if cache_dirty:
        save_posted_cache(cache)


if __name__ == "__main__":
    main()
