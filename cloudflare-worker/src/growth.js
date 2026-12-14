import { withEdgeCache } from "./d1_optimizer.js";

const SITE_URL = "https://internping.com";
const BOT_UA_RE = /(bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptime|curl|wget|python-requests|go-http-client|scrapy)/i;

const ALLOWED_EVENTS = new Set([
  "page_landing",
  "apply_click",
  "rss_copy",
  "rss_open",
  "subscribe_submit",
  "digest_open",
  "digest_share",
  "share_snippet",
  "save_role",
  "mark_applied",
  "lang_switch",
]);

const DEG_EN = {
  underclassmen: "Underclassmen (Fr/So)",
  bachelors: "BS / Undergrad",
  masters: "MS / Master's",
  phd: "PhD",
  bs_ms: "BS / MS",
  ms_phd: "MS / PhD",
  bs_ms_phd: "BS / MS / PhD",
};

const DEG_ZH = {
  underclassmen: "大一/大二",
  bachelors: "本科",
  masters: "硕士",
  phd: "博士",
  bs_ms: "本科 / 硕士",
  ms_phd: "硕士 / 博士",
  bs_ms_phd: "本 / 硕 / 博",
};

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extra,
  };
}

function jsonResp(data, status = 200, cacheSec = 0) {
  const h = corsHeaders({ "Content-Type": "application/json; charset=utf-8" });
  if (cacheSec > 0) h["Cache-Control"] = `public, max-age=${cacheSec}, s-maxage=${cacheSec}`;
  return new Response(JSON.stringify(data), { status, headers: h });
}

function cleanText(val, maxLen = 80) {
  return String(val || "").replace(/[\r\n\t<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getIsoWeekLabel(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export async function recordRssConsumer(db, request, url) {
  try {
    const ua = String(request.headers.get("User-Agent") || "unknown").trim().slice(0, 120);
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const feedQuery = (url.search || "?all").slice(0, 200);
    const country = String(request.cf?.country || "").slice(0, 8) || null;
    const consumerHash = (await sha256Hex(`${ua}|${ip}|${feedQuery}`)).slice(0, 16);

    // Throttle repeated D1 writes for the same RSS poller to at most once every 2 hours
    if (typeof caches !== "undefined" && caches.default) {
      const throttleKey = new Request(`${SITE_URL}/__internal/rss-throttle/${consumerHash}`, { method: "GET" });
      const seen = await caches.default.match(throttleKey);
      if (seen) return;
      await caches.default.put(
        throttleKey,
        new Response("1", { headers: { "Cache-Control": "public, max-age=7200" } })
      );
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO rss_feed_consumer (consumer_hash, feed_query, user_agent, country, first_seen_at, last_seen_at, hit_count)
         VALUES (?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(consumer_hash) DO UPDATE SET
           last_seen_at = excluded.last_seen_at,
           hit_count = rss_feed_consumer.hit_count + 1,
           country = COALESCE(excluded.country, rss_feed_consumer.country)`
      )
      .bind(consumerHash, feedQuery, ua, country, nowIso, nowIso)
      .run();
  } catch {
    // non-fatal observability write
  }
}

export async function handleEvents(request, env) {
  const ua = (request.headers.get("User-Agent") || "").slice(0, 120);
  if (BOT_UA_RE.test(ua)) {
    return jsonResp({ status: "ignored_bot" }, 202);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    return jsonResp({ detail: "Invalid JSON payload" }, 400);
  }

  const eventName = cleanText(body.event_name, 40).toLowerCase();
  if (!ALLOWED_EVENTS.has(eventName)) {
    return jsonResp({ detail: "Unsupported event_name" }, 400);
  }

  const internshipId =
    body.internship_id !== null && body.internship_id !== undefined && Number.isFinite(Number(body.internship_id))
      ? Math.trunc(Number(body.internship_id))
      : null;
  const company = cleanText(body.company, 80) || null;
  const label = cleanText(body.label, 120) || null;
  const pagePath = cleanText(body.page_path, 120) || "/";
  const lang = cleanText(body.lang, 10) || null;
  const utmSource = cleanText(body.utm_source, 64) || null;
  const utmMedium = cleanText(body.utm_medium, 64) || null;
  const utmCampaign = cleanText(body.utm_campaign, 80) || null;
  const utmContent = cleanText(body.utm_content, 80) || null;
  const referrerHost = cleanText(body.referrer_host, 80) || null;
  const country = cleanText(request.cf?.country, 8) || null;

  const nowIso = new Date().toISOString();
  const dayBucket = nowIso.slice(0, 10);
  const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
  const sessionHash = (await sha256Hex(`${clientIp}|${ua}|${dayBucket}`)).slice(0, 12);

  try {
    await env.DB.prepare(
      `INSERT INTO analytics_event (
         event_name, internship_id, company, label, page_path, lang,
         utm_source, utm_medium, utm_campaign, utm_content, referrer_host,
         country, session_hash, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        eventName,
        internshipId,
        company,
        label,
        pagePath,
        lang,
        utmSource,
        utmMedium,
        utmCampaign,
        utmContent,
        referrerHost,
        country,
        sessionHash,
        nowIso
      )
      .run();
  } catch {
    return jsonResp({ status: "ignored" }, 202);
  }

  return jsonResp({ status: "ok" }, 202);
}

export async function handleAnalyticsSummary(request, env, url, ctx) {
  return withEdgeCache(request, url, ctx, 60, async () => {
    const db = env.DB;
    const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get("days") || "7", 10) || 7));
    const cutoffIso = new Date(Date.now() - days * 86400000).toISOString();

    const [
      eventsByNameRes,
      utmRes,
      refRes,
      countryRes,
      companiesRes,
      rssRecipeRes,
      rssConsumersAgg,
      rssTopFeedsRes,
      subCountRow,
    ] = await Promise.all([
      db
        .prepare(
          `SELECT event_name, COUNT(*) AS total_events, COUNT(DISTINCT session_hash) AS unique_sessions
           FROM analytics_event WHERE created_at >= ? GROUP BY event_name ORDER BY total_events DESC`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT
             COALESCE(NULLIF(utm_source, ''), 'direct_or_organic') AS utm_source,
             COALESCE(NULLIF(utm_campaign, ''), '-') AS utm_campaign,
             COUNT(DISTINCT session_hash) AS unique_sessions,
             SUM(CASE WHEN event_name = 'apply_click' THEN 1 ELSE 0 END) AS apply_clicks,
             SUM(CASE WHEN event_name = 'rss_copy' THEN 1 ELSE 0 END) AS rss_copies,
             SUM(CASE WHEN event_name = 'subscribe_submit' THEN 1 ELSE 0 END) AS subscribes
           FROM analytics_event WHERE created_at >= ?
           GROUP BY COALESCE(NULLIF(utm_source, ''), 'direct_or_organic'), COALESCE(NULLIF(utm_campaign, ''), '-')
           ORDER BY unique_sessions DESC, apply_clicks DESC LIMIT 25`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT referrer_host, COUNT(DISTINCT session_hash) AS unique_sessions, COUNT(*) AS total_events
           FROM analytics_event WHERE created_at >= ? AND referrer_host IS NOT NULL AND referrer_host != ''
           GROUP BY referrer_host ORDER BY unique_sessions DESC LIMIT 15`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT COALESCE(NULLIF(country, ''), 'XX') AS country, COUNT(DISTINCT session_hash) AS unique_sessions, COUNT(*) AS total_events
           FROM analytics_event WHERE created_at >= ?
           GROUP BY COALESCE(NULLIF(country, ''), 'XX') ORDER BY unique_sessions DESC LIMIT 15`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT company, COUNT(*) AS apply_clicks, COUNT(DISTINCT session_hash) AS unique_sessions
           FROM analytics_event WHERE created_at >= ? AND event_name = 'apply_click' AND company IS NOT NULL AND company != ''
           GROUP BY company ORDER BY apply_clicks DESC LIMIT 12`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT COALESCE(NULLIF(label, ''), 'unknown') AS recipe, COUNT(*) AS copies
           FROM analytics_event WHERE created_at >= ? AND event_name = 'rss_copy'
           GROUP BY COALESCE(NULLIF(label, ''), 'unknown') ORDER BY copies DESC LIMIT 15`
        )
        .bind(cutoffIso)
        .all(),
      db
        .prepare(
          `SELECT COUNT(*) AS active_consumers, COALESCE(SUM(hit_count), 0) AS cumulative_hits
           FROM rss_feed_consumer WHERE last_seen_at >= ?`
        )
        .bind(cutoffIso)
        .first(),
      db
        .prepare(
          `SELECT feed_query, COUNT(*) AS consumers, SUM(hit_count) AS total_hits
           FROM rss_feed_consumer WHERE last_seen_at >= ?
           GROUP BY feed_query ORDER BY consumers DESC, total_hits DESC LIMIT 10`
        )
        .bind(cutoffIso)
        .all(),
      db.prepare("SELECT COUNT(*) AS cnt FROM subscription WHERE is_active = 1").first(),
    ]);

    return jsonResp(
      {
        window_days: days,
        generated_at: new Date().toISOString(),
        total_email_subscribers: Number(subCountRow?.cnt || 0),
        events_by_name: eventsByNameRes?.results || [],
        by_utm_source: utmRes?.results || [],
        by_referrer: refRes?.results || [],
        by_country: countryRes?.results || [],
        top_applied_companies: companiesRes?.results || [],
        rss_recipes_copied: rssRecipeRes?.results || [],
        active_rss_consumers: {
          count_window: Number(rssConsumersAgg?.active_consumers || 0),
          cumulative_hits: Number(rssConsumersAgg?.cumulative_hits || 0),
          top_feeds: rssTopFeedsRes?.results || [],
        },
      },
      200,
      60
    );
  });
}

export async function injectDigestIntoSitemap(baseResp) {
  if (!baseResp || !baseResp.ok) return baseResp;
  const xml = await baseResp.text();
  if (xml.includes("/digest/latest")) {
    return new Response(xml, { status: baseResp.status, headers: baseResp.headers });
  }
  const m = xml.match(/<lastmod>([^<]+)<\/lastmod>/);
  const lastMod = m ? m[1] : new Date().toISOString().slice(0, 10);
  const block = [
    `  <url>`,
    `    <loc>${SITE_URL}/digest/latest</loc>`,
    `    <lastmod>${lastMod}</lastmod>`,
    `    <changefreq>weekly</changefreq>`,
    `    <priority>0.90</priority>`,
    `    <xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/digest/latest" />`,
    `    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${SITE_URL}/digest/latest?lang=zh" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/digest/latest" />`,
    `  </url>`,
    `  <url>`,
    `    <loc>${SITE_URL}/digest/latest?lang=zh</loc>`,
    `    <lastmod>${lastMod}</lastmod>`,
    `    <changefreq>weekly</changefreq>`,
    `    <priority>0.85</priority>`,
    `    <xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/digest/latest" />`,
    `    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${SITE_URL}/digest/latest?lang=zh" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/digest/latest" />`,
    `  </url>`,
  ].join("\n");
  const updated = xml.replace("</urlset>", `${block}\n</urlset>`);
  return new Response(updated, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800, s-maxage=3600",
    },
  });
}

export async function handlePublicDigest(request, env, url, ctx) {
  const db = env.DB;
  const langParam = (url.searchParams.get("lang") || "").toLowerCase();
  const isZh = langParam === "zh" || langParam === "zh-cn";

  if (url.pathname === "/digest" || url.pathname === "/digest/") {
    const target = new URL("/digest/latest", url.origin);
    if (isZh) target.searchParams.set("lang", "zh");
    return Response.redirect(target.toString(), 301);
  }

  return withEdgeCache(
    request,
    url,
    ctx,
    3600,
    async () => {
    const now = new Date();
    const weekLabel = getIsoWeekLabel(now);
    const cutoff7d = new Date(Date.now() - 7 * 86400000).toISOString();
    const displayDate = now.toLocaleDateString(isZh ? "zh-CN" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

    const [topJobsRes, preDigestRow] = await Promise.all([
      db
        .prepare(
          `SELECT * FROM internship
           WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
           ORDER BY first_seen_at DESC, id DESC LIMIT 20`
        )
        .all(),
      db.prepare("SELECT value FROM app_metadata WHERE key = 'precomputed_digest_meta' LIMIT 1").first(),
    ]);

    const items = topJobsRes?.results || [];
    let preDigest = null;
    if (preDigestRow?.value) {
      try {
        preDigest = JSON.parse(preDigestRow.value);
      } catch {
        preDigest = null;
      }
    }

    let totalActive = Number(preDigest?.total_active || 0);
    let totalCompanies = Number(preDigest?.total_companies || 0);
    let new7d = Number(preDigest?.new_7d || 0);
    let activeH1b = Number(preDigest?.active_h1b || 0);
    let medianHourly = Number(preDigest?.median_hourly || 0);

    if (!preDigest || !totalActive) {
      const [statsRow, salariesRes] = await Promise.all([
        db
          .prepare(
            `SELECT
               COUNT(*) AS total_active,
               COUNT(DISTINCT company) AS total_companies,
               SUM(CASE WHEN first_seen_at >= ? THEN 1 ELSE 0 END) AS new_7d,
               SUM(CASE WHEN h1b_tier IN ('high_volume', 'active') THEN 1 ELSE 0 END) AS active_h1b
             FROM internship
             WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')`
          )
          .bind(cutoff7d)
          .first(),
        db
          .prepare(
            `SELECT salary_min, salary_max, salary_period FROM internship
             WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship') AND salary_min IS NOT NULL`
          )
          .all(),
      ]);
      totalActive = Number(statsRow?.total_active || items.length);
      totalCompanies = Number(statsRow?.total_companies || 0);
      new7d = Number(statsRow?.new_7d || 0);
      activeH1b = Number(statsRow?.active_h1b || 0);

      const hourlyRates = [];
      for (const row of salariesRes?.results || []) {
        const lo = Number(row.salary_min);
        const hi = Number(row.salary_max || row.salary_min);
        if (!Number.isFinite(lo) || lo <= 0) continue;
        const mid = (lo + (Number.isFinite(hi) && hi > 0 ? hi : lo)) / 2;
        let hr = null;
        if (row.salary_period === "hour") hr = mid;
        else if (row.salary_period === "month") hr = mid / 160;
        else if (row.salary_period === "year") hr = mid / 2080;
        if (hr && hr >= 10 && hr <= 250) hourlyRates.push(hr);
      }
      hourlyRates.sort((a, b) => a - b);
      medianHourly = hourlyRates.length > 0 ? Math.round(hourlyRates[Math.floor(hourlyRates.length / 2)]) : 47;
    }

  const enCanonical = `${SITE_URL}/digest/latest`;
  const zhCanonical = `${SITE_URL}/digest/latest?lang=zh`;
  const canonicalUrl = isZh ? zhCanonical : enCanonical;

  const pageTitle = isZh
    ? `本周精选 Top 20 北美科技与 AI 实习周报 (${weekLabel}) — InternPing 实习雷达`
    : `Weekly Top 20 Verified Tech, AI & Quant Internships (${weekLabel}) — InternPing`;
  const pageDesc = isZh
    ? `InternPing ${weekLabel} 期公开周报：精选最新 20 个官方 ATS 直连北美实习岗位，当前全库 ${totalActive.toLocaleString()} 岗、中位时薪 $${medianHourly}/小时、近 7 天上新 ${new7d} 岗，附 JD 签证证据与 USCIS H-1B 参考。`
    : `InternPing ${weekLabel} public digest: 20 freshest verified North America Tech, AI & Quant internships from ${totalCompanies}+ employers (${totalActive.toLocaleString()} live openings, $${medianHourly}/hr median disclosed pay). Zero ads, zero login walls.`;

  const itemListSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: pageTitle,
        description: pageDesc,
        dateModified: now.toISOString(),
        inLanguage: isZh ? "zh-Hans" : "en",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: isZh ? "InternPing 实习雷达" : "InternPing", item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: isZh ? `每周精选实习周报 (${weekLabel})` : `Weekly Digest (${weekLabel})`, item: canonicalUrl },
        ],
      },
      {
        "@type": "ItemList",
        name: pageTitle,
        numberOfItems: items.length,
        itemListElement: items.map((item, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          name: `${item.company} — ${isZh ? item.role_zh || item.role : item.role}`,
          url: item.url,
        })),
      },
    ],
  };

  const degMap = isZh ? DEG_ZH : DEG_EN;
  const rowsHtml = items
    .map((item, idx) => {
      const rank = String(idx + 1).padStart(2, "0");
      const roleMain = isZh ? item.role_zh || item.role : item.role;
      const roleSub = isZh && item.role_zh && item.role_zh !== item.role ? item.role : "";
      const locText = isZh ? item.location_zh || item.location : item.location;
      const rawSal = item.salary || "";
      const salText = isZh
        ? rawSal.replace(/\/hr\b/gi, "/小时").replace(/\/mo\b/gi, "/月").replace(/\/yr\b/gi, "/年")
        : rawSal;
      const degBadge = item.degree_level
        ? `<span class="pill">${escHtml(degMap[item.degree_level] || item.degree_level)}</span>`
        : "";
      const h1bBadge =
        item.h1b_tier === "high_volume"
          ? `<span class="pill pill-h1b">${isZh ? "H-1B 高频雇主" : "H-1B High Vol"}</span>`
          : item.h1b_tier === "active"
          ? `<span class="pill pill-h1b">${isZh ? "H-1B 活跃雇主" : "H-1B Active"}</span>`
          : "";
      let visaHtml = `<span class="visa visa-neutral">${isZh ? "JD 未注明签证" : "Visa Unstated"}</span>`;
      if (item.visa_status === "sponsorship_explicitly_supported") {
        visaHtml = `<span class="visa visa-ok"><span class="dot dot-ok"></span>${isZh ? "JD 支持赞助" : "Sponsor OK"}</span>`;
      } else if (item.visa_status === "explicitly_restricted") {
        visaHtml = `<span class="visa visa-no"><span class="dot dot-no"></span>${isZh ? "限美籍 / 不赞助" : "U.S. Citizen / No Sponsor"}</span>`;
      } else if (item.visa_status === "needs_review") {
        visaHtml = `<span class="visa visa-warn">${isZh ? "签证待核实" : "Visa Review"}</span>`;
      }
      const companyHref = `${SITE_URL}/?company=${encodeURIComponent(item.company)}${isZh ? "&lang=zh" : ""}`;
      const postedDateStr = String(item.posted_at || item.first_seen_at || "").slice(0, 10);
      return `<article class="job-row"><div class="job-rank">${rank}</div><div class="job-main"><div class="job-top"><a class="company-link" href="${escHtml(companyHref)}">${escHtml(item.company)}</a><span class="sep">·</span><span class="loc">${escHtml(locText)}</span>${postedDateStr ? `<span class="sep">·</span><span class="date">${escHtml(postedDateStr)}</span>` : ""}</div><h2 class="job-title"><a href="${escHtml(item.url)}" target="_blank" rel="noopener noreferrer" data-apply-id="${item.id}" data-apply-company="${escHtml(item.company)}">${escHtml(roleMain)}</a></h2>${roleSub ? `<div class="job-sub">${escHtml(roleSub)}</div>` : ""}<div class="job-meta">${salText ? `<span class="pill pill-pay">${escHtml(salText)}</span>` : ""}${degBadge}${h1bBadge}${visaHtml}</div></div><div class="job-cta"><a class="apply-btn" href="${escHtml(item.url)}" target="_blank" rel="noopener noreferrer" data-apply-id="${item.id}" data-apply-company="${escHtml(item.company)}">${isZh ? "去投递 →" : "Apply →"}</a></div></article>`;
    })
    .join("");

  const rssRecipes = [
    { id: "f1_swe", label: isZh ? "北美 F-1 友好 SWE" : "F-1 Friendly SWE (US)", url: `${SITE_URL}/api/rss?${isZh ? "lang=zh&" : ""}role_category=software_engineering&region=us&exclude_restricted=true&exclude_defense=true` },
    { id: "ai_50", label: isZh ? "高薪 AI/ML ($50+/时)" : "AI / ML ($50+/hr)", url: `${SITE_URL}/api/rss?${isZh ? "lang=zh&" : ""}role_category=ai_ml&min_hourly=50` },
    { id: "canada_coop", label: isZh ? "加拿大科技与 Co-op" : "Canada Tech & Co-op", url: `${SITE_URL}/api/rss?${isZh ? "lang=zh&" : ""}region=canada` },
    { id: "phd_research", label: isZh ? "博士与前沿科研" : "PhD & Research Labs", url: `${SITE_URL}/api/rss?${isZh ? "lang=zh&" : ""}degree_level=phd` },
  ];
  const rssRecipesHtml = rssRecipes
    .map((r) => `<button type="button" class="recipe-chip" data-rss-copy="${escHtml(r.url)}" data-rss-id="${escHtml(r.id)}">${escHtml(r.label)} · ${isZh ? "复制 RSS" : "Copy RSS"}</button>`)
    .join("");

  const safeJsonLd = JSON.stringify(itemListSchema).replace(/</g, "\\u003c");
  const homeHref = isZh ? "/?lang=zh" : "/";

  const html = `<!doctype html>
<html lang="${isZh ? "zh-Hans" : "en"}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link rel="icon" type="image/svg+xml" href="/radar-favicon.svg" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<meta name="theme-color" content="#FAF9F6" />
<title>${escHtml(pageTitle)}</title>
<meta name="description" content="${escHtml(pageDesc)}" />
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
<link rel="canonical" href="${escHtml(canonicalUrl)}" />
<link rel="alternate" hreflang="en" href="${escHtml(enCanonical)}" />
<link rel="alternate" hreflang="zh-Hans" href="${escHtml(zhCanonical)}" />
<link rel="alternate" hreflang="x-default" href="${escHtml(enCanonical)}" />
<link rel="alternate" type="application/rss+xml" title="InternPing RSS (EN)" href="${SITE_URL}/api/rss" />
<link rel="alternate" type="application/rss+xml" title="InternPing RSS (中文)" href="${SITE_URL}/api/rss?lang=zh" />
<meta property="og:type" content="article" />
<meta property="og:url" content="${escHtml(canonicalUrl)}" />
<meta property="og:site_name" content="InternPing · 实习雷达" />
<meta property="og:locale" content="${isZh ? "zh_CN" : "en_US"}" />
<meta property="og:title" content="${escHtml(pageTitle)}" />
<meta property="og:description" content="${escHtml(pageDesc)}" />
<meta property="og:image" content="${SITE_URL}/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escHtml(pageTitle)}" />
<meta name="twitter:description" content="${escHtml(pageDesc)}" />
<meta name="twitter:image" content="${SITE_URL}/og-image.png" />
<script type="application/ld+json">${safeJsonLd}</script>
<style>
:root{--canvas:#FAF9F6;--card:#FFFFFF;--subtle:#F5F3EE;--border:#E7E5E0;--ink:#1C1917;--muted:#57534E;--soft:#78716C;--accent:#C2410C;--accent-h:#9A3412;--ok:#15803D;--no:#B91C1C}
*{box-sizing:border-box}
body{margin:0;font-family:Inter,-apple-system,BlinkMacSystemFont,'PingFang SC','Noto Sans SC','Microsoft YaHei','Segoe UI',sans-serif;background:var(--canvas);color:var(--ink);line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:inherit}
.topbar{position:sticky;top:0;z-index:20;background:rgba(250,249,246,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.topbar-inner{max-width:960px;margin:0 auto;padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;font-weight:700;font-size:15px}
.brand-badge{width:30px;height:30px;border-radius:8px;background:var(--accent);display:inline-flex;align-items:center;justify-content:center}
.brand-zh{color:var(--soft);font-weight:500;font-size:12px}
.nav-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lang-switch{display:inline-flex;background:var(--subtle);border:1px solid var(--border);border-radius:8px;padding:2px;font-size:11px;font-weight:600}
.lang-switch a{padding:4px 8px;border-radius:6px;text-decoration:none;color:var(--muted)}
.lang-switch a.active{background:var(--ink);color:var(--canvas)}
.btn-outline{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:10px;border:1px solid var(--border);background:var(--card);color:var(--ink);font-size:12px;font-weight:600;text-decoration:none;cursor:pointer}
.btn-outline:hover{border-color:#A8A29E}
.btn-primary{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:10px;border:none;background:var(--accent);color:#FFF;font-size:12px;font-weight:600;text-decoration:none;cursor:pointer}
.btn-primary:hover{background:var(--accent-h)}
.wrap{max-width:960px;margin:0 auto;padding:28px 20px 56px}
.hero{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:28px;margin-bottom:20px}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--accent);margin-bottom:10px}
.hero h1{margin:0 0 10px;font-size:26px;line-height:1.25;letter-spacing:-.02em}
.hero p{margin:0 0 18px;color:var(--muted);font-size:14px;max-width:720px}
.hero-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:22px}
.stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.stat-box{background:var(--canvas);border:1px solid var(--border);border-radius:12px;padding:12px 14px}
.stat-val{font-size:20px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ink)}
.stat-lbl{font-size:11px;color:var(--soft);margin-top:2px}
.list-card{background:var(--card);border:1px solid var(--border);border-radius:18px;overflow:hidden;margin-bottom:24px}
.list-head{padding:14px 20px;background:var(--canvas);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;color:var(--muted);font-weight:600}
.job-row{display:flex;align-items:flex-start;gap:14px;padding:16px 20px;border-bottom:1px solid var(--border)}
.job-row:last-child{border-bottom:none}
.job-rank{width:26px;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;color:#A8A29E;padding-top:2px;flex-shrink:0}
.job-main{flex:1;min-width:0}
.job-top{font-size:12px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
.company-link{font-weight:700;color:var(--ink);text-decoration:none}
.company-link:hover{color:var(--accent);text-decoration:underline}
.sep{color:#D6D3D1}
.date{font-variant-numeric:tabular-nums;color:var(--soft)}
.job-title{margin:0 0 4px;font-size:15px;font-weight:700;line-height:1.35}
.job-title a{text-decoration:none}
.job-title a:hover{color:var(--accent)}
.job-sub{font-size:12px;color:var(--soft);margin-bottom:6px}
.job-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}
.pill{display:inline-flex;align-items:center;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:600;background:var(--subtle);border:1px solid var(--border);color:var(--muted);font-variant-numeric:tabular-nums}
.pill-pay{color:var(--ink);font-weight:700}
.pill-h1b{color:var(--ok);border-color:#BBF7D0;background:#FAF9F6}
.visa{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:500;margin-left:2px}
.visa-ok{color:var(--ok)}.visa-no{color:var(--no)}.visa-warn{color:var(--accent)}.visa-neutral{color:var(--soft)}
.dot{width:6px;height:6px;border-radius:999px;display:inline-block}.dot-ok{background:var(--ok)}.dot-no{background:var(--no)}
.job-cta{flex-shrink:0;align-self:center}
.apply-btn{display:inline-flex;align-items:center;padding:8px 14px;border-radius:10px;background:var(--accent);color:#FFF;font-size:12px;font-weight:600;text-decoration:none;white-space:nowrap}
.apply-btn:hover{background:var(--accent-h)}
.panel{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:24px;margin-bottom:20px}
.panel h3{margin:0 0 6px;font-size:17px}
.panel p{margin:0 0 14px;font-size:13px;color:var(--muted)}
.sub-form{display:flex;gap:8px;flex-wrap:wrap}
.sub-input{flex:1;min-width:220px;padding:10px 14px;border-radius:10px;border:1px solid var(--border);background:var(--canvas);font-size:13px;color:var(--ink)}
.sub-msg{margin-top:10px;font-size:12px;font-weight:600;color:var(--ok);display:none}
.recipes{display:flex;flex-wrap:wrap;gap:8px}
.recipe-chip{padding:7px 12px;border-radius:10px;border:1px solid var(--border);background:var(--canvas);color:var(--ink);font-size:12px;font-weight:600;cursor:pointer}
.recipe-chip:hover{border-color:var(--accent);color:var(--accent)}
.footer{text-align:center;font-size:12px;color:var(--soft);padding-top:12px}
.footer a{color:var(--accent);text-decoration:none;font-weight:600}
@media(max-width:720px){.stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.job-row{flex-direction:column;gap:8px}.job-rank{display:none}.job-cta{align-self:flex-start}}
</style>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-0SRGG1J8JX"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-0SRGG1J8JX');</script>
</head>
<body>
<header class="topbar"><div class="topbar-inner"><a class="brand" href="${homeHref}"><span class="brand-badge"><svg width="22" height="22" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M 48 32 A 16 16 0 1 1 32 16" stroke="#FAF9F6" stroke-width="6.5" stroke-linecap="round"/><circle cx="32" cy="32" r="3.6" fill="#FAF9F6"/><circle cx="45.5" cy="18.5" r="4.8" fill="#FAF9F6"/></svg></span><span>InternPing</span><span class="brand-zh">实习雷达</span></a><div class="nav-actions"><div class="lang-switch"><a href="/digest/latest" class="${!isZh ? "active" : ""}">EN</a><a href="/digest/latest?lang=zh" class="${isZh ? "active" : ""}">中文</a></div><a class="btn-outline" href="${homeHref}">${isZh ? `浏览全部 ${totalActive.toLocaleString()} 个岗位 →` : `Explore All ${totalActive.toLocaleString()} Roles →`}</a></div></div></header>
<main class="wrap">
<section class="hero">
<div class="eyebrow"><span>${isZh ? `每周公开精选 · ${weekLabel}` : `Public Weekly Digest · ${weekLabel}`}</span><span>·</span><span>${escHtml(displayDate)}</span></div>
<h1>${isZh ? "本周最新核验 Top 20 北美科技、AI 与量化实习" : "This Week's Top 20 Verified North America Internships"}</h1>
<p>${isZh ? "全部直连企业官方招聘页与公开 ATS（Workday / Greenhouse / Lever / Ashby），附带 JD 原文签证证据与独立的 USCIS FY2020–2025 H-1B 历史参考——零广告、零登录墙、每日抽样核验 100% 达标。" : "Direct official career links & public ATS feeds (Workday, Greenhouse, Lever, Ashby) with verbatim JD visa evidence and separate USCIS FY2020–FY2025 H-1B employer context — zero ads, zero login walls, 100% daily stratified audit pass."}</p>
<div class="hero-actions"><button type="button" id="share-digest-btn" class="btn-primary">${isZh ? "复制本页分享链接" : "Copy Shareable Link"}</button><a class="btn-outline" href="${isZh ? "/api/rss?lang=zh" : "/api/rss"}" target="_blank" rel="noopener noreferrer">${isZh ? "打开实时 RSS 2.0" : "Open Live RSS 2.0"}</a><a class="btn-outline" href="${homeHref}">${isZh ? "进入完整筛选雷达" : "Open Interactive Radar"}</a></div>
<div class="stats-grid">
<div class="stat-box"><div class="stat-val">${totalActive.toLocaleString()}</div><div class="stat-lbl">${isZh ? "全库在招核验岗位" : "Verified Live Openings"}</div></div>
<div class="stat-box"><div class="stat-val">$${medianHourly}${isZh ? "/小时" : "/hr"}</div><div class="stat-lbl">${isZh ? "披露时薪中位数" : "Median Disclosed Pay"}</div></div>
<div class="stat-box"><div class="stat-val">${activeH1b.toLocaleString()}</div><div class="stat-lbl">${isZh ? "活跃 H-1B 雇主岗位" : "At Active H-1B Sponsors"}</div></div>
<div class="stat-box"><div class="stat-val">+${new7d.toLocaleString()}</div><div class="stat-lbl">${isZh ? "近 7 天新发现岗位" : "New Drops (Last 7d)"}</div></div>
</div>
</section>
<section class="list-card"><div class="list-head"><span>${isZh ? "最新 20 个已核验学生实习岗位（按发布/收录时间排序）" : "20 Freshest Verified Student Internships"}</span><span>${isZh ? `共覆盖 ${totalCompanies} 家北美企业` : `Across ${totalCompanies} North America Employers`}</span></div>${rowsHtml}</section>
<section class="panel"><h3>${isZh ? "每周一自动收到最新 Top 20 实习周报" : "Get the Weekly Top 20 Digest Every Monday"}</h3><p>${isZh ? "免费、零垃圾邮件。提交邮箱即可订阅，也可直接复制下方一键 RSS 配方接入你的学校 Discord / Slack 频道。" : "Free, zero spam. Subscribe for Monday drops — or plug one of the quick RSS recipes below directly into your school's CS Discord or Slack."}</p><form id="digest-sub-form" class="sub-form"><input id="digest-email" class="sub-input" type="email" required placeholder="${isZh ? "输入邮箱（如 student@stanford.edu）" : "Enter your email (e.g. student@stanford.edu)"}" /><button type="submit" class="btn-primary">${isZh ? "免费订阅周一简报" : "Subscribe Free"}</button></form><div id="digest-sub-msg" class="sub-msg"></div></section>
<section class="panel"><h3>${isZh ? "社群一键 RSS 抢坑配方（支持 Discord / Slack）" : "1-Click RSS Recipes for Discord & Slack"}</h3><p>${isZh ? "点击即可复制标准 RSS 2.0 链接，粘贴到 MonitoRSS / FeedCord 或 Slack /feed subscribe 即可自动推新岗。" : "Click any preset to copy its live RSS 2.0 URL for MonitoRSS, FeedCord, or Slack /feed subscribe."}</p><div class="recipes">${rssRecipesHtml}</div></section>
<footer class="footer"><p>${isZh ? "数据每日自动巡检与分层抽样核验（n=120）· " : "Audited daily (n=120 stratified pass) · "}<a href="${homeHref}">InternPing · 实习雷达</a> · <a href="https://github.com/flamegrain/internping" target="_blank" rel="noopener noreferrer">MIT Open Source</a></p></footer>
</main>
<script>
(function(){
var lang=${JSON.stringify(isZh ? "zh" : "en")},sp=new URLSearchParams(window.location.search);
var attr={utm_source:(sp.get("utm_source")||"").slice(0,64)||null,utm_medium:(sp.get("utm_medium")||"").slice(0,64)||null,utm_campaign:(sp.get("utm_campaign")||"").slice(0,80)||null,utm_content:(sp.get("utm_content")||"").slice(0,80)||null,referrer_host:(function(){try{if(!document.referrer)return null;var h=new URL(document.referrer).hostname;return h===window.location.hostname?null:h}catch(e){return null}})()};
function send(n,ex){var d=JSON.stringify(Object.assign({event_name:n,page_path:"/digest/latest",lang:lang},attr,ex||{}));try{if(navigator.sendBeacon&&navigator.sendBeacon("/api/events",new Blob([d],{type:"application/json"})))return}catch(e){}fetch("/api/events",{method:"POST",headers:{"Content-Type":"application/json"},body:d,keepalive:true}).catch(function(){})}
send("digest_open",{label:${JSON.stringify(weekLabel)}});
document.querySelectorAll("[data-apply-id]").forEach(function(el){el.addEventListener("click",function(){send("apply_click",{internship_id:Number(el.getAttribute("data-apply-id"))||null,company:el.getAttribute("data-apply-company")||null,label:"digest_page"})})});
var sb=document.getElementById("share-digest-btn");if(sb)sb.addEventListener("click",function(){if(navigator.clipboard)navigator.clipboard.writeText(${JSON.stringify(canonicalUrl)}).catch(function(){});sb.textContent=lang==="zh"?"已复制链接 ✓":"Link Copied ✓";setTimeout(function(){sb.textContent=lang==="zh"?"复制本页分享链接":"Copy Shareable Link"},2200);send("digest_share",{label:${JSON.stringify(weekLabel)}})});
document.querySelectorAll("[data-rss-copy]").forEach(function(b){b.addEventListener("click",function(){var u=b.getAttribute("data-rss-copy"),rid=b.getAttribute("data-rss-id")||"preset";if(navigator.clipboard)navigator.clipboard.writeText(u).catch(function(){});var o=b.textContent;b.textContent=lang==="zh"?"已复制 RSS ✓":"RSS Copied ✓";setTimeout(function(){b.textContent=o},1800);send("rss_copy",{label:"digest:"+rid+":"+lang})})});
var f=document.getElementById("digest-sub-form"),em=document.getElementById("digest-email"),ms=document.getElementById("digest-sub-msg");
if(f&&em&&ms)f.addEventListener("submit",function(e){e.preventDefault();var v=(em.value||"").trim();if(!v)return;fetch("/api/subscribe",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:v})}).then(function(r){return r.json().then(function(j){return{ok:r.ok,data:j}})}).then(function(res){ms.style.display="block";if(res.ok){ms.style.color="#15803D";ms.textContent=lang==="zh"?"订阅成功！每周一将把最新 Top 20 核验实习发送至 "+v:(res.data.message||"Subscribed!");em.value="";send("subscribe_submit",{label:"digest_page"})}else{ms.style.color="#B91C1C";ms.textContent=res.data.detail||(lang==="zh"?"订阅失败，请检查邮箱格式。":"Subscription failed.")}}).catch(function(){ms.style.display="block";ms.style.color="#B91C1C";ms.textContent=lang==="zh"?"网络异常，请稍后重试。":"Network error."})});
})();
</script>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "cccd289ffe33481a9f6ad17e76a2a4e6"}'></script>
</body>
</html>`;

    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
        "X-InternPing-Page": "public-digest",
      },
    });
  }, { browserMaxAge: 300, swrSeconds: 86400, stripTrackingParams: true });
}
