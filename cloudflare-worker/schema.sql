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

CREATE INDEX IF NOT EXISTS ix_internship_status_jobtype ON internship (status, job_type);
CREATE INDEX IF NOT EXISTS ix_internship_company ON internship (company);
CREATE INDEX IF NOT EXISTS ix_internship_region ON internship (region);
CREATE INDEX IF NOT EXISTS ix_internship_role_category ON internship (role_category);
CREATE INDEX IF NOT EXISTS ix_internship_degree_level ON internship (degree_level);
CREATE INDEX IF NOT EXISTS ix_internship_season_term ON internship (season_term);
CREATE INDEX IF NOT EXISTS ix_internship_visa_status ON internship (visa_status);
CREATE INDEX IF NOT EXISTS ix_internship_h1b_tier ON internship (h1b_tier);
CREATE INDEX IF NOT EXISTS ix_internship_source_type ON internship (source_type);
CREATE INDEX IF NOT EXISTS ix_internship_first_seen_at ON internship (first_seen_at DESC);
CREATE INDEX IF NOT EXISTS ix_internship_posted_at ON internship (posted_at DESC);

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
CREATE INDEX IF NOT EXISTS ix_closedreport_client_hash ON closedreport (client_hash);

CREATE TABLE IF NOT EXISTS app_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
