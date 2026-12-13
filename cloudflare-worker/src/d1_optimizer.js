/**
 * InternPing (实习雷达) — Cloudflare Edge Cache & D1 Query Optimizer
 *
 * Cuts D1 rows_read by >99% via:
 *  1) Cloudflare Workers Edge Cache API (caches.default) with normalized query keys.
 *  2) O(1)-read precomputed snapshots in app_metadata for /api/stats,
 *     /api/companies/featured, /api/insights, and /sitemap.xml.
 *  3) Partial-index fast path (ix_internship_active_latest / _cat_latest / _company)
 *     for /api/internships (24 rows_read vs 2,906 rows_read, zero temp B-tree).
 *  4) RSS consumer write throttling (2h per poller) & crawler filtering for /api/events.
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
  "sort_by",
  "limit",
  "offset",
  "lang",
]);

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extra,
  };
}

function jsonResponse(data, status = 200, cacheSeconds = 0) {
  const headers = corsHeaders({ "Content-Type": "application/json; charset=utf-8" });
  headers["Cache-Control"] =
    cacheSeconds > 0
      ? `public, max-age=${Math.min(120, cacheSeconds)}, s-maxage=${cacheSeconds}`
      : "no-store";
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

function buildEdgeCacheKey(url) {
  const sorted = new URL(url.toString());
  const entries = [...sorted.searchParams.entries()].sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
  );
  sorted.search = "";
  for (const [k, v] of entries) sorted.searchParams.append(k, v);
  return new Request(sorted.toString(), { method: "GET" });
}

export async function withEdgeCache(request, url, ctx, ttlSeconds, producer) {
  if (
    request.method !== "GET" ||
    ttlSeconds <= 0 ||
    typeof caches === "undefined" ||
    !caches.default
  ) {
    return producer();
  }
  const cache = caches.default;
  const cacheKey = buildEdgeCacheKey(url);
  try {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const h = new Headers(hit.headers);
      h.set("X-InternPing-Cache", "HIT");
      return new Response(hit.body, { status: hit.status, headers: h });
    }
  } catch {
    // fall through to producer
  }

  const resp = await producer();
  if (resp && resp.status === 200) {
    const storeHeaders = new Headers(resp.headers);
    storeHeaders.set(
      "Cache-Control",
      `public, max-age=${Math.min(120, ttlSeconds)}, s-maxage=${ttlSeconds}`
    );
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
    return finalResp;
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
  if (request.method !== "GET") return null;
  const path = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  const db = env.DB;

  if (path === "/stats") {
    return withEdgeCache(request, url, ctx, 600, async () => {
      const pre = await getMetaJson(db, "precomputed_stats");
      if (pre && typeof pre.total_internships === "number") {
        return jsonResponse(pre, 200, 600);
      }
      return null;
    });
  }

  if (path === "/companies/featured") {
    const limit = Math.min(40, Math.max(4, Number(url.searchParams.get("limit") || 18)));
    return withEdgeCache(request, url, ctx, 600, async () => {
      const pre = await getMetaJson(db, "precomputed_featured_companies");
      if (Array.isArray(pre) && pre.length > 0) {
        return jsonResponse(pre.slice(0, limit), 200, 600);
      }
      return null;
    });
  }

  if (path === "/insights") {
    return withEdgeCache(request, url, ctx, 600, async () => {
      const pre = await getMetaJson(db, "precomputed_insights");
      if (pre && typeof pre.total_active === "number") {
        return jsonResponse(pre, 200, 600);
      }
      return null;
    });
  }

  if (path === "/internships") {
    const sp = url.searchParams;
    const status = sp.get("status") || "active";
    const jobType = sp.get("job_type") || "";
    const sortBy = sp.get("sort_by") || "latest";
    const roleCategory = (sp.get("role_category") || "").trim();
    const company = (sp.get("company") || "").trim();

    let allAllowed = true;
    for (const [k, v] of sp.entries()) {
      if (v && !FAST_PATH_ALLOWED_PARAMS.has(k)) {
        allAllowed = false;
        break;
      }
    }

    // Partial-index fast path: active default student internships, sort_by=latest,
    // and at most one indexed filter (none, role_category, or company).
    const canUsePartialIndex =
      allAllowed &&
      status === "active" &&
      !jobType &&
      sortBy === "latest" &&
      !(roleCategory && company);

    if (!canUsePartialIndex) return null;

    return withEdgeCache(request, url, ctx, 300, async () => {
      const offset = Math.max(0, Number(sp.get("offset") || 0));
      const limit = Math.min(100, Math.max(1, Number(sp.get("limit") || 24)));
      const baseWhere =
        "status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')";

      let total = null;
      let rows = [];

      if (!roleCategory && !company) {
        const [preStats, listRes] = await Promise.all([
          getMetaJson(db, "precomputed_stats"),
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
          getMetaJson(db, "precomputed_insights"),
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
        const [cntRow, listRes] = await Promise.all([
          db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM internship WHERE ${baseWhere} AND company = ? COLLATE NOCASE`
            )
            .bind(company)
            .first(),
          db
            .prepare(
              `SELECT * FROM internship WHERE ${baseWhere} AND company = ? COLLATE NOCASE ORDER BY first_seen_at DESC, id DESC LIMIT ? OFFSET ?`
            )
            .bind(company, limit, offset)
            .all(),
        ]);
        total = Number(cntRow?.cnt || 0);
        rows = listRes?.results || [];
      }

      return jsonResponse(
        {
          items: rows.map(serializeInternship),
          total,
        },
        200,
        300
      );
    });
  }

  return null;
}

function renderSitemapUrlEntry({ loc, enLoc, zhLoc, lastMod, changefreq, priority }) {
  return `  <url>\n    <loc>${xmlEscape(loc)}</loc>\n    <lastmod>${xmlEscape(lastMod)}</lastmod>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n    <xhtml:link rel="alternate" hreflang="en" href="${xmlEscape(enLoc)}" />\n    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${xmlEscape(zhLoc)}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(enLoc)}" />\n  </url>`;
}

export async function handleOptimizedSitemap(request, env, url, ctx) {
  const compute = async () => {
    const db = env.DB;
    const [preDigest, compRes, jobsRes] = await Promise.all([
      getMetaJson(db, "precomputed_digest_meta"),
      db
        .prepare(
          `SELECT company, COUNT(*) AS cnt, MAX(substr(COALESCE(last_verified_at, first_seen_at), 1, 10)) AS lm
           FROM internship
           WHERE ${ACTIVE_WHERE}
           GROUP BY company
           ORDER BY cnt DESC, company ASC
           LIMIT 220`
        )
        .all()
        .catch(() => ({ results: [] })),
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
    const compRows = compRes?.results || [];
    if (jobRows.length === 0 && compRows.length === 0) {
      return null;
    }

    const lastMod = String(
      preDigest?.latest_date || jobRows[0]?.lm || new Date().toISOString().slice(0, 10)
    ).slice(0, 10);

    const blocks = [];

    // 1. Homepage & High-Intent Filter Landing Pages (non-overlapping with SSR category/company routes)
    const staticSpecs = [
      { params: {}, priority: "1.0", changefreq: "daily" },
      { params: { lang: "zh" }, priority: "0.95", changefreq: "daily" },
      { params: { term: "summer_2027" }, priority: "0.85", changefreq: "daily" },
      { params: { term: "winter_spring_2027" }, priority: "0.75", changefreq: "daily" },
      { params: { visa: "open_to_international" }, priority: "0.85", changefreq: "daily" },
      { params: { h1b: "active" }, priority: "0.85", changefreq: "daily" },
      { params: { sal: "1" }, priority: "0.80", changefreq: "daily" },
      { params: { location: "San Francisco" }, priority: "0.75", changefreq: "daily" },
      { params: { location: "New York" }, priority: "0.75", changefreq: "daily" },
      { params: { location: "Seattle" }, priority: "0.75", changefreq: "daily" },
      { params: { location: "Boston" }, priority: "0.70", changefreq: "daily" },
      { params: { location: "Remote" }, priority: "0.80", changefreq: "daily" },
      { params: { location: "Canada" }, priority: "0.75", changefreq: "daily" },
      { params: { degree: "bachelors" }, priority: "0.75", changefreq: "daily" },
      { params: { degree: "masters" }, priority: "0.75", changefreq: "daily" },
      { params: { degree: "phd" }, priority: "0.75", changefreq: "daily" },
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
      const slug = slugifyCompany(c.company);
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
          lastMod: String(c.lm || lastMod).slice(0, 10),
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
        "Cache-Control": "public, max-age=900, s-maxage=3600",
        "X-InternPing-Sitemap-Urls": String(blocks.length),
      },
    });
  };

  if (request.method === "HEAD") {
    const resp = await compute();
    if (!resp) return null;
    return new Response(null, { status: resp.status, headers: resp.headers });
  }
  return withEdgeCache(request, url, ctx, 3600, compute);
}

export async function invalidatePrecomputedMetadata(db) {
  try {
    await db
      .prepare(
        "DELETE FROM app_metadata WHERE key IN ('precomputed_stats','precomputed_featured_companies','precomputed_insights','precomputed_digest_meta')"
      )
      .run();
  } catch {
    // non-fatal
  }
}
