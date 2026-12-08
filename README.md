# 📡 InternPing · 实习雷达

[![Live Site](https://img.shields.io/badge/Live-internping.com-C2410C)](https://internping.com/)
[![Cloudflare Workers](https://img.shields.io/badge/Edge%20API-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare%20D1%20(SQLite)-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Data Quality Audit](https://img.shields.io/badge/Stratified%20Audit%20(n%3D120)-100%25%20PASS-10B981)](./backend/data_quality_audit.json)

[English] | [简体中文](./README.zh-CN.md) | 🌐 **Live Site**: [internping.com](https://internping.com/) | 📡 **RSS Feed**: [`/api/rss`](https://internping.com/api/rss)

**InternPing** is an **auditable, evidence-backed internship radar** built for North American college students (BS, MS, PhD, domestic & F-1 international) hunting Tech, AI/ML, Quant, Data, Hardware, and Research roles. Powered by **Cloudflare Workers + D1**, it tracks **1,445 verified active student openings** across **508 direct employers** through Official Career APIs, Public ATS feeds (Workday CXS, SmartRecruiters, Ashby, Greenhouse & Lever), Official Portals, and ATS-enriched community repositories—with **zero ads, zero login walls, zero simulated listings, and 100% verbatim JD evidence traceability**.

![InternPing Dashboard Preview](assets/homepage_preview_v3.png)

---

## ✨ Key Student-Focused Capabilities

- **🎓 Degree-Level Targeting & Persistent Student Profile**: Extracts explicit degree eligibility (`BS / Undergrad`, `BS / MS`, `Master's / MS`, `MS / PhD`, `PhD Only`, `Underclassmen`) with verbatim JD quotes (**525+ roles**). Your chosen **Degree Level**, **Region**, **`Hide Citizen / Clearance`**, and **`Hide Defense / ITAR`** preferences persist locally so returning visits stay cleanly tailored.
- **🌍 Two-Layer Visa & Work Authorization Context**:
  - **Layer 1 (Posting JD Truth)**: Strictly classifies current JD text into `Sponsor OK`, `No Sponsor / U.S. Citizen`, `Visa Review`, or `Visa Unstated` with verbatim quotes—never fabricating probabilistic scores.
  - **Layer 2 (Company Historical H-1B Reference)**: Independently overlays USCIS H-1B Employer Data Hub (`FY2020–FY2025`) company sponsorship history (`H-1B High Vol`, `H-1B Active`, `Defense / ITAR`) across **916 active postings** (`844` at Active H-1B Sponsors), clearly labeled as historical company reference rather than a posting-level guarantee.
- **⚡ Automated Community ATS Enrichment**: Resolves community links pointing to Greenhouse (including custom-domain `?gh_jid=`), Lever (US/EU), Ashby, SmartRecruiters, and Workday CXS (with per-host rate limiting & 429 circuit breaker) directly against employer JSON APIs—upgrading sparse links with authentic `posted_at`, disclosed compensation (**268+ roles**), structured skills (**541+ roles**), and degree evidence (**525+ roles**).
- **🗺️ Region / Metro Filters, Pay Floors & Multi-Skill AND Chips**: Filter by **Region** (`All Regions`, `US & Canada`, `U.S. Only`), **Metro Area** (`SF Bay Area`, `NYC Metro`, `Seattle Metro`, `Boston Metro`, `Austin / Texas`, `Chicago`, `Canada`, `Remote`), **Pay Floor** (`$35+`, `$50+`, `$65+/hr`), and multi-select **Tech Stack AND chips** (`Python`, `C++`, `Java`, `TypeScript`, `React`, `PyTorch`, `SQL`, `Go`, `Rust`, `Docker`, `AWS`, `Kubernetes`).
- **📊 Live Recruiting Season Market Insights**: Collapsible real-time benchmark dashboard displaying disclosed hourly pay medians & IQR by role category (**$47/hr overall median**, `n = 264`), degree target distribution, USCIS H-1B sponsor landscape, top active hiring companies, and most requested JD skills.

![InternPing Market Insights Preview](assets/insights_preview.png)

- **🗂️ Warm Editorial UI (Grid & Compact Table) + Local-First CRM**: Switch seamlessly between **Card Grid** and high-density **Compact Table** views (`24 / 48` per page), share formatted openings in one click, and track `Saved` and `Applied` roles across `Applied / OA / Interview / Offer / Rejected` stages with **OA/Interview deadline countdowns**, **Saved/Applied search**, per-role **Personal Notes**, **`Hide Applied`** backfill, **Export CSV** (with deadlines & notes), and **JSON Backup / Restore** for zero-account cross-device sync.
- **📡 Real-Time RSS 2.0 Feeds & Persistent D1 Dead-Link Protection**: Subscribe to filtered `/api/rss` feeds directly in **Discord (MonitoRSS / FeedCord)**, **Slack (`/feed subscribe`)**, or any RSS reader. Clicking **`Report Closed`** persists reports to Cloudflare D1 and triggers live ATS/HTTP liveness verification to keep expired postings out of the feed.

---

## 🛡️ Data Authenticity & Zero-Fabrication Architecture

Every record entering the database passes strict governance rules in [`backend/data_quality.py`](backend/data_quality.py):

1. **Zero Simulated Jobs or Placeholder Fields**: Simulated collectors (`BLOCKED_SOURCE_TYPES`), placeholder salaries (`"$30 - $60 / hr"`, `"Competitive"`), and generic skill templates (`"Python, React, SQL"`) are blocked at ingestion. Fields stay `null` unless backed by verbatim JD quotes in `extraction_evidence`.
2. **Dedicated Job Detail URL Gatekeeper**: Every active record must resolve to a unique job detail URL or requisition ID (`is_dedicated_job_detail_url()`). Generic `/search` or `/careers` portals are rejected or quarantined as `pending_review`.
3. **Separated Lifecycle Timestamps**:
   - `posted_at`: Authentic employer/ATS publication date (`null` if upstream only exposes relative discovery age).
   - `first_seen_at`: Exact UTC timestamp when InternPing first discovered the posting.
   - `last_verified_at`: Most recent UTC timestamp confirming the posting remains active.
4. **Explicit `job_type`, `role_category`, `degree_level`, `season_term` & `region` Classification**: Isolates non-student and full-time new-grad roles so default listings contain only verified `internship`, `co-op`, and `fellowship` openings, tagged with structured `season_term` (`summer_2027`, `winter_spring_2027`, `fall_2026`, `rolling`) and `region` (`us`, `canada`, `us_canada`, `international`).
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
| **Salary Accuracy** | Structured `salary_min`/`max`/`period` matching verbatim `salary_quote` / Records with salary | `≥ 98%` | **100.0%** (`14 / 14`) | ✅ PASS |
| **Visa Evidence Coverage** | Explicit visa classifications backed by verbatim `visa_evidence` / Explicit judgments | `100%` | **100.0%** (`5 / 5`) | ✅ PASS |

Re-run the audit locally at any time:
```bash
python3 backend/audit_data_quality.py
```

---

## 📂 Multi-Tier Data Sources & Daily Cloudflare D1 Automation

| Priority Tier | Source Type | Channels & Representative Employers | Capabilities |
| :---: | :--- | :--- | :--- |
| **Tier 1 (`100`)** | `official_api` | **Microsoft Careers API**, **Morgan Stanley Talent API** | Authentic `posted_at`, direct req IDs, top lifecycle authority |
| **Tier 2 (`90`)** | `public_ats` | **Direct ATS + Auto-Enriched Community ATS**: Workday CXS (NVIDIA, Adobe, Salesforce, Intel, Boeing, Capital One, Rockwell), SmartRecruiters (Western Digital, Bosch, ServiceNow), Ashby (Ramp, Notion, Perplexity, Cohere, Skydio, Vanta), Greenhouse & Lever (Stripe, Databricks, Cloudflare, Figma, Scale AI, SpaceX, Robinhood, Pinterest, Palantir, Duolingo, Waymo, Nintendo, Roblox) | Full HTML JD parsing, verbatim `salary_quote`, `required_skills` vs `preferred_skills`, degree & visa quotes, live 404/unlisted closure detection |
| **Tier 3 (`80`)** | `official_portal` | **Apple**, **Meta**, **Google**, **Amazon**, **JPMorgan Chase**, **Goldman Sachs**, **NASA STEM** | Direct portal job detail URLs and official requisition tracking |
| **Tier 4 (`60`)** | `community_verified` | **SimplifyJobs Summer 2027 & Summer 2026 Internships** | Broad 500+ employer coverage, explicit `🛂` (No Sponsor), `🇺🇸` (U.S. Citizen), and `🔒` (Closed) flags, automatically upgraded to `public_ats` whenever backed by a public ATS endpoint |

Automated GitHub Actions workflows:
- [`.github/workflows/daily-sync.yml`](.github/workflows/daily-sync.yml): Runs daily multi-source sync, incremental ATS enrichment, dead-link verification (`--check-links`), stale pruning (`--prune-stale`), gated 120-sample audit, and automated SQLite → **Cloudflare D1** sync (`backend/sync_to_d1.py`).
- [`.github/workflows/weekly-digest.yml`](.github/workflows/weekly-digest.yml): Sends the Monday Top 20 Weekly Digest via Resend.

---

## 🔌 RESTful API Reference

Production Edge API served globally via **Cloudflare Workers + D1** at `https://internping.com/api/*` (and locally via FastAPI):

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/internships` | `GET` | Paginated verified internships with full filtering: `search` (company/role/location/skills), `region` (`us`, `canada`, `us_canada`, `international`), `degree_level`, `location` (Metro & Canada aliases), `skill` (comma-separated multi-skill AND filter), `role_category`, `visa_status`, `exclude_restricted`, `exclude_defense`, `term` (`summer_2027`, `winter_spring_2027`, `rolling`), `high_salary`, `min_hourly` (`35`, `50`, `65`), `source_type`, `job_type`, `days`, `sort_by` (`latest`, `posted_at`, `highest_salary`, `official_first`). Attaches separate `company_h1b_history` reference. |
| `/api/rss` | `GET` | Standard **RSS 2.0 XML** feed (`application/rss+xml`) supporting all `/api/internships` filter query parameters for Discord, Slack, and RSS readers. |
| `/api/insights` | `GET` | Real-time recruiting season market insights: disclosed hourly pay benchmarks (median/P25/P75/max), degree breakdown, USCIS H-1B sponsor landscape, freshness velocity, top hiring companies, and top requested JD skills. |
| `/api/internships/{id}/report-closed` | `POST` | Crowdsourced dead-link reporting persisted in Cloudflare D1 with optional live ATS/HTTP liveness verification (`verify_live: true`). |
| `/api/stats` | `GET` | Live verified totals, F-1 friendly count, AI/SWE counts, disclosed salary & degree counts, and embedded `audit_summary`. |
| `/api/data-quality/audit` | `GET` | Full 120-sample stratified audit JSON report with all 6 quality metrics. |
| `/api/crawler/health` | `GET` | Per-source telemetry, tier counts, and `CrawlerAlert` logs. |
| `/api/subscribe` & `/api/subscribe/preview` | `POST` / `GET` | Persistent weekly Monday Top 20 email digest subscription (Cloudflare D1) & live HTML preview. |

---

## ⚙️ Getting Started

### 1. Backend Setup & Local Data Sync
```bash
git clone https://github.com/flamegrain/internping.git
cd internping

python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Run multi-source sync, ATS enrichment, dead-link check & 120-sample audit
python3 backend/sync_verified_sources.py --check-links
python3 backend/audit_data_quality.py

# Start the local FastAPI server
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
internping/
├── .github/workflows/
│   ├── daily-sync.yml                # Daily sync, ATS enrichment, dead-link check, audit & Cloudflare D1 push
│   └── weekly-digest.yml             # Monday Top 20 newsletter dispatch
├── cloudflare.config.ts              # Cloudflare Workers + Workers Static Assets + D1 config
├── cloudflare-worker/
│   ├── schema.sql                    # Cloudflare D1 schema (internping-db)
│   └── src/index.js                  # Production Edge API + SPA Static Assets router
├── assets/
│   ├── homepage_preview_v3.png       # Latest high-DPI Warm Editorial dashboard preview
│   └── insights_preview.png          # Recruiting Season Market Insights panel preview
├── backend/
│   ├── main.py                       # Local FastAPI routes mirroring the Edge Worker API
│   ├── models.py                     # SQLModel tables (Internship, Subscription, CrawlerAlert, ClosedReport)
│   ├── data_quality.py               # Zero-fabrication rules, URL/visa/degree/category/season/region classifiers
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
│       ├── App.jsx                   # Unified dashboard, URL sync, Grid/Table switch, Applied funnel & pagination
│       ├── hooks/
│       │   ├── useJobTracker.js      # Saved/Applied stages, deadlines, personal notes, CSV & JSON backup/restore
│       │   └── useUserPreferences.js # Persistent degree level, international filters & local reported-closed state
│       └── components/
│           ├── LiveStatsBanner.jsx   # Animated counters & Audit Passed badge
│           ├── MarketInsightsPanel.jsx # Collapsible pay benchmarks, degree, H-1B, companies & top skills panel
│           ├── QuickFilterNav.jsx    # Region, degree, Metro/Canada, pay floor, visa switches & multi-skill chips
│           ├── InternshipCard.jsx    # Verbatim evidence drawer, H-1B ref, deadlines, notes & Report Closed
│           ├── InternshipTable.jsx   # High-density compact table view with aligned quick actions
│           ├── RssFeedModal.jsx      # Dynamic filtered RSS 2.0 URL builder for Discord/Slack/Readers
│           └── EmailSubscription.jsx # Weekly digest subscription + preview modal
├── README.md
└── README.zh-CN.md
```

---

## 📄 License

This project is licensed under the MIT License.
