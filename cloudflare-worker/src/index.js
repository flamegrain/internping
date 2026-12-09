/**
 * InternPing (实习雷达) — Cloudflare Worker Full-Stack Entrypoint
 * Serves all /api/* routes backed by Cloudflare D1 (internping-db)
 * and delegates SPA routes to Workers Static Assets (env.ASSETS).
 */

const SITE_URL = "https://internping.com";
const SITE_NAME = "InternPing";

const DEFAULT_INTERNSHIP_TYPES = ["internship", "co-op", "fellowship"];

const DEGREE_ELIGIBILITY_MAP = {
  bachelors: ["bachelors", "bs_ms", "bs_ms_phd"],
  masters: ["masters", "bs_ms", "ms_phd", "bs_ms_phd"],
  phd: ["phd", "ms_phd", "bs_ms_phd"],
  underclassmen: ["underclassmen", "bachelors", "bs_ms", "bs_ms_phd"],
};

const DEGREE_EXACT_MAP = {
  phd_only: ["phd", "ms_phd"],
  masters_only: ["masters", "bs_ms", "ms_phd"],
  undergrad_only: ["bachelors", "bs_ms", "underclassmen"],
  underclassmen_only: ["underclassmen"],
};

const DEGREE_DISPLAY_LABELS = {
  underclassmen: "Underclassmen (Fr/So)",
  bachelors: "BS / Undergrad",
  masters: "MS / Master's",
  phd: "PhD",
  bs_ms: "BS / MS",
  ms_phd: "MS / PhD",
  bs_ms_phd: "BS / MS / PhD",
};

const DEGREE_DISPLAY_LABELS_ZH = {
  underclassmen: "大一/大二",
  bachelors: "本科",
  masters: "硕士",
  phd: "博士",
  bs_ms: "本科 / 硕士",
  ms_phd: "硕士 / 博士",
  bs_ms_phd: "本 / 硕 / 博",
};

const COMPANY_ZH_ALIASES = {
  "微软": "Microsoft",
  "谷歌": "Google",
  "苹果": "Apple",
  "亚马逊": "Amazon",
  "英伟达": "NVIDIA",
  "高盛": "Goldman Sachs",
  "摩根士丹利": "Morgan Stanley",
  "摩根大通": "JPMorgan",
  "字节跳动": "ByteDance",
  "字节": "ByteDance",
  "特斯拉": "Tesla",
  "高通": "Qualcomm",
  "英特尔": "Intel",
  "甲骨文": "Oracle",
  "奈飞": "Netflix",
  "沃尔玛": "Walmart",
  "花旗": "Citi",
  "美国银行": "Bank of America",
  "德意志银行": "Deutsche Bank",
  "巴克莱": "Barclays",
  "贝莱德": "BlackRock",
  "波音": "Boeing",
  "洛克希德": "Lockheed",
  "思科": "Cisco",
  "优步": "Uber",
  "爱彼迎": "Airbnb",
  "贝宝": "PayPal",
  "领英": "LinkedIn",
  "西门子": "Siemens",
  "博世": "Bosch",
  "索尼": "Sony",
  "三星": "Samsung",
  "第一资本": "Capital One",
  "简街": "Jane Street",
  "城堡": "Citadel",
  "量化": "Quant",
};

const METRO_LOCATION_ALIASES = {
  remote: ["Remote", "Work from Home", "WFH", "Anywhere"],
  "san francisco": [
    "San Francisco", "Bay Area", "Mountain View", "Palo Alto", "Menlo Park",
    "Santa Clara", "San Jose", "Sunnyvale", "Cupertino", "Redwood City",
    "San Mateo", "Oakland", "Berkeley", "Fremont", "Milpitas", "South San Francisco",
    "Foster City", "SF;", "SF,",
  ],
  bay_area: [
    "San Francisco", "Bay Area", "Mountain View", "Palo Alto", "Menlo Park",
    "Santa Clara", "San Jose", "Sunnyvale", "Cupertino", "Redwood City",
    "San Mateo", "Oakland", "Berkeley", "Fremont", "Milpitas", "South San Francisco",
    "Foster City", "SF;", "SF,",
  ],
  "new york": ["New York", "NYC", "Manhattan", "Brooklyn", "Jersey City", "Hoboken", ", NY"],
  nyc: ["New York", "NYC", "Manhattan", "Brooklyn", "Jersey City", "Hoboken", ", NY"],
  seattle: ["Seattle", "Bellevue", "Redmond", "Kirkland", "Bothell", ", WA"],
  boston: ["Boston", "Cambridge", "Waltham", "Somerville", ", MA"],
  austin: ["Austin", "Round Rock", "Dallas", "Plano", "Houston", ", TX"],
  chicago: ["Chicago", "Evanston", "Naperville", "Schaumburg", ", IL"],
  canada: ["Canada", "Toronto", "Waterloo", "Vancouver", "Montreal", "Ottawa", "Calgary", ", ON", ", BC", ", QC"],
};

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

const CLOSED_TEXT_PATTERNS = [
  /this\s+job\s+(?:is\s+)?no\s+longer\s+available/i,
  /no\s+longer\s+accepting\s+applications/i,
  /(?:position|job|opening|requisition)\s+has\s+been\s+(?:filled|closed)/i,
  /the\s+job\s+you\s+are\s+looking\s+for\s+is\s+no\s+longer\s+open/i,
  /sorry,\s+this\s+(?:job|position)\s+(?:has\s+expired|was\s+not\s+found)/i,
  /job\s+posting\s+has\s+expired/i,
];

function corsHeaders(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extra,
  };
}

function jsonResponse(data, status = 200, cacheSeconds = 0) {
  const headers = corsHeaders({
    "Content-Type": "application/json; charset=utf-8",
  });
  if (cacheSeconds > 0) {
    headers["Cache-Control"] = `public, max-age=${Math.min(60, cacheSeconds)}, s-maxage=${cacheSeconds}`;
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

function htmlEscape(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseBool(val) {
  if (val === null || val === undefined || val === "") return false;
  return ["1", "true", "yes", "on"].includes(String(val).toLowerCase());
}

function serializeInternship(row) {
  const out = { ...row };
  out.ai_label = Boolean(row.ai_label);
  out.company_h1b_history = row.h1b_tier && H1B_META[row.h1b_tier] ? H1B_META[row.h1b_tier] : null;
  delete out.h1b_tier;
  return out;
}

function buildFilterWhere(params) {
  const clauses = [];
  const binds = [];

  const status = params.get("status") || "active";
  if (status && status !== "all") {
    clauses.push("status = ?");
    binds.push(status);
  }

  const jobType = params.get("job_type");
  if (jobType) {
    if (jobType === "all_student") {
      clauses.push("job_type != 'non_student'");
    } else {
      clauses.push("job_type = ?");
      binds.push(jobType);
    }
  } else {
    clauses.push("job_type IN ('internship', 'co-op', 'fellowship')");
  }

  const source = params.get("source");
  if (source) {
    clauses.push("source = ?");
    binds.push(source);
  }

  const company = params.get("company");
  if (company && company.trim()) {
    clauses.push("LOWER(company) = LOWER(?)");
    binds.push(company.trim());
  }

  const sourceType = params.get("source_type");
  if (sourceType) {
    if (sourceType === "official_verified") {
      clauses.push("source_type IN ('official_api', 'public_ats', 'official_portal')");
    } else {
      clauses.push("source_type = ?");
      binds.push(sourceType);
    }
  }

  const roleCategory = params.get("role_category");
  const aiOnly = parseBool(params.get("ai_only"));
  if (roleCategory) {
    clauses.push("role_category = ?");
    binds.push(roleCategory);
  } else if (aiOnly) {
    clauses.push("role_category = 'ai_ml'");
  }

  const degreeLevel = params.get("degree_level");
  if (degreeLevel && degreeLevel.trim()) {
    const dl = degreeLevel.trim().toLowerCase();
    if (DEGREE_ELIGIBILITY_MAP[dl]) {
      const allowed = DEGREE_ELIGIBILITY_MAP[dl];
      clauses.push(`(degree_level IS NULL OR degree_level IN (${allowed.map(() => "?").join(",")}))`);
      binds.push(...allowed);
    } else if (DEGREE_EXACT_MAP[dl]) {
      const allowed = DEGREE_EXACT_MAP[dl];
      clauses.push(`degree_level IN (${allowed.map(() => "?").join(",")})`);
      binds.push(...allowed);
    } else if (dl === "unspecified") {
      clauses.push("degree_level IS NULL");
    } else {
      clauses.push("degree_level = ?");
      binds.push(dl);
    }
  }

  const visaStatus = params.get("visa_status");
  const minScoreRaw = params.get("min_score");
  const minScore = minScoreRaw ? Number(minScoreRaw) : null;
  if (visaStatus) {
    if (visaStatus === "not_restricted" || visaStatus === "open_to_international") {
      clauses.push("visa_status != 'explicitly_restricted'");
    } else {
      clauses.push("visa_status = ?");
      binds.push(visaStatus);
    }
  } else if (minScore !== null && !Number.isNaN(minScore)) {
    if (minScore >= 8) {
      clauses.push("visa_status = 'sponsorship_explicitly_supported'");
    } else {
      clauses.push("visa_status != 'explicitly_restricted'");
    }
  }

  if (parseBool(params.get("exclude_restricted")) && visaStatus !== "explicitly_restricted") {
    clauses.push("visa_status != 'explicitly_restricted'");
  }

  const h1bHistory = params.get("h1b_history");
  if (h1bHistory && h1bHistory.trim()) {
    const mode = h1bHistory.trim().toLowerCase();
    if (mode === "high_volume") {
      clauses.push("h1b_tier = 'high_volume'");
    } else {
      clauses.push("h1b_tier IN ('high_volume', 'active')");
    }
  }

  if (parseBool(params.get("exclude_defense"))) {
    clauses.push("(h1b_tier IS NULL OR h1b_tier != 'rare_or_restricted')");
  }

  const daysRaw = params.get("days");
  const days = daysRaw ? Number(daysRaw) : null;
  if (days && !Number.isNaN(days) && days > 0) {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString();
    clauses.push("COALESCE(posted_at, first_seen_at) >= ?");
    binds.push(cutoff);
  }

  const since = params.get("since");
  if (since && since.trim()) {
    const parsed = new Date(since.trim());
    if (!Number.isNaN(parsed.getTime())) {
      clauses.push("first_seen_at >= ?");
      binds.push(parsed.toISOString());
    }
  }

  const term = params.get("term");
  if (term && term.trim()) {
    const tNorm = term.trim().toLowerCase();
    if (tNorm === "summer_2027") {
      clauses.push(
        "(season_term = 'summer_2027' OR (season_term IS NULL AND role LIKE '%2027%' AND role NOT LIKE '%Winter%' AND role NOT LIKE '%Spring%'))"
      );
    } else if (tNorm === "winter_spring_2027") {
      clauses.push(
        "(season_term = 'winter_spring_2027' OR (season_term IS NULL AND (role LIKE '%Winter%' OR role LIKE '%Spring%' OR role LIKE '%Jan%')))"
      );
    } else {
      clauses.push("season_term = ?");
      binds.push(tNorm);
    }
  }

  const skill = params.get("skill");
  if (skill && skill.trim()) {
    const reqSkills = skill
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sk of reqSkills) {
      if (sk.toLowerCase() === "go") {
        clauses.push(
          "(required_skills = 'Go' OR required_skills LIKE 'Go,%' OR required_skills LIKE '%, Go,%' OR required_skills LIKE '%, Go' OR preferred_skills = 'Go' OR preferred_skills LIKE 'Go,%' OR preferred_skills LIKE '%, Go,%' OR preferred_skills LIKE '%, Go')"
        );
      } else {
        const pat = `%${sk}%`;
        clauses.push("(required_skills LIKE ? OR preferred_skills LIKE ?)");
        binds.push(pat, pat);
      }
    }
  }

  const location = params.get("location");
  if (location && location.trim()) {
    const locKey = location.trim().toLowerCase();
    if (METRO_LOCATION_ALIASES[locKey]) {
      const aliases = METRO_LOCATION_ALIASES[locKey];
      const sub = aliases.map(() => "location LIKE ?");
      binds.push(...aliases.map((a) => `%${a}%`));
      if (locKey === "san francisco" || locKey === "bay_area") {
        sub.push("location = 'SF'");
      }
      clauses.push(`(${sub.join(" OR ")})`);
    } else {
      clauses.push("location LIKE ?");
      binds.push(`%${location.trim()}%`);
    }
  }

  const region = params.get("region");
  if (region && region.trim()) {
    const regKey = region.trim().toLowerCase();
    if (regKey === "north_america") {
      clauses.push("region IN ('us', 'canada', 'us_canada')");
    } else if (regKey === "us") {
      clauses.push("region IN ('us', 'us_canada')");
    } else if (regKey === "canada") {
      clauses.push("region IN ('canada', 'us_canada')");
    } else if (regKey === "international") {
      clauses.push("region = 'international'");
    }
  }

  const companyType = params.get("company_type");
  if (companyType) {
    if (companyType === "big_tech") {
      clauses.push(
        "company IN ('Apple','Google','Meta','Microsoft','Amazon','ByteDance','Netflix','Stripe','Databricks','Cloudflare')"
      );
    } else if (companyType === "quant_finance") {
      clauses.push(
        "(company IN ('Goldman Sachs','Morgan Stanley','JPMorgan Chase','Bank of Montreal','Optiver','Deutsche Bank','Citadel','Jane Street','Stripe','Robinhood') OR industry = 'Finance')"
      );
    } else if (companyType === "ai_ml") {
      clauses.push("role_category = 'ai_ml'");
    } else if (companyType === "defense_aerospace") {
      clauses.push(
        "(company IN ('NASA','SpaceX','General Dynamics','General Dynamics Mission Systems','Booz Allen','CACI','Lockheed Martin','Northrop Grumman') OR industry = 'Aerospace')"
      );
    }
  }

  const minHourlyRaw = params.get("min_hourly");
  const minHourly = minHourlyRaw ? Number(minHourlyRaw) : null;
  if (minHourly !== null && !Number.isNaN(minHourly) && minHourly > 0) {
    clauses.push(
      "salary_min IS NOT NULL AND ((salary_period = 'hour' AND salary_max >= ?) OR (salary_period = 'month' AND salary_max >= ?) OR (salary_period = 'year' AND salary_max >= ?))"
    );
    binds.push(minHourly, minHourly * 160.0, minHourly * 2080.0);
  } else if (parseBool(params.get("high_salary"))) {
    clauses.push(
      "salary_min IS NOT NULL AND ((salary_period = 'hour' AND salary_max >= 35) OR (salary_period = 'month' AND salary_max >= 6000) OR (salary_period = 'year' AND salary_max >= 75000))"
    );
  }

  const search = params.get("search");
  if (search && search.trim()) {
    const rawTerm = search.trim();
    const pat = `%${rawTerm}%`;
    const aliasCompany = COMPANY_ZH_ALIASES[rawTerm];
    if (aliasCompany) {
      const aliasPat = `%${aliasCompany}%`;
      clauses.push(
        "(company LIKE ? OR company LIKE ? OR role LIKE ? OR role_zh LIKE ? OR industry LIKE ? OR location LIKE ? OR location_zh LIKE ? OR required_skills LIKE ? OR preferred_skills LIKE ?)"
      );
      binds.push(pat, aliasPat, pat, pat, pat, pat, pat, pat, pat);
    } else {
      clauses.push(
        "(company LIKE ? OR role LIKE ? OR role_zh LIKE ? OR industry LIKE ? OR location LIKE ? OR location_zh LIKE ? OR required_skills LIKE ? OR preferred_skills LIKE ?)"
      );
      binds.push(pat, pat, pat, pat, pat, pat, pat, pat);
    }
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    binds,
  };
}

async function getMetadataJson(db, key, fallback = {}) {
  try {
    const row = await db.prepare("SELECT value FROM app_metadata WHERE key = ?").bind(key).first();
    if (row && row.value) return JSON.parse(row.value);
  } catch {
    // ignore parse/table issues
  }
  return fallback;
}

function summarizePay(vals) {
  if (!vals.length) {
    return { count: 0, median_hourly: null, p25_hourly: null, p75_hourly: null, max_hourly: null };
  }
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  const mid = n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const p25 = s[Math.max(0, Math.floor(0.25 * (n - 1)))];
  const p75 = s[Math.min(n - 1, Math.floor(0.75 * (n - 1)))];
  return {
    count: n,
    median_hourly: Math.round(mid * 10) / 10,
    p25_hourly: Math.round(p25 * 10) / 10,
    p75_hourly: Math.round(p75 * 10) / 10,
    max_hourly: Math.round(s[n - 1] * 10) / 10,
  };
}

function generateDigestHtml(internships, lang = "en") {
  const isZh = lang === "zh";
  const currentDate = new Date().toLocaleDateString(isZh ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const rowsHtml = internships
    .map((item) => {
      const visaLabel =
        item.visa_status === "sponsorship_explicitly_supported"
          ? `<span style="color:#166534;font-weight:600;">● ${isZh ? "支持签证赞助" : "Sponsor OK"}</span>`
          : item.visa_status === "explicitly_restricted"
          ? `<span style="color:#b91c1c;font-weight:600;">● ${isZh ? "限美籍 / 不赞助签证" : "U.S. Citizen / No Sponsor"}</span>`
          : `<span style="color:#78716c;">${isZh ? "JD 未提及签证" : "Visa Unstated"}</span>`;
      const rawSal = item.salary || "";
      const localizedSal = isZh
        ? rawSal.replace(/\/hr\b/gi, "/小时").replace(/\/mo\b/gi, "/月").replace(/\/yr\b/gi, "/年")
        : rawSal;
      const salaryText = localizedSal ? ` · <strong style="color:#1c1917;">${htmlEscape(localizedSal)}</strong>` : "";
      const degMap = isZh ? DEGREE_DISPLAY_LABELS_ZH : DEGREE_DISPLAY_LABELS;
      const degText = item.degree_level
        ? `<span style="background:#f5f3ee;border:1px solid #e7e5e0;color:#57534e;padding:2px 6px;border-radius:6px;font-size:11px;margin-right:6px;">${htmlEscape(degMap[item.degree_level] || item.degree_level)}</span>`
        : "";
      const roleTitle = isZh ? item.role_zh || item.role : item.role;
      const locText = isZh ? item.location_zh || item.location : item.location;
      return `
        <tr style="border-bottom:1px solid #e7e5e0;">
          <td style="padding:14px 12px;vertical-align:top;">
            <div style="font-size:14px;font-weight:700;color:#1c1917;margin-bottom:4px;">
              <a href="${htmlEscape(item.url)}" target="_blank" style="color:#1c1917;text-decoration:none;">${htmlEscape(roleTitle)}</a>
            </div>
            <div style="font-size:12px;color:#57534e;margin-bottom:6px;">
              <strong>${htmlEscape(item.company)}</strong> · ${htmlEscape(locText)}${salaryText}
            </div>
            <div style="font-size:11px;">${degText}${visaLabel}</div>
          </td>
          <td style="padding:14px 12px;vertical-align:middle;text-align:right;white-space:nowrap;">
            <a href="${htmlEscape(item.url)}" target="_blank" style="background:#c2410c;color:#ffffff;font-size:12px;font-weight:600;text-decoration:none;padding:8px 14px;border-radius:10px;display:inline-block;">${isZh ? "去投递 →" : "Apply →"}</a>
          </td>
        </tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8" />
  <title>${SITE_NAME} · ${isZh ? "每周精选 Top 20 实习岗位" : "Weekly Top 20 Internships"}</title>
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Inter','PingFang SC','Microsoft YaHei','Segoe UI',Roboto,sans-serif;background:#faf9f6;margin:0;padding:24px;color:#1c1917;">
  <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e7e5e0;overflow:hidden;">
    <div style="padding:28px 24px;border-bottom:1px solid #e7e5e0;background:#faf9f6;">
      <div style="font-size:12px;font-weight:600;color:#c2410c;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">${SITE_NAME} · 实习雷达</div>
      <h1 style="margin:0 0 6px 0;font-size:22px;font-weight:700;color:#1c1917;letter-spacing:-0.02em;">${isZh ? "本周最新核验 Top 20 科技、AI 与量化实习" : "Top 20 Verified Tech, AI &amp; Quant Internships"}</h1>
      <p style="margin:0;font-size:13px;color:#78716c;">${currentDate} · ${isZh ? "官方 ATS 直连 · JD 原文证据链 · 零广告" : "Direct ATS links, verbatim JD evidence, zero ads"}</p>
    </div>
    <div style="padding:4px 12px;">
      <table style="width:100%;border-collapse:collapse;text-align:left;">
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div style="background:#faf9f6;padding:20px 24px;text-align:center;border-top:1px solid #e7e5e0;font-size:12px;color:#78716c;">
      <p style="margin:0 0 6px 0;">${isZh ? "前往浏览全部已核验在招岗位：" : "Browse all verified openings on "}<a href="${SITE_URL}" style="color:#c2410c;font-weight:600;text-decoration:underline;">internping.com</a></p>
    </div>
  </div>
</body>
</html>`;
}

async function verifyUrlLivenessEdge(url) {
  if (!url || !url.startsWith("http")) return ["unknown", "Invalid URL"];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; InternPingBot/1.0; +https://internping.com)",
      },
    });
    clearTimeout(timer);
    if (resp.status === 404 || resp.status === 410) {
      return ["confirmed_closed", `HTTP ${resp.status}`];
    }
    if ([401, 403, 429, 500, 502, 503].includes(resp.status)) {
      return ["unknown", `HTTP ${resp.status} (inconclusive)`];
    }
    if (resp.status === 200) {
      const text = (await resp.text()).slice(0, 100000);
      for (const pat of CLOSED_TEXT_PATTERNS) {
        const m = text.match(pat);
        if (m) return ["confirmed_closed", `Matched closed banner: '${m[0]}'`];
      }
      return ["still_active", "HTTP 200 OK"];
    }
  } catch (err) {
    return ["unknown", `Request error: ${err?.message || "timeout"}`];
  }
  return ["unknown", "Inconclusive"];
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function handleApi(request, env, url) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  // Strip optional /api prefix so both /api/stats and /stats work
  const path = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
  const db = env.DB;

  if (path === "/health" && request.method === "GET") {
    return jsonResponse({ status: "ok", message: `${SITE_NAME} Cloudflare Worker API is running` });
  }

  if (path === "/data-quality/audit" && request.method === "GET") {
    const audit = await getMetadataJson(db, "data_quality_audit", {});
    return jsonResponse(audit, 200, 300);
  }

  if (path === "/sources" && request.method === "GET") {
    const sources = await getMetadataJson(db, "data_sources", []);
    return jsonResponse(sources, 200, 300);
  }

  if (path === "/stats" && request.method === "GET") {
    const agg = await db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           MAX(last_verified_at) AS latest_verified,
           MAX(first_seen_at) AS latest_first_seen,
           COUNT(DISTINCT company) AS companies_count,
           SUM(CASE WHEN role_category = 'ai_ml' THEN 1 ELSE 0 END) AS ai_roles_count,
           SUM(CASE WHEN role_category = 'software_engineering' THEN 1 ELSE 0 END) AS swe_roles_count,
           SUM(CASE WHEN source_type IN ('official_api','public_ats','official_portal') THEN 1 ELSE 0 END) AS official_and_ats_count,
           SUM(CASE WHEN salary_min IS NOT NULL THEN 1 ELSE 0 END) AS verified_salary_count,
           SUM(CASE WHEN degree_level IS NOT NULL THEN 1 ELSE 0 END) AS degree_tagged_count,
           SUM(CASE WHEN visa_status = 'sponsorship_explicitly_supported' THEN 1 ELSE 0 END) AS visa_supported_count,
           SUM(CASE WHEN visa_status = 'explicitly_restricted' THEN 1 ELSE 0 END) AS visa_restricted_count
         FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')`
      )
      .first();

    const closedRow = await db.prepare("SELECT COUNT(*) AS cnt FROM internship WHERE status != 'active'").first();
    const auditReport = await getMetadataJson(db, "data_quality_audit", {});
    const total = Number(agg?.total || 0);
    const visaRestricted = Number(agg?.visa_restricted_count || 0);
    const auditPassed = Boolean(auditReport.passed_all_targets);
    const auditSampleSize = Number(auditReport.sample_size || 0);

    return jsonResponse(
      {
        total_internships: total,
        latest_update: agg?.latest_verified || agg?.latest_first_seen || new Date().toISOString(),
        companies_count: Number(agg?.companies_count || 0),
        ai_roles_count: Number(agg?.ai_roles_count || 0),
        swe_roles_count: Number(agg?.swe_roles_count || 0),
        official_and_ats_count: Number(agg?.official_and_ats_count || 0),
        verified_salary_count: Number(agg?.verified_salary_count || 0),
        degree_tagged_count: Number(agg?.degree_tagged_count || 0),
        visa_supported_count: Number(agg?.visa_supported_count || 0),
        visa_restricted_count: visaRestricted,
        international_friendly_count: Math.max(0, total - visaRestricted),
        closed_or_expired_count: Number(closedRow?.cnt || 0),
        audit_passed: auditPassed,
        audit_sample_size: auditSampleSize,
        audit_summary: {
          passed_all_targets: auditPassed,
          sample_size: auditSampleSize,
        },
        audit_metrics: auditReport.metrics || {},
      },
      200,
      180
    );
  }

  if (path === "/companies/featured" && request.method === "GET") {
    const limit = Math.min(40, Math.max(4, Number(url.searchParams.get("limit") || 18)));
    const { results } = await db
      .prepare(
        `SELECT company, COUNT(*) AS cnt, MAX(logo_url) AS logo_url, MAX(h1b_tier) AS h1b_tier
         FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
         GROUP BY company
         ORDER BY cnt DESC
         LIMIT ?`
      )
      .bind(limit)
      .all();

    const featured = (results || [])
      .filter((r) => r.company && Number(r.cnt) > 0)
      .map((r) => ({
        company: r.company,
        count: Number(r.cnt),
        logo_url: r.logo_url,
        h1b_tier: r.h1b_tier || null,
      }));
    return jsonResponse(featured, 200, 300);
  }

  if (path === "/insights" && request.method === "GET") {
    const { results } = await db
      .prepare(
        `SELECT company, role_category, degree_level, season_term, required_skills, source_type,
                salary_min, salary_max, salary_period, visa_status, h1b_tier, posted_at, first_seen_at
         FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')`
      )
      .all();

    const rows = results || [];
    const nowMs = Date.now();
    let fresh24h = 0;
    let fresh7d = 0;
    let fresh30d = 0;
    const categoryCounts = {};
    const degreeCounts = {};
    const seasonCounts = {};
    const skillCounts = {};
    const sourceTierCounts = {};
    const companyCounts = {};
    const companyH1b = {};
    const hourlyByCat = {};
    const allHourly = [];

    let visaSupported = 0;
    let visaRestricted = 0;
    let visaUnstated = 0;
    let unstatedActiveH1b = 0;
    let h1bActivePostings = 0;

    for (const j of rows) {
      const tsStr = j.posted_at || j.first_seen_at;
      if (tsStr) {
        const ms = Date.parse(tsStr.endsWith("Z") || tsStr.includes("+") ? tsStr : `${tsStr}Z`);
        if (!Number.isNaN(ms)) {
          const diffH = (nowMs - ms) / 3600000;
          if (diffH <= 24) fresh24h++;
          if (diffH <= 24 * 7) fresh7d++;
          if (diffH <= 24 * 30) fresh30d++;
        }
      }

      const cat = j.role_category || "unclassified";
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

      const deg = j.degree_level || "unspecified";
      degreeCounts[deg] = (degreeCounts[deg] || 0) + 1;

      const sterm = j.season_term || "rolling";
      seasonCounts[sterm] = (seasonCounts[sterm] || 0) + 1;

      if (j.required_skills) {
        for (const raw of j.required_skills.split(",")) {
          const sk = raw.trim();
          if (sk) skillCounts[sk] = (skillCounts[sk] || 0) + 1;
        }
      }

      const tier = j.source_type || "community_verified";
      sourceTierCounts[tier] = (sourceTierCounts[tier] || 0) + 1;

      companyCounts[j.company] = (companyCounts[j.company] || 0) + 1;
      if (j.h1b_tier) companyH1b[j.company] = j.h1b_tier;

      if (j.salary_min !== null && j.salary_max !== null && j.salary_period) {
        const mid = (Number(j.salary_min) + Number(j.salary_max)) / 2;
        let hv = null;
        if (j.salary_period === "hour") hv = mid;
        else if (j.salary_period === "month") hv = mid / 160;
        else if (j.salary_period === "year") hv = mid / 2080;
        if (hv !== null && hv >= 15 && hv <= 250) {
          const rounded = Math.round(hv * 100) / 100;
          (hourlyByCat[cat] ||= []).push(rounded);
          allHourly.push(rounded);
        }
      }

      const isH1bActive = j.h1b_tier === "high_volume" || j.h1b_tier === "active";
      if (isH1bActive) h1bActivePostings++;

      if (j.visa_status === "sponsorship_explicitly_supported") {
        visaSupported++;
      } else if (j.visa_status === "explicitly_restricted") {
        visaRestricted++;
      } else {
        visaUnstated++;
        if (isH1bActive) unstatedActiveH1b++;
      }
    }

    const compByCat = {};
    for (const [cat, vals] of Object.entries(hourlyByCat).sort((a, b) => b[1].length - a[1].length)) {
      if (vals.length >= 1) compByCat[cat] = summarizePay(vals);
    }

    const topCompanies = Object.entries(companyCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([comp, cnt]) => {
        const tier = companyH1b[comp] || null;
        return {
          company: comp,
          count: cnt,
          h1b_tier: tier,
          h1b_label: tier && H1B_META[tier] ? H1B_META[tier].short_label : null,
        };
      });

    const topSkills = Object.entries(skillCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([skill, count]) => ({ skill, count }));

    return jsonResponse(
      {
        generated_at: new Date().toISOString(),
        total_active: rows.length,
        freshness: { last_24h: fresh24h, last_7d: fresh7d, last_30d: fresh30d },
        role_categories: categoryCounts,
        degree_distribution: degreeCounts,
        season_distribution: seasonCounts,
        top_skills: topSkills,
        source_tiers: sourceTierCounts,
        compensation_overall: summarizePay(allHourly),
        compensation_by_category: compByCat,
        visa_and_h1b_landscape: {
          explicitly_supported: visaSupported,
          explicitly_restricted: visaRestricted,
          unstated: visaUnstated,
          unstated_with_active_h1b_history: unstatedActiveH1b,
          total_active_h1b_company_postings: h1bActivePostings,
        },
        top_companies: topCompanies,
      },
      200,
      300
    );
  }

  if (path === "/internships" && request.method === "GET") {
    const params = url.searchParams;
    const offset = Math.max(0, Number(params.get("offset") || 0));
    const limit = Math.min(100, Math.max(1, Number(params.get("limit") || 24)));
    const sortBy = params.get("sort_by") || "latest";

    const { whereSql, binds } = buildFilterWhere(params);

    const countRow = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM internship ${whereSql}`)
      .bind(...binds)
      .first();
    const total = Number(countRow?.cnt || 0);

    let orderSql = "ORDER BY first_seen_at DESC, id DESC";
    if (sortBy === "posted_at") {
      orderSql = "ORDER BY CASE WHEN posted_at IS NOT NULL THEN 0 ELSE 1 END ASC, posted_at DESC, first_seen_at DESC";
    } else if (sortBy === "highest_salary") {
      orderSql = `ORDER BY CASE WHEN salary_max IS NOT NULL THEN 0 ELSE 1 END ASC,
        CASE salary_period
          WHEN 'hour' THEN salary_max
          WHEN 'month' THEN salary_max / 160.0
          WHEN 'year' THEN salary_max / 2080.0
          ELSE 0.0
        END DESC, first_seen_at DESC`;
    } else if (sortBy === "official_first") {
      orderSql = `ORDER BY CASE source_type
        WHEN 'official_api' THEN 1
        WHEN 'public_ats' THEN 2
        WHEN 'official_portal' THEN 3
        ELSE 4 END ASC, first_seen_at DESC, id DESC`;
    }

    const { results } = await db
      .prepare(`SELECT * FROM internship ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
      .bind(...binds, limit, offset)
      .all();

    return jsonResponse(
      {
        items: (results || []).map(serializeInternship),
        total,
      },
      200,
      60
    );
  }

  if (path === "/rss" && request.method === "GET") {
    const params = url.searchParams;
    const isZh = (params.get("lang") || "").toLowerCase() === "zh";
    const limit = Math.min(100, Math.max(1, Number(params.get("limit") || 50)));
    const { whereSql, binds } = buildFilterWhere(params);

    const { results } = await db
      .prepare(
        `SELECT * FROM internship ${whereSql} ORDER BY COALESCE(posted_at, first_seen_at) DESC, id DESC LIMIT ?`
      )
      .bind(...binds, limit)
      .all();

    const filterParts = [];
    if (params.get("role_category")) filterParts.push(params.get("role_category").toUpperCase());
    if (params.get("term")) filterParts.push(params.get("term").replace(/_/g, " "));
    if (params.get("degree_level")) filterParts.push((isZh ? DEGREE_DISPLAY_LABELS_ZH : DEGREE_DISPLAY_LABELS)[params.get("degree_level")] || params.get("degree_level"));
    if (params.get("skill")) filterParts.push(`${isZh ? "技能" : "Skill"}: ${params.get("skill")}`);
    if (parseBool(params.get("exclude_restricted")) || params.get("visa_status") === "open_to_international") {
      filterParts.push(isZh ? "国际生友好" : "F-1 Friendly");
    }
    if (params.get("region")) filterParts.push(params.get("region").replace(/_/g, " ").toUpperCase());
    if (params.get("location")) filterParts.push(params.get("location"));
    if (params.get("min_hourly")) filterParts.push(`$${params.get("min_hourly")}+/${isZh ? "小时" : "hr"}`);
    else if (parseBool(params.get("high_salary"))) filterParts.push(isZh ? "已披露薪资" : "Verified Pay");

    let feedTitle = isZh ? `${SITE_NAME} 实习雷达 — 已核验北美科技实习` : `${SITE_NAME} — Verified Tech Internships`;
    if (filterParts.length) feedTitle += ` (${filterParts.join(" · ")})`;

    const nowRfc = new Date().toUTCString();
    const itemsXml = (results || [])
      .map((job) => {
        const tsStr = job.posted_at || job.first_seen_at;
        const pubDate = tsStr ? new Date(tsStr.endsWith("Z") || tsStr.includes("+") ? tsStr : `${tsStr}Z`).toUTCString() : nowRfc;
        const h1b = job.h1b_tier && H1B_META[job.h1b_tier] ? H1B_META[job.h1b_tier] : null;
        const roleOut = isZh ? job.role_zh || job.role : job.role;
        const locOut = isZh ? job.location_zh || job.location : job.location;
        const degMap = isZh ? DEGREE_DISPLAY_LABELS_ZH : DEGREE_DISPLAY_LABELS;
        const desc = isZh
          ? [
              `公司: ${job.company}`,
              `职位: ${roleOut}`,
              `地点: ${locOut}`,
              `类型: ${job.job_type}`,
            ]
          : [
              `Company: ${job.company}`,
              `Role: ${job.role}`,
              `Location: ${job.location}`,
              `Type: ${job.job_type}`,
            ];
        if (job.degree_level) desc.push(`${isZh ? "学历" : "Degree"}: ${degMap[job.degree_level] || job.degree_level}`);
        if (job.salary) desc.push(`${isZh ? "薪资" : "Pay"}: ${job.salary}`);
        if (job.required_skills) desc.push(`${isZh ? "技术栈" : "Skills"}: ${job.required_skills}`);
        desc.push(`${isZh ? "签证(JD)" : "Work Auth (JD)"}: ${job.visa_status}`);
        if (h1b) desc.push(`${isZh ? "企业 H-1B 参考" : "Company H-1B Ref"}: ${h1b.label}`);
        desc.push(`${isZh ? "数据源" : "Source Tier"}: ${job.source_type}`);

        return `    <item>
      <title>${xmlEscape(`[${job.company}] ${roleOut} — ${locOut}`)}</title>
      <link>${xmlEscape(job.url)}</link>
      <guid isPermaLink="true">${xmlEscape(job.url)}</guid>
      <pubDate>${xmlEscape(pubDate)}</pubDate>
      <category>${xmlEscape(job.role_category || "internship")}</category>
      <description>${xmlEscape(desc.join(" | "))}</description>
    </item>`;
      })
      .join("\n");

    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xmlEscape(feedTitle)}</title>
    <link>${xmlEscape(SITE_URL)}</link>
    <description>${xmlEscape(isZh ? "来自 InternPing 实习雷达的可审计北美科技、AI/ML、量化与科研实习实时订阅源。" : "Auditable, evidence-backed North America Tech, AI/ML, Quant & Research internships from InternPing.")}</description>
    <language>${isZh ? "zh-cn" : "en-us"}</language>
    <lastBuildDate>${xmlEscape(nowRfc)}</lastBuildDate>
    <atom:link href="${xmlEscape(url.toString())}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;
    return new Response(rssXml, {
      status: 200,
      headers: corsHeaders({
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120",
      }),
    });
  }

  if (path === "/subscribe/preview" && request.method === "GET") {
    const lang = (url.searchParams.get("lang") || "en").toLowerCase() === "zh" ? "zh" : "en";
    const { results } = await db
      .prepare(
        `SELECT * FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
         ORDER BY first_seen_at DESC LIMIT 20`
      )
      .all();
    return new Response(generateDigestHtml(results || [], lang), {
      status: 200,
      headers: corsHeaders({
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=120, s-maxage=300",
      }),
    });
  }

  if (path === "/subscribe" && request.method === "POST") {
    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ detail: "Invalid JSON payload" }, 400);
    }
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || email.length > 254 || !/^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/.test(email)) {
      return jsonResponse({ detail: "Invalid email format" }, 400);
    }

    const nowIso = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO subscription (email, created_at, is_active) VALUES (?, ?, 1)
         ON CONFLICT(email) DO UPDATE SET is_active = 1`
      )
      .bind(email, nowIso)
      .run();

    const { results } = await db
      .prepare(
        `SELECT * FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
         ORDER BY first_seen_at DESC LIMIT 20`
      )
      .all();
    const latest20 = results || [];

    let emailSent = false;
    if (env.RESEND_API_KEY) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: env.RESEND_FROM || "InternPing <digest@internping.com>",
            to: [email],
            subject: "InternPing · Top 20 Verified Tech Internships",
            html: generateDigestHtml(latest20),
          }),
        });
        emailSent = res.ok;
      } catch {
        emailSent = false;
      }
    }

    const msg = emailSent
      ? `Subscribed! We've sent the top 20 verified internships to ${email}.`
      : `Subscribed (${email}) to the Monday Weekly Digest! You can also preview the top 20 roles right now.`;

    return jsonResponse({
      status: "success",
      message: msg,
      email,
      email_sent: emailSent,
      count: latest20.length,
    });
  }

  const reportMatch = path.match(/^\/internships\/(\d+)\/report-closed$/);
  if (reportMatch && request.method === "POST") {
    const internshipId = Number(reportMatch[1]);
    const job = await db.prepare("SELECT id, role, url, status FROM internship WHERE id = ?").bind(internshipId).first();
    if (!job) {
      return jsonResponse({ detail: "Internship posting not found" }, 404);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    const reason = String(body.reason || "no_longer_available").trim().slice(0, 120);
    const verifyLive = body.verify_live !== false;

    let verifiedState = "pending";
    let verifiedReason = "Queued for verification";
    if (verifyLive) {
      const [st, why] = await verifyUrlLivenessEdge(job.url);
      if (st === "confirmed_closed" || st === "still_active") {
        verifiedState = st;
        verifiedReason = why;
      }
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const clientHash = (await sha256Hex(`${clientIp}:${internshipId}`)).slice(0, 16);
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO closedreport (internship_id, url, reason, client_hash, verified_status, reported_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(internshipId, job.url, reason, clientHash, verifiedState, nowIso)
      .run();

    const cntRow = await db
      .prepare("SELECT COUNT(DISTINCT client_hash) AS cnt FROM closedreport WHERE internship_id = ?")
      .bind(internshipId)
      .first();
    const distinctReports = Number(cntRow?.cnt || 0);

    let closedInDb = false;
    if (verifiedState === "confirmed_closed" || distinctReports >= 3) {
      await db
        .prepare(
          `UPDATE internship
           SET status = 'closed', last_verified_at = ?, status_authority = COALESCE(?, status_authority)
           WHERE id = ?`
        )
        .bind(nowIso, verifiedState === "confirmed_closed" ? "public_ats" : null, internshipId)
        .run();
      closedInDb = true;
    }

    const msg =
      verifiedState === "confirmed_closed"
        ? "Confirmed closed on employer site. Hidden from your view and marked closed."
        : verifiedState === "still_active"
        ? "Thanks for reporting! Automated check saw the page still responding; hidden locally for you."
        : "Thanks for reporting! Hidden from your view and queued for our next link-health check.";

    return jsonResponse({
      status: "reported",
      internship_id: internshipId,
      verified_state: verifiedState,
      verified_reason: verifiedReason,
      closed_in_db: closedInDb,
      persisted: true,
      message: msg,
    });
  }

  return jsonResponse({ detail: "Not Found" }, 404);
}

async function handleSitemap(env) {
  const db = env.DB;
  let lastMod = new Date().toISOString().slice(0, 10);
  let topCompanies = [];
  try {
    const metaRow = await db
      .prepare("SELECT MAX(COALESCE(last_verified_at, first_seen_at)) AS latest FROM internship WHERE status = 'active'")
      .first();
    if (metaRow?.latest) {
      lastMod = String(metaRow.latest).slice(0, 10);
    }
    const compRes = await db
      .prepare(
        `SELECT company, COUNT(*) AS cnt
         FROM internship
         WHERE status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')
         GROUP BY company
         HAVING cnt >= 3
         ORDER BY cnt DESC
         LIMIT 25`
      )
      .all();
    topCompanies = (compRes?.results || []).map((r) => r.company).filter(Boolean);
  } catch {
    // fallback gracefully with default lastMod
  }

  const staticEntries = [
    { loc: `${SITE_URL}/`, priority: "1.0", changefreq: "daily", bilingual: true },
    { loc: `${SITE_URL}/?lang=zh`, priority: "0.95", changefreq: "daily", bilingual: true },
    { loc: `${SITE_URL}/?cat=ai_ml`, priority: "0.85", changefreq: "daily" },
    { loc: `${SITE_URL}/?cat=software_engineering`, priority: "0.85", changefreq: "daily" },
    { loc: `${SITE_URL}/?cat=data_analytics`, priority: "0.80", changefreq: "daily" },
    { loc: `${SITE_URL}/?cat=research`, priority: "0.80", changefreq: "daily" },
    { loc: `${SITE_URL}/?term=summer_2027`, priority: "0.85", changefreq: "daily" },
    { loc: `${SITE_URL}/?term=winter_spring_2027`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?visa=open_to_international`, priority: "0.85", changefreq: "daily" },
    { loc: `${SITE_URL}/?h1b=active`, priority: "0.85", changefreq: "daily" },
    { loc: `${SITE_URL}/?sal=1`, priority: "0.80", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=San+Francisco`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=New+York`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=Seattle`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=Boston`, priority: "0.70", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=Remote`, priority: "0.80", changefreq: "daily" },
    { loc: `${SITE_URL}/?location=Canada`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?degree=bachelors`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?degree=masters`, priority: "0.75", changefreq: "daily" },
    { loc: `${SITE_URL}/?degree=phd`, priority: "0.75", changefreq: "daily" },
  ];

  const companyEntries = topCompanies.map((c) => ({
    loc: `${SITE_URL}/?company=${encodeURIComponent(c)}`,
    priority: "0.70",
    changefreq: "daily",
  }));

  const urlsXml = [...staticEntries, ...companyEntries]
    .map((entry) => {
      const hreflang = entry.bilingual
        ? `\n    <xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/" />\n    <xhtml:link rel="alternate" hreflang="zh-Hans" href="${SITE_URL}/?lang=zh" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/" />`
        : "";
      return `  <url>\n    <loc>${xmlEscape(entry.loc)}</loc>\n    <lastmod>${xmlEscape(lastMod)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>${hreflang}\n  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlsXml}
</urlset>
`;
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800, s-maxage=3600",
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Canonicalize www.internping.com -> https://internping.com
    if (url.hostname === "www.internping.com") {
      url.hostname = "internping.com";
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname === "/sitemap.xml" && request.method === "GET") {
      return handleSitemap(env);
    }

    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      return handleApi(request, env, url);
    }

    // Delegate static assets & SPA routing to Workers Static Assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
