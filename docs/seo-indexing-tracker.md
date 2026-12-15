# InternPing SEO & Search Indexing Tracker

> **Production Domain:** `https://internping.com`  
> **Dynamic Sitemap:** `https://internping.com/sitemap.xml`  
> **Robots.txt:** `https://internping.com/robots.txt`  
> **GA4 Measurement ID:** `G-0SRGG1J8JX`  
> **Latest Deployment:** Cloudflare Worker `internping` · Version `76ca5fd5-2ea5-491c-a942-1bcb3ba7f521` (2026-12-13)

---

## 1. Deployed Edge SSR Landing Architecture

| Layer | Route Pattern | JSON-LD Schema | Live Count (2026-12-13) |
| :--- | :--- | :--- | ---: |
| **Role Category Hubs** | `/categories`, `/categories/swe-intern`, `/categories/ai-intern`, `/categories/quant-intern`, `/categories/data-intern`, `/categories/research-intern` (+ `?lang=zh`) | `CollectionPage` + `BreadcrumbList` + `ItemList` | 10 category URLs (+ hub) |
| **Core Company Pages** | `/companies`, `/companies/:slug` (e.g. `/companies/palantir`, `/companies/nvidia`, `/companies/stripe`, `/companies/microsoft`, `/companies/point72`) | `CollectionPage` + `Organization` + `BreadcrumbList` + `ItemList` | 150 top active companies (+ hub) |
| **Active Job Detail Pages** | `/jobs/:id` (+ `?lang=zh`) | `JobPosting` (Google Jobs compliant) + `BreadcrumbList` | 1,565 active jobs |
| **Hubs, Digest & Filters** | `/`, `/?lang=zh`, `/digest/latest`, `/?term=summer_2027`, `/?visa=open_to_international`, `/?h1b=active`, etc. | `Organization` + `WebSite` + `Dataset` + `CollectionPage` | 20 URLs |
| **Total Sitemap URLs** | `https://internping.com/sitemap.xml` (`GET` & `HEAD`, 1h Edge Cache) | `5,235` reciprocal `xhtml:link hreflang` entries | **1,745 URLs** |

### Category Coverage Snapshot (2026-12-13)
- **SWE Intern** (`/categories/swe-intern`): **491** active open roles
- **AI / ML Intern** (`/categories/ai-intern`): **214** active open roles
- **Quant Intern** (`/categories/quant-intern`): **19** verified quant/trading open roles (filtered to exclude Quantum hardware/computing & non-finance matches)
- **Data Science Intern** (`/categories/data-intern`): **185** active open roles
- **Research Intern** (`/categories/research-intern`): **116** active open roles

---

## 2. Search Engine Submission Checklist

### Google Search Console (GSC)
- **Console URL:** https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Ainternping.com
- **Sitemap to Submit:** `https://internping.com/sitemap.xml`
- **Priority URLs to Request Indexing (URL Inspection):**
  1. `https://internping.com/categories/swe-intern`
  2. `https://internping.com/categories/ai-intern`
  3. `https://internping.com/categories/quant-intern`
  4. `https://internping.com/companies`
  5. `https://internping.com/companies/nvidia`
  6. `https://internping.com/companies/palantir`
- **Rich Results Test (`JobPosting` validation):** https://search.google.com/test/rich-results?url=https%3A%2F%2Finternping.com%2Fjobs%2F5704

### Bing Webmaster Tools & IndexNow
- **Console URL:** https://www.bing.com/webmasters/sitemaps
- **Site Status:** Verified (`internping.com/`)
- **Sitemap to Submit:** `https://internping.com/sitemap.xml`
- **IndexNow Verification Key:** `https://internping.com/1387e3c6a73947eae89658f5f74ec17b.txt`
- **Automation:** `backend/ping_indexnow.py` (`--mode daily --soft-fail`) wired into `.github/workflows/daily-sync.yml` after D1 sync.

---

## 3. Indexing Progress Log

| Date (UTC+8) | Sitemap URLs | GSC Sitemap Status | GSC Discovered | GSC Indexed | GSC JobPosting Valid | Bing Sitemap Status | Bing Indexed | Notes |
| :--- | ---: | :--- | ---: | ---: | ---: | :--- | ---: | :--- |
| 2026-12-09 | 45 | Success | 45 | — | 0 (pre-SSR) | Pending | 0 | Initial SPA + HTMLRewriter sitemap verified in GSC |
| 2026-12-13 | 1,745 | Success (crawled) | — | — | Rich Results Test PASS (0 errors, `/jobs/5704`) | Pending submit | — | Deployed Edge SSR `/categories/*`, `/companies/*`, hardened `/jobs/:id` `JobPosting` JSON-LD (verified eligible for Google Rich Results) & upgraded 1,745-URL `/sitemap.xml` |
| 2026-12-15 | 1,722 | Success (crawled) | 223+ | **192** | 0 critical errors; 4 non-critical suggestions | IndexNow **HTTP 200** (1,722 URLs pushed) | Pending Bing crawl | **86.1% GSC indexation** (192/223). Upgraded `parseLocationForSchema` (96.2% `addressRegion`), fixed RFC 9309 `robots.txt` for `/api/events` & `/api/`, and launched IndexNow (`1,722` URLs pushed HTTP 200 + daily CI hook) |
