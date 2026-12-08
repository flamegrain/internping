# 📡 InternPing (实习雷达)

[![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Cloudflare Workers](https://img.shields.io/badge/Edge%20API-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare%20D1%20(SQLite)-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Data Quality Audit](https://img.shields.io/badge/Stratified%20Audit%20(n%3D120)-100%25%20PASS-10B981)](./backend/data_quality_audit.json)
[![Live Site](https://img.shields.io/badge/Live-internping.com-C2410C)](https://internping.com/)

[English] | [简体中文](./README.zh-CN.md) | 🌐 **Live Site**: [internping.com](https://internping.com/) | 📡 **RSS Feed**: [`/api/rss`](https://internping.com/api/rss)

An **auditable, evidence-backed full-stack internship aggregation platform** built for North American college students (BS, MS, PhD, domestic & F-1 international) hunting Tech, AI/ML, Quant, Data, Hardware, and Research roles. Tracks **1,509 verified active internships** across **504 companies** through Official Career APIs, Public ATS feeds (Workday CXS, SmartRecruiters, Ashby, Greenhouse & Lever), Official Portals, and ATS-enriched community repositories—with **zero simulated listings, zero placeholder compensation, and 100% verbatim JD evidence traceability**.

![Dashboard Preview](assets/homepage_preview_v3.png)

---

## ✨ Key Student-Focused Capabilities

- **🎓 Degree-Level Targeting & Persistent Student Profile**: Extracts explicit degree eligibility (`BS / Undergrad`, `BS / MS`, `Master's / MS`, `MS / PhD`, `PhD Only`, `Underclassmen`) with verbatim JD quotes. Your chosen **My Degree Level** and **`Hide U.S. Citizen / Clearance Only`** international mode are saved in `localStorage` so returning visits automatically hide mismatched or restricted roles.
- **🌍 Two-Layer Visa & Work Authorization Context**:
  - **Layer 1 (Posting JD Truth)**: Strictly classifies current JD text into `Sponsor OK`, `No Sponsor / U.S. Citizen`, `Visa Review`, or `Visa Unstated` with verbatim quotes—never fabricating probabilistic scores.
  - **Layer 2 (Company Historical H-1B Reference)**: Independently overlays USCIS H-1B Employer Data Hub (`FY2020–FY2025`) company sponsorship trends (`H-1B High Vol`, `H-1B Active`, `Defense / ITAR`) across **929 active postings**, clearly labeled as historical company reference rather than a posting-level guarantee.
- **⚡ Automated Community ATS Enrichment**: Automatically resolves community links pointing to Greenhouse (including custom-domain `?gh_jid=`), Lever (US/EU), Ashby, SmartRecruiters, and Workday CXS (with per-host rate limiting & 429 circuit breaker) directly against employer JSON APIs—upgrading sparse links with authentic `posted_at`, disclosed compensation (**267+ roles**), structured skills (**508+ roles**), and degree evidence (**521+ roles**).
- **🗺️ Metro Area / Canada Filtering & Tech Stack Skill Chips**: Smart metro mapping ensures selecting **SF Bay Area** captures Santa Clara, Mountain View, Menlo Park, Palo Alto, Cupertino, and San Jose (no missed FAANG/semiconductor roles); **NYC Metro**, **Seattle Metro**, **Boston Metro**, **Austin / Texas**, **Chicago**, **Canada (Toronto / Waterloo / Vancouver / Montreal)**, and **Remote** are supported alongside 1-click skill chips (`Python`, `C++`, `Java`, `TypeScript`, `React`, `PyTorch`, `SQL`, `Go`, `Rust`, `Docker`, `AWS`, `Kubernetes`).
- **📊 Live Recruiting Season Market Insights**: Collapsible real-time benchmark dashboard displaying disclosed hourly pay medians & IQR by role category (**\$47/hr overall median**, `n = 266`), degree target distribution, USCIS H-1B sponsor landscape, top active hiring companies, and most requested JD skills.

![Market Insights Preview](assets/insights_preview.png)

- **🗂️ Local-First Application CRM & Cross-Device Backup**: Track `Saved` and `Applied` roles across `Applied / OA / Interview / Offer / Rejected` stages with a live **Pipeline Funnel filter bar**, per-role **Personal Notes**, **`Hide Applied`** smart pagination backfill, **Export CSV** (including notes), and **JSON Backup / Restore** for zero-account cross-device sync.
- **📡 Real-Time RSS 2.0 Feeds & Crowdsourced Dead-Link Protection**: Subscribe to filtered `/api/rss` feeds directly in **Discord (MonitoRSS / FeedCord)**, **Slack (`/feed subscribe`)**, or any RSS reader. Students can also click **`Report Closed`** on expired links to trigger live ATS/HTTP liveness checks and keep dead postings out of the list.

---

## 🛡️ Data Authenticity & Zero-Fabrication Architecture

Every record entering the database passes strict governance rules in [`backend/data_quality.py`](backend/data_quality.py):

1. **Zero Simulated Jobs or Placeholder Fields**: Simulated collectors (`BLOCKED_SOURCE_TYPES`), placeholder salaries (`"$30 - $60 / hr"`, `"Competitive"`), and generic skill templates (`"Python, React, SQL"`) are blocked at ingestion. Fields stay `null` unless backed by verbatim JD quotes in `extraction_evidence`.
2. **Dedicated Job Detail URL Gatekeeper**: Every active record must resolve to a unique job detail URL or requisition ID (`is_dedicated_job_detail_url()`). Generic `/search` or `/careers` portals are rejected or quarantined as `pending_review`.
3. **Separated Lifecycle Timestamps**:
   - `posted_at`: Authentic employer/ATS publication date (`null` if upstream only exposes relative discovery age).
   - `first_seen_at`: Exact UTC timestamp when our radar first discovered the posting.
   - `last_verified_at`: Most recent UTC timestamp confirming the posting remains active.
4. **Explicit `job_type`, `role_category`, `degree_level` & `season_term` Classification**: Isolates non-student and full-time new-grad roles so default listings contain only verified `internship`, `co-op`, and `fellowship` openings, tagged with structured `season_term` (`summer_2027`, `winter_spring_2027`, `fall_2026`, `rolling`) and clean multi-location formatting.
5. **Source-Level Lifecycle Authority Protection (`status_authority`)**: Enforces `official_api (100)` > `public_ats (90)` > `official_portal (80)` > `community_verified (60)`. A lower-authority community feed can never reactivate a role already closed by an official API, ATS API, or live dead-link check.

---

## 📊 Stratified Data Quality Verification (`n = 120`)

Every daily sync runs [`backend/audit_data_quality.py`](backend/audit_data_quality.py) across **120 stratified records** sampled proportionally across all source tiers. The latest report is stored in [`backend/data_quality_audit.json`](backend/data_quality_audit.json) and served live at `GET /api/data-quality/audit`:

| Metric | Calculation Formula | Target | Audited Result (`n = 120`) | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Valid Unique Detail URL Rate** | Dedicated job detail URLs / Sampled records | `≥ 98%` | **100.0%** (`120 / 120`) | ✅ PASS |
| **Internship Type Accuracy** | Verified target types (`internship`/`co-op`/`fellowship`) / Sampled records | `≥ 95%` | **100.0%** (`120 / 120`) | ✅ PASS |
| **Duplicate Record Rate** | Records sharing canonical URL or `canonical_key` / Sampled records | `≤ 2%` | **0.0%** (`0 / 120`) | ✅ PASS |
| **Posted Date Accuracy** | Authentic employer `posted_at` matching upstream ATS/API / Records with `posted_at` | `≥ 95%` | **100.0%** (`55 / 55`) | ✅ PASS |
| **Salary Accuracy** | Structured `salary_min`/`max`/`period` matching verbatim `salary_quote` / Records with salary | `≥ 98%` | **100.0%** (`19 / 19`) | ✅ PASS |
| **Visa Evidence Coverage** | Explicit visa classifications backed by verbatim `visa_evidence` / Explicit judgments | `100%` | **100.0%** (`7 / 7`) | ✅ PASS |

Re-run the audit locally at any time:
```bash
python3 backend/audit_data_quality.py
```

---

## 📂 Multi-Tier Data Sources & Daily Automation

| Priority Tier | Source Type | Channels & Representative Employers | Capabilities |
| :---: | :--- | :--- | :--- |
| **Tier 1 (`100`)** | `official_api` | **Microsoft Careers API**, **Morgan Stanley Talent API** | Authentic `posted_at`, direct req IDs, top lifecycle authority |
| **Tier 2 (`90`)** | `public_ats` | **Direct ATS + Auto-Enriched Community ATS**: Workday CXS (NVIDIA, Adobe, Salesforce, Intel, Boeing, Capital One, Rockwell), SmartRecruiters (Western Digital, Bosch, ServiceNow), Ashby (Ramp, Notion, Perplexity, Cohere, Skydio, Vanta), Greenhouse & Lever (Stripe, Databricks, Cloudflare, Figma, Scale AI, SpaceX, Robinhood, Pinterest, Palantir, Duolingo, Waymo, Nintendo, Roblox) | Full HTML JD parsing, verbatim `salary_quote`, `required_skills` vs `preferred_skills`, degree & visa quotes, live 404/unlisted closure detection |
| **Tier 3 (`80`)** | `official_portal` | **Apple**, **Meta**, **Google**, **Amazon**, **JPMorgan Chase**, **Goldman Sachs**, **NASA STEM** | Direct portal job detail URLs and official requisition tracking |
| **Tier 4 (`60`)** | `community_verified` | **SimplifyJobs Summer 2027 & Summer 2026 Internships** | Broad 500+ employer coverage, explicit `🛂` (No Sponsor), `🇺🇸` (U.S. Citizen), and `🔒` (Closed) flags, automatically upgraded to `public_ats` whenever backed by a public ATS endpoint |

Automated GitHub Actions workflows:
- [`.github/workflows/daily-sync.yml`](.github/workflows/daily-sync.yml): Runs daily multi-source sync, incremental ATS enrichment, dead-link verification (`--check-links`), stale pruning (`--prune-stale`), and gated 120-sample audit before committing updated data.
- [`.github/workflows/weekly-digest.yml`](.github/workflows/weekly-digest.yml): Sends the Monday Top 20 Weekly Digest via Resend.

---

## 🔌 RESTful API Reference

All endpoints are mounted under both `/` and `/api`:

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/internships` | `GET` | Paginated verified internships with full filtering: `search` (company/role/location/skills), `degree_level` (`bachelors`, `masters`, `phd`, `underclassmen`, `phd_only`, `masters_only`), `location` (Metro & Canada aliases), `skill`, `role_category`, `visa_status`, `exclude_restricted`, `term` (`summer_2027`, `winter_spring_2027`, `rolling`), `high_salary`, `source_type`, `job_type`, `days`, `sort_by` (`latest`, `posted_at`, `highest_salary`, `official_first`). Attaches separate `company_h1b_history` reference. |
| `/api/rss` | `GET` | Standard **RSS 2.0 XML** feed (`application/rss+xml`) supporting all `/api/internships` filter query parameters for Discord, Slack, and RSS readers. |
| `/api/insights` | `GET` | Real-time recruiting season market insights: disclosed hourly pay benchmarks (median/P25/P75/max), degree breakdown, USCIS H-1B sponsor landscape, freshness velocity, top hiring companies, and top requested JD skills. |
| `/api/internships/{id}/report-closed` | `POST` | Crowdsourced dead-link reporting with optional live ATS/HTTP liveness verification (`verify_live: true`). |
| `/api/stats` | `GET` | Live verified totals, F-1 friendly count, AI/SWE counts, disclosed salary & degree counts, and embedded `audit_summary`. |
| `/api/data-quality/audit` | `GET` | Full 120-sample stratified audit JSON report with all 6 quality metrics. |
| `/api/crawler/health` | `GET` | Per-source telemetry, tier counts, and `CrawlerAlert` logs. |
| `/api/subscribe` & `/api/subscribe/preview` | `POST` / `GET` | Weekly Monday Top 20 email digest subscription & live HTML preview. |

---

## ⚙️ Getting Started

### 1. Backend Setup
```bash
git clone https://github.com/flamegrain/internship-aggregator.git
cd internship-aggregator

python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Run multi-source sync, ATS enrichment, dead-link check & 120-sample audit
python3 backend/sync_verified_sources.py --check-links
python3 backend/audit_data_quality.py

# Start the FastAPI server
uvicorn backend.main:app --reload
```

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

---

## 📁 Project Structure

```text
internship-aggregator/
├── .github/workflows/
│   ├── daily-sync.yml                # Automated daily sync, ATS enrichment, dead-link check, audit & D1 push
│   └── weekly-digest.yml             # Monday Top 20 newsletter dispatch
├── cloudflare.config.ts              # Cloudflare Workers + Workers Static Assets + D1 config
├── cloudflare-worker/
│   ├── schema.sql                    # Cloudflare D1 schema (internping-db)
│   └── src/index.js                  # Production Edge API + SPA Static Assets router
├── api/
│   └── index.py                      # Local / legacy FastAPI entrypoint
├── assets/
│   ├── homepage_preview_v3.png       # Latest high-DPI dashboard preview
│   └── insights_preview.png          # Recruiting Season Market Insights panel preview
├── backend/
│   ├── main.py                       # FastAPI routes (/internships, /rss, /insights, /report-closed, /stats, /audit)
│   ├── models.py                     # SQLModel tables (Internship, Subscription, CrawlerAlert, ClosedReport)
│   ├── data_quality.py               # Zero-fabrication rules, URL/visa/degree/category/season/location classifiers
│   ├── enrich_community_ats.py       # Per-host rate-limited ATS JSON enrichment (GH/Lever/Ashby/SR/Workday)
│   ├── check_dead_links.py           # Lightweight ATS/HTTP dead-link & closed-banner verifier
│   ├── h1b_sponsor_data.py           # Curated USCIS H-1B Employer Data Hub (FY2020–FY2025) reference layer
│   ├── sync_verified_sources.py      # Multi-tier sync orchestrator & idempotent SQLite migration
│   ├── sync_to_d1.py                 # Automated SQLite -> Cloudflare D1 publisher
│   ├── audit_data_quality.py         # 120-sample stratified audit runner
│   ├── data_quality_audit.json       # Latest verified audit output
│   └── crawlers/                     # Dedicated collectors (ats.py, microsoft.py, morgan_stanley.py, etc.)
├── frontend/
│   └── src/
│       ├── App.jsx                   # Unified dashboard, URL sync, Hide Applied backfill & Applied funnel
│       ├── hooks/
│       │   ├── useJobTracker.js      # Saved/Applied stages, personal notes, CSV export & JSON backup/restore
│       │   └── useUserPreferences.js # Persistent degree level, international switch & local reported-closed state
│       └── components/
│           ├── LiveStatsBanner.jsx   # Animated counters & Audit Passed badge
│           ├── MarketInsightsPanel.jsx # Collapsible pay benchmarks, degree, H-1B, companies & top skills panel
│           ├── QuickFilterNav.jsx    # Degree level, Metro/Canada, visa switch, quick picks & skill chips
│           ├── InternshipCard.jsx    # Verbatim evidence drawer, H-1B ref, notes, Report Closed & clean locations
│           ├── RssFeedModal.jsx      # Dynamic filtered RSS 2.0 URL builder for Discord/Slack/Readers
│           └── EmailSubscription.jsx # Weekly digest subscription + preview modal
├── README.md
└── README.zh-CN.md
```

---

## 📄 License

This project is licensed under the MIT License.
