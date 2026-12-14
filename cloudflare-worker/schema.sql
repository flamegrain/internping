-- Cloudflare D1 Schema for InternPing (internping-db)
-- Mirrors backend/models.py + precomputed h1b_tier & app_metadata KV store

CREATE TABLE IF NOT EXISTS internship (
  id INTEGER PRIMARY KEY,
  company TEXT NOT NULL,
  role TEXT NOT NULL,
  location TEXT NOT NULL,
  industry TEXT,
  job_type TEXT NOT NULL DEFAULT 'internship',
  role_category TEXT NOT NULL DEFAULT 'unclassified',
  category_evidence TEXT,
  ai_label INTEGER NOT NULL DEFAULT 0,
  degree_level TEXT,
  degree_evidence TEXT,
  season_term TEXT,
  region TEXT DEFAULT 'us',
  summary TEXT,
  salary TEXT,
  salary_min REAL,
  salary_max REAL,
  salary_period TEXT,
  currency TEXT,
  requirements TEXT,
  required_skills TEXT,
  preferred_skills TEXT,
  extraction_evidence TEXT,
  deadline TEXT,
  visa_status TEXT NOT NULL DEFAULT 'not_specified',
  visa_evidence TEXT,
  visa_source_url TEXT,
  visa_verified_at TEXT,
  international_score INTEGER,
  logo_url TEXT,
  url TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL DEFAULT 'simplify_jobs_github',
  source_type TEXT NOT NULL DEFAULT 'community_verified',
  sources_list TEXT,
  canonical_key TEXT,
  posted_at TEXT,
  posted_date TEXT,
  first_seen_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  status_authority TEXT DEFAULT 'community_verified',
  h1b_tier TEXT,
  role_zh TEXT,
  location_zh TEXT,
  visa_evidence_zh TEXT,
  degree_evidence_zh TEXT,
  category_evidence_zh TEXT,
  extraction_evidence_zh TEXT
);

-- Prune redundant single-column indexes that caused 13x write amplification on D1
DROP INDEX IF EXISTS ix_internship_status_jobtype;
DROP INDEX IF EXISTS ix_internship_company;
DROP INDEX IF EXISTS ix_internship_region;
DROP INDEX IF EXISTS ix_internship_role_category;
DROP INDEX IF EXISTS ix_internship_degree_level;
DROP INDEX IF EXISTS ix_internship_season_term;
DROP INDEX IF EXISTS ix_internship_visa_status;
DROP INDEX IF EXISTS ix_internship_h1b_tier;
DROP INDEX IF EXISTS ix_internship_source_type;
DROP INDEX IF EXISTS ix_internship_first_seen_at;
DROP INDEX IF EXISTS ix_internship_posted_at;

-- 3 surgical partial indexes covering 95%+ of active read traffic with zero temp B-tree sorts
CREATE INDEX IF NOT EXISTS ix_internship_active_latest
  ON internship (first_seen_at DESC, id DESC)
  WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship');

CREATE INDEX IF NOT EXISTS ix_internship_active_cat_latest
  ON internship (role_category, first_seen_at DESC, id DESC)
  WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship');

CREATE INDEX IF NOT EXISTS ix_internship_active_company
  ON internship (company COLLATE NOCASE, first_seen_at DESC, id DESC)
  WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship');

-- Materialized active company directory & ranking (rebuilt on daily sync; ~540 rows)
-- Eliminates full-table GROUP BY / DISTINCT company scans on /companies/* and /sitemap.xml
CREATE TABLE IF NOT EXISTS company_stats (
  slug TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  cnt INTEGER NOT NULL DEFAULT 0,
  logo_url TEXT,
  h1b_tier TEXT,
  last_mod TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_company_stats_cnt
  ON company_stats (cnt DESC, company ASC);

-- Normalized active skill index (eliminates full-table LIKE scans on required_skills / preferred_skills)
CREATE TABLE IF NOT EXISTS internship_skills (
  skill_lower TEXT NOT NULL,
  internship_id INTEGER NOT NULL,
  first_seen_at TEXT NOT NULL,
  PRIMARY KEY (skill_lower, internship_id)
);

CREATE INDEX IF NOT EXISTS ix_internship_skills_lookup
  ON internship_skills (skill_lower, first_seen_at DESC, internship_id DESC);

CREATE INDEX IF NOT EXISTS ix_internship_skills_job
  ON internship_skills (internship_id);

CREATE TABLE IF NOT EXISTS subscription (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_sent_at TEXT
);

CREATE TABLE IF NOT EXISTS closedreport (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  internship_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'no_longer_available',
  client_hash TEXT,
  verified_status TEXT NOT NULL DEFAULT 'pending',
  reported_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_closedreport_internship_id ON closedreport (internship_id);
DROP INDEX IF EXISTS ix_closedreport_client_hash;

CREATE TABLE IF NOT EXISTS app_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_event (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_name TEXT NOT NULL,
  internship_id INTEGER,
  company TEXT,
  label TEXT,
  page_path TEXT,
  lang TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  referrer_host TEXT,
  country TEXT,
  session_hash TEXT,
  created_at TEXT NOT NULL
);

DROP INDEX IF EXISTS ix_analytics_event_name_created;
DROP INDEX IF EXISTS ix_analytics_event_utm_created;
CREATE INDEX IF NOT EXISTS ix_analytics_event_created ON analytics_event (created_at DESC);

CREATE TABLE IF NOT EXISTS rss_feed_consumer (
  consumer_hash TEXT PRIMARY KEY,
  feed_query TEXT NOT NULL,
  user_agent TEXT,
  country TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS ix_rss_feed_consumer_last_seen ON rss_feed_consumer (last_seen_at DESC);
