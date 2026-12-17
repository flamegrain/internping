/**
 * InternPing (实习雷达) — Cloudflare Edge Cache & D1 Query Optimizer
 *
 * Cuts D1 rows_read by >99% via:
 *  1) Multi-layer cache (Isolate Memory TTL 15m + Cloudflare Edge Cache API TTL 30m)
 *     for shared catalog data: company directory/ranking (company_stats), skill counts,
 *     category summaries, and related-job recommendations (application-level exclusion).
 *  2) Cloudflare Workers Edge Cache API (caches.default) for BOTH GET & HEAD requests,
 *     with `s-maxage=3600, stale-while-revalidate=86400` and UTM param normalization.
 *  3) Indexed `internship_skills` fast path (eliminates full-table LIKE scans on skill pages).
 *  4) Partial-index fast path (ix_internship_active_latest / _cat_latest / _company)
 *     for /api/internships (24 rows_read vs 1,565+ rows_read, zero temp B-tree).
 *  5) RSS consumer write throttling (2h per poller) & crawler filtering for /api/events.
 */

import {
  SITE_URL,
  ACTIVE_WHERE,
  CATEGORY_ORDER,
  CATEGORY_CONFIGS,
  FLAGSHIP_COMPANIES,
  slugifyCompany,
} from "./seo_catalog.js";

const BOT_UA_RE =
  /(bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client|scrapy)/i;

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
]);

const CANONICAL_PARAM_ORDER = [
  "cat",
  "term",
  "visa",
  "h1b",
  "sal",
  "location",
  "degree",
  "company",
  "skill",
  "lang",
];

const H1B_META = {
  high_volume: {
    tier: "high_volume",
    label: "H-1B History: High-Volume Sponsor",
    short_label: "H-1B High Vol",
    source: "USCIS H-1B Employer Data Hub (FY2020-FY2025)",
    disclaimer:
      "Company-level historical USCIS H-1B sponsorship trend only — NOT a sponsorship guarantee for this specific internship posting.",
  },
  active: {
    tier: "active",
    label: "H-1B History: Active Sponsor",
    short_label: "H-1B Active",
    source: "USCIS H-1B Employer Data Hub (FY2020-FY2025)",
    disclaimer:
      "Company-level historical USCIS H-1B sponsorship trend only — NOT a sponsorship guarantee for this specific internship posting.",
  },
  rare_or_restricted: {
    tier: "rare_or_restricted",
    label: "H-1B History: Rare / Defense Restricted",
    short_label: "H-1B Rare",
    source: "USCIS H-1B Employer Data Hub (FY2020-FY2025)",
    disclaimer:
      "Company-level historical USCIS H-1B sponsorship trend only — defense/federal employers frequently require U.S. Citizenship or ITAR eligibility.",
  },
};

const FAST_PATH_ALLOWED_PARAMS = new Set([
  "status",
  "job_type",
  "role_category",
  "company",
  "skill",
  "sort_by",
  "limit",
  "offset",
  "lang",
]);

// Read-only, request-independent isolate memory cache (plain immutable JSON only; never stores Request/Response).
const MEM_CACHE_MAX_ENTRIES = 256;
const memCache = new Map();

function memGet(key) {
  const entry = memCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    memCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function memSet(key, value, ttlMs) {
  if (memCache.size >= MEM_CACHE_MAX_ENTRIES && !memCache.has(key)) {
    const firstKey = memCache.keys().next().value;
    if (firstKey !== undefined) memCache.delete(firstKey);
  }
  memCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extra,
  };
}

function jsonResponse(data, status = 200, cacheSeconds = 0, swrSeconds = 3600) {
  const headers = corsHeaders({ "Content-Type": "application/json; charset=utf-8" });
  if (cacheSeconds > 0) {
    const browserMax = Math.min(120, cacheSeconds);
    headers["Cache-Control"] =
      swrSeconds > 0
        ? `public, max-age=${browserMax}, s-maxage=${cacheSeconds}, stale-while-revalidate=${swrSeconds}`
        : `public, max-age=${browserMax}, s-maxage=${cacheSeconds}`;
  } else {
    headers["Cache-Control"] = "no-store";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function xmlEscape(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildCanonicalUrl(paramMap) {
  const sp = new URLSearchParams();
  for (const key of CANONICAL_PARAM_ORDER) {
    const val = paramMap[key];
    if (val !== undefined && val !== null && val !== "") {
      sp.set(key, String(val));
    }
  }
  const qs = sp.toString();
  return qs ? `${SITE_URL}/?${qs}` : `${SITE_URL}/`;
}

function serializeInternship(row) {
  const out = { ...row };
  out.ai_label = Boolean(row.ai_label);
  out.company_h1b_history =
    row.h1b_tier && H1B_META[row.h1b_tier] ? H1B_META[row.h1b_tier] : null;
  delete out.h1b_tier;
  return out;
}

async function getMetaJson(db, key) {
  try {
    const row = await db
      .prepare("SELECT value FROM app_metadata WHERE key = ? LIMIT 1")
      .bind(key)
      .first();
    if (row && row.value) return JSON.parse(row.value);
  } catch {
    return null;
  }
  return null;
}

/**
 * Two-tier shared JSON cache:
 *   Tier 1: Isolate in-memory Map (memTtlMs, default 15 min) -> 0 D1 reads, 0 subrequests
 *   Tier 2: Cloudflare Edge Cache API (edgeTtlSec, default 30 min) -> 0 D1 reads across PoP isolates
 *   Tier 3: D1 loader (typically 1 row_read from app_metadata or small materialized table)
 */
async function getCachedPublicJson(cacheKeyName, memTtlMs, edgeTtlSec, ctx, loader) {
  const memHit = memGet(cacheKeyName);
  if (memHit !== undefined) return memHit;

  const hasEdge = typeof caches !== "undefined" && caches.default;
  const edgeReq = hasEdge
    ? new Request(`${SITE_URL}/__internal/json-cache/${encodeURIComponent(cacheKeyName)}`, {
        method: "GET",
      })
    : null;

  if (hasEdge && edgeReq) {
    try {
      const hit = await caches.default.match(edgeReq);
      if (hit) {
        const parsed = await hit.json();
        memSet(cacheKeyName, parsed, memTtlMs);
        return parsed;
      }
    } catch {
      // fall through to loader
    }
  }

  const fresh = await loader();
  if (fresh !== null && fresh !== undefined) {
    memSet(cacheKeyName, fresh, memTtlMs);
    if (hasEdge && edgeReq && edgeTtlSec > 0) {
      const putPromise = caches.default
        .put(
          edgeReq,
          new Response(JSON.stringify(fresh), {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": `public, max-age=${edgeTtlSec}, s-maxage=${edgeTtlSec}`,
            },
          })
        )
        .catch(() => {});
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    }
  }
  return fresh;
}

function normalizeCompanyStatsList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const item of rawList) {
    if (!item) continue;
    const company = String(item.c ?? item.company ?? "").trim();
    if (!company) continue;
    const slug = String(item.s ?? item.slug ?? slugifyCompany(company)).trim();
    if (!slug) continue;
    out.push({
      slug,
      company,
      cnt: Number(item.n ?? item.cnt ?? item.count ?? 0),
      logo_url: item.l ?? item.logo_url ?? null,
      h1b_tier: item.h ?? item.h1b_tier ?? null,
      last_mod: String(item.m ?? item.last_mod ?? item.lm ?? "").slice(0, 10),
    });
  }
  return out;
}

/**
 * Shared cached directory of ALL active companies sorted by cnt DESC, company ASC.
 * Eliminates Top 1 (2.57M rows_read/day) & Top 2 (792K rows_read/day) full-table scans.
 */
export async function getAllCompanyStats(db, ctx) {
  const list = await getCachedPublicJson("company-stats-v1", 15 * 60 * 1000, 1800, ctx, async () => {
    // 1. O(1) read from precomputed app_metadata snapshot (1 single D1 row_read!)
    const pre = await getMetaJson(db, "precomputed_company_stats");
    const normPre = normalizeCompanyStatsList(pre);
    if (normPre.length > 0) return normPre;

    // 2. Fallback to materialized company_stats table (~537 rows)
    try {
      const matRes = await db
        .prepare(
          "SELECT slug, company, cnt, logo_url, h1b_tier, last_mod FROM company_stats ORDER BY cnt DESC, company ASC"
        )
        .all();
      const normMat = normalizeCompanyStatsList(matRes?.results);
      if (normMat.length > 0) return normMat;
    } catch {
      // company_stats table may not exist yet during rollout
    }

    // 3. Final safety fallback (only if neither snapshot nor materialized table exists)
    try {
      const rawRes = await db
        .prepare(
          `SELECT company, COUNT(*) AS cnt,
                  MAX(logo_url) AS logo_url,
                  MAX(h1b_tier) AS h1b_tier,
                  MAX(substr(COALESCE(last_verified_at, first_seen_at), 1, 10)) AS lm
           FROM internship
           WHERE ${ACTIVE_WHERE}
           GROUP BY company
           ORDER BY cnt DESC, company ASC`
        )
        .all();
      return normalizeCompanyStatsList(rawRes?.results);
    } catch {
      return [];
    }
  });

  return Array.isArray(list) ? list : [];
}

/**
 * Shared cached data payload for the homepage SSR shell (/, /?lang=zh, /?cat=..., etc.).
 * Independent of query string so crawler sweeps across filtered /?... URLs never re-scan D1.
 * Warm hit: 0 D1 rows_read. Cold PoP load (every 30m): ~12 D1 rows_read (vs 5,267 previously).
 */
export async function getHomepageSsrData(db, ctx) {
  if (!db) {
    return { totalActive: 0, companyCount: 0, sampleJobs: [], topCompanies: [] };
  }

  const payload = await getCachedPublicJson("homepage-ssr-data-v1", 15 * 60 * 1000, 1800, ctx, async () => {
    const [preStats, allCompanies, jobsRes] = await Promise.all([
      getMetaJson(db, "precomputed_stats"),
      getAllCompanyStats(db, ctx),
      db
        .prepare(
          `SELECT id, company, role, location, season_term, salary
           FROM internship
           WHERE ${ACTIVE_WHERE}
           ORDER BY first_seen_at DESC, id DESC
           LIMIT 10`
        )
        .all()
        .catch(() => ({ results: [] })),
    ]);

    const companies = Array.isArray(allCompanies) ? allCompanies : [];
    const fallbackTotal = companies.reduce((sum, c) => sum + Number(c?.cnt || 0), 0);
    const totalActive = Number(preStats?.total_internships || fallbackTotal || 0);
    const companyCount = Number(preStats?.companies_count || companies.length || 0);
    const topCompanies = companies.slice(0, 10).map((c) => ({
      company: c.company,
      cnt: Number(c.cnt || 0),
      slug: c.slug,
    }));
    const sampleJobs = Array.isArray(jobsRes?.results) ? jobsRes.results : [];

    return { totalActive, companyCount, sampleJobs, topCompanies };
  });

  return payload && typeof payload === "object"
    ? payload
    : { totalActive: 0, companyCount: 0, sampleJobs: [], topCompanies: [] };
}

/**
 * Look up a company by slug from the shared cached company directory (0 D1 reads when warm).
 */
export async function lookupCompanyStatsBySlug(db, ctx, slug) {
  const list = await getAllCompanyStats(db, ctx);
  for (const item of list) {
    if (item.slug === slug) return item;
  }
  return null;
}

/**
 * Top N peer companies excluding `excludeCompanyName`, filtered in application code so
 * every /companies/:slug page shares ONE single cache entry (no `company != ?` SQL scan).
 */
export async function getTopPeerCompanies(db, ctx, excludeCompanyName, limit = 12) {
  const list = await getAllCompanyStats(db, ctx);
  const excludeLower = String(excludeCompanyName || "").trim().toLowerCase();
  const out = [];
  for (const c of list) {
    if (c.company.toLowerCase() === excludeLower) continue;
    out.push({ company: c.company, cnt: c.cnt, slug: c.slug });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Cached map of lowercased skill -> active internship count (1 D1 row_read on cold PoP).
 */
export async function getSkillCountsMap(db, ctx) {
  return getCachedPublicJson("skill-counts-v1", 15 * 60 * 1000, 1800, ctx, async () => {
    const pre = await getMetaJson(db, "precomputed_skill_counts");
    if (pre && typeof pre === "object" && Object.keys(pre).length > 0) {
      return pre;
    }
    return null;
  });
}

/**
 * Cached summary counts & top hiring employers for all 5 SSR category tracks.
 */
export async function getCategorySummaries(db, ctx) {
  return getCachedPublicJson("category-summaries-v1", 15 * 60 * 1000, 1800, ctx, async () => {
    const pre = await getMetaJson(db, "precomputed_category_summaries");
    if (pre && typeof pre === "object" && Object.keys(pre).length > 0) {
      return pre;
    }
    return null;
  });
}

/**
 * Cached Top 7 latest active jobs for a given company (no `id != ?`), filtered in JS.
 * Lets all job pages at the same company share ONE cache entry (reduces Top 10 queries).
 */
export async function getRelatedJobsByCompany(db, ctx, companyName, excludeJobId, limit = 6) {
  const slug = slugifyCompany(companyName);
  if (!slug) return [];
  const rows = await getCachedPublicJson(
    `rel-co-v1:${slug}`,
    15 * 60 * 1000,
    1800,
    ctx,
    async () => {
      try {
        const res = await db
          .prepare(
            `SELECT id, company, role, role_zh, location, location_zh, salary
             FROM internship
             WHERE ${ACTIVE_WHERE} AND company = ? COLLATE NOCASE
             ORDER BY first_seen_at DESC, id DESC
             LIMIT 7`
          )
          .bind(companyName)
          .all();
        return res?.results || [];
      } catch {
        return [];
      }
    }
  );
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => Number(r.id) !== Number(excludeJobId))
    .slice(0, limit);
}

/**
 * Cached Top 7 latest active jobs for a given role_category (no `id != ?`), filtered in JS.
 * Only 5 keys site-wide -> cuts Top 19 (1,883 queries/day) down to ~5 queries/day!
 */
export async function getRelatedJobsByCategory(db, ctx, roleCategory, excludeJobId, limit = 6) {
  const catKey = String(roleCategory || "").trim().toLowerCase();
  if (!catKey) return [];
  const rows = await getCachedPublicJson(
    `rel-cat-v1:${catKey}`,
    15 * 60 * 1000,
    1800,
    ctx,
    async () => {
      try {
        const res = await db
          .prepare(
            `SELECT id, company, role, role_zh, location, location_zh, salary
             FROM internship
             WHERE ${ACTIVE_WHERE} AND role_category = ?
             ORDER BY first_seen_at DESC, id DESC
             LIMIT 7`
          )
          .bind(roleCategory)
          .all();
        return res?.results || [];
      } catch {
        return [];
      }
    }
  );
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => Number(r.id) !== Number(excludeJobId))
    .slice(0, limit);
}

function buildEdgeCacheKey(url, stripTrackingParams = false) {
  const sorted = new URL(url.toString());
  const entries = [...sorted.searchParams.entries()]
    .filter(([k]) => !stripTrackingParams || !TRACKING_PARAMS.has(k.toLowerCase()))
    .sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  sorted.search = "";
  for (const [k, v] of entries) sorted.searchParams.append(k, v);
  return new Request(sorted.toString(), { method: "GET" });
}

export async function withEdgeCache(request, url, ctx, ttlSeconds, producer, options = {}) {
  const isHead = request.method === "HEAD";
  const isGet = request.method === "GET";
  if (
    (!isGet && !isHead) ||
    ttlSeconds <= 0 ||
    typeof caches === "undefined" ||
    !caches.default
  ) {
    const r = await producer();
    if (isHead && r) return new Response(null, { status: r.status, headers: r.headers });
    return r;
  }

  const browserMaxAge =
    typeof options.browserMaxAge === "number"
      ? options.browserMaxAge
      : Math.min(300, ttlSeconds);
  const swrSeconds =
    typeof options.swrSeconds === "number" ? options.swrSeconds : 86400;
  const stripTrackingParams = Boolean(options.stripTrackingParams);

  const cache = caches.default;
  const cacheKey = buildEdgeCacheKey(url, stripTrackingParams);
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const h = new Headers(hit.headers);
      h.set("X-InternPing-Cache", "HIT");
      return new Response(isHead ? null : hit.body, { status: hit.status, headers: h });
    }
  } catch {
    // fall through to producer
  }

  const resp = await producer();
  if (resp && resp.status === 200) {
    const storeHeaders = new Headers(resp.headers);
    const cacheControl =
      swrSeconds > 0
        ? `public, max-age=${browserMaxAge}, s-maxage=${ttlSeconds}, stale-while-revalidate=${swrSeconds}`
        : `public, max-age=${browserMaxAge}, s-maxage=${ttlSeconds}`;
    storeHeaders.set("Cache-Control", cacheControl);
    storeHeaders.set("X-InternPing-Cache", "MISS");
    const finalResp = new Response(resp.body, {
      status: resp.status,
      headers: storeHeaders,
    });
    const toStore = finalResp.clone();
    const putPromise = cache.put(cacheKey, toStore).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
    if (isHead) {
      return new Response(null, { status: finalResp.status, headers: finalResp.headers });
    }
    return finalResp;
  }
  if (isHead && resp) {
    return new Response(null, { status: resp.status, headers: resp.headers });
  }
  return resp;
}

export function isBotRequest(request) {
  const ua = request.headers.get("User-Agent") || "";
  return BOT_UA_RE.test(ua);
}

export async function shouldRecordRssHit(request, url) {
  if (typeof caches === "undefined" || !caches.default) return true;
  try {
    const ua = String(request.headers.get("User-Agent") || "unknown").trim().slice(0, 120);
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const feedQuery = (url.search || "?all").slice(0, 200);
    const buf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${ua}|${ip}|${feedQuery}`)
    );
    const hash = [...new Uint8Array(buf)]
      .slice(0, 8)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const key = new Request(`${SITE_URL}/__internal/rss-throttle/${hash}`, { method: "GET" });
    const seen = await caches.default.match(key);
    if (seen) return false;
    await caches.default.put(
      key,
      new Response("1", { headers: { "Cache-Control": "public, max-age=7200" } })
    );
    return true;
  } catch {
    return true;
  }
}

export async function tryFastApiResponse(request, env, url, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const path = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  const db = env.DB;

  if (path === "/stats") {
    return withEdgeCache(
      request,
      url,
      ctx,
      600,
      async () => {
        const pre = await getCachedPublicJson("precomputed-stats-v1", 10 * 60 * 1000, 600, ctx, () =>
          getMetaJson(db, "precomputed_stats")
        );
        if (pre && typeof pre.total_internships === "number") {
          return jsonResponse(pre, 200, 600, 3600);
        }
        return null;
      },
      { browserMaxAge: 120, swrSeconds: 3600 }
    );
  }

  if (path === "/companies/featured") {
    const limit = Math.min(40, Math.max(4, Number(url.searchParams.get("limit") || 18)));
    return withEdgeCache(
      request,
      url,
      ctx,
      900,
      async () => {
        const pre = await getCachedPublicJson(
          "precomputed-featured-v1",
          15 * 60 * 1000,
          900,
          ctx,
          () => getMetaJson(db, "precomputed_featured_companies")
        );
        if (Array.isArray(pre) && pre.length > 0) {
          return jsonResponse(pre.slice(0, limit), 200, 900, 3600);
        }
        const allCos = await getAllCompanyStats(db, ctx);
        if (allCos.length > 0) {
          return jsonResponse(
            allCos.slice(0, limit).map((c) => ({
              company: c.company,
              count: c.cnt,
              logo_url: c.logo_url,
              h1b_tier: c.h1b_tier,
            })),
            200,
            900,
            3600
          );
        }
        return null;
      },
      { browserMaxAge: 120, swrSeconds: 3600 }
    );
  }

  if (path === "/insights") {
    return withEdgeCache(
      request,
      url,
      ctx,
      900,
      async () => {
        const pre = await getCachedPublicJson(
          "precomputed-insights-v1",
          15 * 60 * 1000,
          900,
          ctx,
          () => getMetaJson(db, "precomputed_insights")
        );
        if (pre && typeof pre.total_active === "number") {
          return jsonResponse(pre, 200, 900, 3600);
        }
        return null;
      },
      { browserMaxAge: 120, swrSeconds: 3600 }
    );
  }

  if (path === "/internships") {
    const sp = url.searchParams;
    const status = sp.get("status") || "active";
    const jobType = sp.get("job_type") || "";
    const sortBy = sp.get("sort_by") || "latest";
    const roleCategory = (sp.get("role_category") || "").trim();
    const company = (sp.get("company") || "").trim();
    const skill = (sp.get("skill") || "").trim();

    let allAllowed = true;
    for (const [k, v] of sp.entries()) {
      if (v && !FAST_PATH_ALLOWED_PARAMS.has(k)) {
        allAllowed = false;
        break;
      }
    }

    const activeFilterCount = [roleCategory, company, skill].filter(Boolean).length;
    const isSingleCanonicalSkill = Boolean(skill) && !skill.includes(",");

    // Indexed fast path: active default student internships, sort_by=latest,
    // and at most one indexed filter (none, role_category, company, or single canonical skill).
    const canUseFastPath =
      allAllowed &&
      status === "active" &&
      !jobType &&
      sortBy === "latest" &&
      activeFilterCount <= 1 &&
      (!skill || isSingleCanonicalSkill);

    if (!canUseFastPath) return null;

    // Indexed skill fast path (eliminates full-table LIKE scans on required_skills/preferred_skills)
    if (skill) {
      const skillLower = skill.toLowerCase();
      const skillCounts = await getSkillCountsMap(db, ctx);
      if (!skillCounts || typeof skillCounts[skillLower] !== "number") {
        return null; // fall back to core.js LIKE for non-canonical substrings
      }
      return withEdgeCache(
        request,
        url,
        ctx,
        1800,
        async () => {
          const offset = Math.max(0, Number(sp.get("offset") || 0));
          const limit = Math.min(100, Math.max(1, Number(sp.get("limit") || 24)));
          const total = skillCounts[skillLower];
          try {
            const listRes = await db
              .prepare(
                `SELECT i.*
                 FROM internship_skills s
                 JOIN internship i ON i.id = s.internship_id
                 WHERE s.skill_lower = ?
                   AND ${ACTIVE_WHERE.replace(/\b(status|job_type)\b/g, "i.$1")}
                 ORDER BY s.first_seen_at DESC, s.internship_id DESC
                 LIMIT ? OFFSET ?`
              )
              .bind(skillLower, limit, offset)
              .all();
            const rows = listRes?.results || [];
            // Guard: if table hasn't been populated yet, fall back cleanly to LIKE
            if (rows.length === 0 && total > 0 && offset === 0) {
              return null;
            }
            return jsonResponse(
              {
                items: rows.map(serializeInternship),
                total,
              },
              200,
              1800,
              86400
            );
          } catch {
            return null;
          }
        },
        { browserMaxAge: 180, swrSeconds: 86400 }
      );
    }

    return withEdgeCache(
      request,
      url,
      ctx,
      600,
      async () => {
        const offset = Math.max(0, Number(sp.get("offset") || 0));
        const limit = Math.min(100, Math.max(1, Number(sp.get("limit") || 24)));
        const baseWhere = ACTIVE_WHERE;

        let total = null;
        let rows = [];

        if (!roleCategory && !company) {
          const [preStats, listRes] = await Promise.all([
            getCachedPublicJson("precomputed-stats-v1", 10 * 60 * 1000, 600, ctx, () =>
              getMetaJson(db, "precomputed_stats")
            ),
            db
              .prepare(
                `SELECT * FROM internship WHERE ${baseWhere} ORDER BY first_seen_at DESC, id DESC LIMIT ? OFFSET ?`
              )
              .bind(limit, offset)
              .all(),
          ]);
          rows = listRes?.results || [];
          if (preStats && typeof preStats.total_internships === "number") {
            total = preStats.total_internships;
          } else {
            const cnt = await db
              .prepare(`SELECT COUNT(*) AS cnt FROM internship WHERE ${baseWhere}`)
              .first();
            total = Number(cnt?.cnt || 0);
          }
        } else if (roleCategory) {
          const [preInsights, listRes] = await Promise.all([
            getCachedPublicJson("precomputed-insights-v1", 15 * 60 * 1000, 900, ctx, () =>
              getMetaJson(db, "precomputed_insights")
            ),
            db
              .prepare(
                `SELECT * FROM internship WHERE ${baseWhere} AND role_category = ? ORDER BY first_seen_at DESC, id DESC LIMIT ? OFFSET ?`
              )
              .bind(roleCategory, limit, offset)
              .all(),
          ]);
          rows = listRes?.results || [];
          const cachedCatCount = preInsights?.role_categories?.[roleCategory];
          if (typeof cachedCatCount === "number") {
            total = cachedCatCount;
          } else {
            const cnt = await db
              .prepare(
                `SELECT COUNT(*) AS cnt FROM internship WHERE ${baseWhere} AND role_category = ?`
              )
              .bind(roleCategory)
              .first();
            total = Number(cnt?.cnt || 0);
          }
        } else if (company) {
          const slug = slugifyCompany(company);
          const cachedCo = slug ? await lookupCompanyStatsBySlug(db, ctx, slug) : null;
          const listRes = await db
            .prepare(
              `SELECT * FROM internship WHERE ${baseWhere} AND company = ? COLLATE NOCASE ORDER BY first_seen_at DESC, id DESC LIMIT ? OFFSET ?`
            )
            .bind(company, limit, offset)
            .all();
          rows = listRes?.results || [];
          if (cachedCo && typeof cachedCo.cnt === "number") {
            total = cachedCo.cnt;
          } else {
            const cntRow = await db
              .prepare(
                `SELECT COUNT(*) AS cnt FROM internship WHERE ${baseWhere} AND company = ? COLLATE NOCASE`
              )
              .bind(company)
              .first();
            total = Number(cntRow?.cnt || 0);
          }
        }

        return jsonResponse(
          {
            items: rows.map(serializeInternship),
            total,
          },
          200,
          600,
          3600
        );
      },
      { browserMaxAge: 120, swrSeconds: 3600 }
    );
  }

  return null;
}

function renderSitemapUrlEntry({ loc, enLoc, zhLoc, lastMod, changefreq, priority }) {
  return `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${xmlEscape(lastMod)}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n    <xhtml:link rel="alternate" hreflang="en" href="${xmlEscape(enLoc)}" />\n    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${xmlEscape(zhLoc)}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(enLoc)}" />\n  </url>`;
}

export async function handleOptimizedSitemap(request, env, url, ctx) {
  const compute = async () => {
    const db = env.DB;
    const [preDigest, compRows, jobsRes] = await Promise.all([
      getCachedPublicJson("precomputed-digest-meta-v1", 15 * 60 * 1000, 1800, ctx, () =>
        getMetaJson(db, "precomputed_digest_meta")
      ),
      getAllCompanyStats(db, ctx),
      db
        .prepare(
          `SELECT id, substr(COALESCE(last_verified_at, first_seen_at), 1, 10) AS lm
           FROM internship
           WHERE ${ACTIVE_WHERE}
           ORDER BY first_seen_at DESC, id DESC
           LIMIT 5000`
        )
        .all()
        .catch(() => ({ results: [] })),
    ]);

    const jobRows = jobsRes?.results || [];
    if (jobRows.length === 0 && compRows.length === 0) {
      return null;
    }

    const lastMod = String(
      preDigest?.latest_date || jobRows[0]?.lm || new Date().toISOString().slice(0, 10)
    ).slice(0, 10);

    const blocks = [];

    // 1. Clean Canonical Homepage (focus crawl budget on SSR hubs/categories/companies/jobs instead of thin filter query params)
    const staticSpecs = [
      { params: {}, priority: "1.0", changefreq: "daily" },
    ];
    for (const entry of staticSpecs) {
      const loc = buildCanonicalUrl(entry.params);
      const enLoc = buildCanonicalUrl({ ...entry.params, lang: null });
      const zhLoc = buildCanonicalUrl({ ...entry.params, lang: "zh" });
      blocks.push(
        renderSitemapUrlEntry({
          loc,
          enLoc,
          zhLoc,
          lastMod,
          changefreq: entry.changefreq,
          priority: entry.priority,
        })
      );
    }

    // 2. SSR Hubs & Weekly Digest
    for (const hub of [
      { path: "/categories", priority: "0.90", changefreq: "daily" },
      { path: "/companies", priority: "0.90", changefreq: "daily" },
      { path: "/digest/latest", priority: "0.90", changefreq: "weekly" },
    ]) {
      const enLoc = `${SITE_URL}${hub.path}`;
      const zhLoc = `${SITE_URL}${hub.path}?lang=zh`;
      blocks.push(
        renderSitemapUrlEntry({
          loc: enLoc,
          enLoc,
          zhLoc,
          lastMod,
          changefreq: hub.changefreq,
          priority: hub.priority,
        })
      );
      if (hub.path === "/digest/latest") {
        blocks.push(
          renderSitemapUrlEntry({
            loc: zhLoc,
            enLoc,
            zhLoc,
            lastMod,
            changefreq: hub.changefreq,
            priority: "0.85",
          })
        );
      }
    }

    // 3. Standalone SSR Category Landing Pages (SWE / AI / Quant / Data / Research)
    for (const slug of CATEGORY_ORDER) {
      const cfg = CATEGORY_CONFIGS[slug];
      const enLoc = `${SITE_URL}/categories/${slug}`;
      const zhLoc = `${SITE_URL}/categories/${slug}?lang=zh`;
      blocks.push(
        renderSitemapUrlEntry({
          loc: enLoc,
          enLoc,
          zhLoc,
          lastMod,
          changefreq: "daily",
          priority: cfg.priority || "0.90",
        })
      );
      blocks.push(
        renderSitemapUrlEntry({
          loc: zhLoc,
          enLoc,
          zhLoc,
          lastMod,
          changefreq: "daily",
          priority: "0.85",
        })
      );
    }

    // 4. Standalone SSR Core & Top Active Company Landing Pages (/companies/:slug)
    const seenCompanySlugs = new Set();
    for (const c of compRows) {
      if (!c.company) continue;
      const slug = c.slug || slugifyCompany(c.company);
      if (!slug || seenCompanySlugs.has(slug)) continue;
      const isFlagship = Boolean(FLAGSHIP_COMPANIES[slug]);
      const cnt = Number(c.cnt || 0);
      if (!isFlagship && cnt < 2) continue;
      if (seenCompanySlugs.size >= 150) break;
      seenCompanySlugs.add(slug);

      const enLoc = `${SITE_URL}/companies/${slug}`;
      const zhLoc = `${SITE_URL}/companies/${slug}?lang=zh`;
      blocks.push(
        renderSitemapUrlEntry({
          loc: enLoc,
          enLoc,
          zhLoc,
          lastMod: String(c.last_mod || lastMod).slice(0, 10),
          changefreq: "daily",
          priority: isFlagship || cnt >= 10 ? "0.85" : "0.80",
        })
      );
    }

    // 5. All Active Individual Job Detail SSR Pages (/jobs/:id with JobPosting JSON-LD)
    for (const j of jobRows) {
      const lm = String(j.lm || lastMod).slice(0, 10);
      const enLoc = `${SITE_URL}/jobs/${j.id}`;
      const zhLoc = `${SITE_URL}/jobs/${j.id}?lang=zh`;
      blocks.push(
        renderSitemapUrlEntry({
          loc: enLoc,
          enLoc,
          zhLoc,
          lastMod: lm,
          changefreq: "weekly",
          priority: "0.72",
        })
      );
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${blocks.join("\n")}\n</urlset>\n`;
    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=900, s-maxage=14400, stale-while-revalidate=86400",
        "X-InternPing-Sitemap-Urls": String(blocks.length),
      },
    });
  };

  return withEdgeCache(request, url, ctx, 14400, compute, {
    browserMaxAge: 900,
    swrSeconds: 86400,
  });
}

export async function invalidatePrecomputedMetadata(db, closedInternshipId = null) {
  memCache.clear();
  try {
    const tasks = [
      db
        .prepare(
          "DELETE FROM app_metadata WHERE key IN ('precomputed_stats','precomputed_featured_companies','precomputed_insights','precomputed_digest_meta','precomputed_company_stats','precomputed_skill_counts','precomputed_category_summaries')"
        )
        .run(),
    ];
    if (closedInternshipId !== null && Number.isFinite(Number(closedInternshipId))) {
      tasks.push(
        db
          .prepare("DELETE FROM internship_skills WHERE internship_id = ?")
          .bind(Number(closedInternshipId))
          .run()
          .catch(() => {})
      );
    }
    await Promise.all(tasks);
  } catch {
    // non-fatal
  }
}
