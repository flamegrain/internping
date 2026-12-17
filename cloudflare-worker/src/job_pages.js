/**
 * InternPing (实习雷达) — Edge SSR Individual Job Detail Pages (`/jobs/:id`)
 *
 * Unlocks Google Jobs rich cards (`@type: JobPosting`) and long-tail organic SEO
 * across all ~1,500+ verified active internships with:
 *   - 0.000 CLS static HTML + explicit dimensions + inline Warm Editorial CSS
 *   - Full bilingual support (`?lang=zh`) with reciprocal `hreflang` & canonical tags
 *   - 1-hour Cloudflare Edge Cache (`caches.default`) -> 0 D1 reads on repeat hits
 *   - Primary-key lookup (`1 row_read`) + partial-index related jobs (`~6 rows_read`)
 */

import {
  withEdgeCache,
  getRelatedJobsByCompany,
  getRelatedJobsByCategory,
} from "./d1_optimizer.js";
import {
  SITE_URL,
  CF_BEACON_TOKEN,
  GA4_MEASUREMENT_ID,
  CATEGORY_CONFIGS,
  slugifyCompany,
  categoryToSlug,
} from "./seo_catalog.js";

export { GA4_MEASUREMENT_ID };

const CATEGORY_LABELS = {
  ai_ml: { en: "AI & Machine Learning", zh: "AI 与机器学习" },
  software_engineering: { en: "Software Engineering", zh: "软件工程 (SWE)" },
  data_analytics: { en: "Data Science & Analytics", zh: "数据科学与分析" },
  research: { en: "Research & Science", zh: "科研 / 研究实习" },
  other: { en: "Quant, Hardware & Product", zh: "量化 / 硬件 / 产品" },
  unclassified: { en: "Tech & Engineering", zh: "科技与工程" },
};

const DEGREE_LABELS = {
  underclassmen: { en: "Underclassmen (Fr/So)", zh: "大一 / 大二" },
  bachelors: { en: "Bachelor's (BS / BA)", zh: "本科" },
  masters: { en: "Master's (MS / MEng)", zh: "硕士" },
  phd: { en: "PhD / Doctoral", zh: "博士" },
  bs_ms: { en: "Bachelor's / Master's", zh: "本科 / 硕士" },
  ms_phd: { en: "Master's / PhD", zh: "硕士 / 博士" },
  bs_ms_phd: { en: "BS / MS / PhD", zh: "本 / 硕 / 博" },
};

const VISA_META = {
  sponsorship_explicitly_supported: {
    en: "Sponsorship Explicitly Supported",
    zh: "JD 明确支持签证赞助",
    badgeClass: "badge-green",
  },
  open_to_international: {
    en: "Open to F-1 / International",
    zh: "国际生可投 / 无美籍限制",
    badgeClass: "badge-green",
  },
  explicitly_restricted: {
    en: "US Citizen / Permanent Resident Required",
    zh: "限美籍 / 绿卡或明确不赞助",
    badgeClass: "badge-red",
  },
  not_specified: {
    en: "Work Authorization Not Specified in JD",
    zh: "JD 未提及签证条款",
    badgeClass: "badge-neutral",
  },
};

const H1B_META = {
  high_volume: {
    en: "USCIS H-1B History: High-Volume Sponsor (FY2020–FY2025)",
    zh: "USCIS H-1B 历史记录：高频赞助雇主（FY2020–FY2025）",
  },
  active: {
    en: "USCIS H-1B History: Active Sponsor (FY2020–FY2025)",
    zh: "USCIS H-1B 历史记录：活跃赞助雇主（FY2020–FY2025）",
  },
  rare_or_restricted: {
    en: "USCIS H-1B History: Rare / Restricted Filings",
    zh: "USCIS H-1B 历史记录：较少或受限",
  },
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

function formatSeason(term, isZh) {
  if (!term) return isZh ? "2027 / 2026 实习季" : "2027 / 2026 Season";
  const map = {
    summer_2027: { en: "Summer 2027", zh: "2027 暑期" },
    winter_spring_2027: { en: "Winter / Spring 2027", zh: "2027 冬/春季" },
    fall_2027: { en: "Fall 2027", zh: "2027 秋季" },
    summer_2026: { en: "Summer 2026", zh: "2026 暑期" },
    fall_2026: { en: "Fall 2026", zh: "2026 秋季" },
    year_round: { en: "Year-Round / Co-op", zh: "全年 / Co-op" },
  };
  return map[term]?.[isZh ? "zh" : "en"] || term.replace(/_/g, " ");
}

function normalizeLogoPath(rawLogo) {
  const s = String(rawLogo || "").trim();
  if (s.startsWith("/api/logo/")) return s;
  const m = s.match(/[?&]domain=([a-z0-9.-]+\.[a-z]{2,})/i);
  if (m) return `/api/logo/${m[1].toLowerCase()}`;
  return "";
}

const US_STATES_MAP = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA",
  colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO",
  montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH",
  oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC",
  "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
  "district of columbia": "DC",
};

const CA_PROVINCES_MAP = {
  ontario: "ON", quebec: "QC", québec: "QC", "british columbia": "BC", alberta: "AB",
  manitoba: "MB", saskatchewan: "SK", "nova scotia": "NS", "new brunswick": "NB",
};

const CITY_SHORTHAND_MAP = {
  nyc: { locality: "New York", state: "NY", country: "US" },
  "new york city": { locality: "New York", state: "NY", country: "US" },
  manhattan: { locality: "New York", state: "NY", country: "US" },
  brooklyn: { locality: "Brooklyn", state: "NY", country: "US" },
  sf: { locality: "San Francisco", state: "CA", country: "US" },
  "san francisco": { locality: "San Francisco", state: "CA", country: "US" },
  "south sf": { locality: "South San Francisco", state: "CA", country: "US" },
  "south san francisco": { locality: "South San Francisco", state: "CA", country: "US" },
  la: { locality: "Los Angeles", state: "CA", country: "US" },
  "los angeles": { locality: "Los Angeles", state: "CA", country: "US" },
  "san jose": { locality: "San Jose", state: "CA", country: "US" },
  "palo alto": { locality: "Palo Alto", state: "CA", country: "US" },
  "mountain view": { locality: "Mountain View", state: "CA", country: "US" },
  "menlo park": { locality: "Menlo Park", state: "CA", country: "US" },
  cupertino: { locality: "Cupertino", state: "CA", country: "US" },
  "santa clara": { locality: "Santa Clara", state: "CA", country: "US" },
  sunnyvale: { locality: "Sunnyvale", state: "CA", country: "US" },
  seattle: { locality: "Seattle", state: "WA", country: "US" },
  bellevue: { locality: "Bellevue", state: "WA", country: "US" },
  redmond: { locality: "Redmond", state: "WA", country: "US" },
  boston: { locality: "Boston", state: "MA", country: "US" },
  chicago: { locality: "Chicago", state: "IL", country: "US" },
  austin: { locality: "Austin", state: "TX", country: "US" },
  dallas: { locality: "Dallas", state: "TX", country: "US" },
  houston: { locality: "Houston", state: "TX", country: "US" },
  atlanta: { locality: "Atlanta", state: "GA", country: "US" },
  denver: { locality: "Denver", state: "CO", country: "US" },
  miami: { locality: "Miami", state: "FL", country: "US" },
  "washington dc": { locality: "Washington", state: "DC", country: "US" },
  dc: { locality: "Washington", state: "DC", country: "US" },
  toronto: { locality: "Toronto", state: "ON", country: "CA" },
  waterloo: { locality: "Waterloo", state: "ON", country: "CA" },
  ottawa: { locality: "Ottawa", state: "ON", country: "CA" },
  vancouver: { locality: "Vancouver", state: "BC", country: "CA" },
  montreal: { locality: "Montreal", state: "QC", country: "CA" },
  montréal: { locality: "Montreal", state: "QC", country: "CA" },
  calgary: { locality: "Calgary", state: "AB", country: "CA" },
  belgrade: { locality: "Belgrade", state: "Central Serbia", country: "RS" },
  basel: { locality: "Basel", state: "Basel-Stadt", country: "CH" },
  bogota: { locality: "Bogotá", state: "Bogotá D.C.", country: "CO" },
  "bogotá": { locality: "Bogotá", state: "Bogotá D.C.", country: "CO" },
};

const UK_SCOTLAND_CITIES = new Set(["edinburgh", "glasgow", "aberdeen", "dundee"]);
const UK_ENGLAND_CITIES = new Set([
  "london", "cambridge", "oxford", "bristol", "manchester", "greater manchester",
  "birmingham", "leeds", "liverpool", "newcastle", "newcastle upon tyne", "reading",
  "darlington", "worcester", "maidenhead", "witney", "basildon", "sheffield", "bath",
  "york", "brighton", "southampton", "guildford", "milton keynes",
]);

function isPureRemoteText(str) {
  const s = String(str || "").trim();
  return /^(?:(?:remote|virtual)(?:\s+(?:in\s+)?(?:usa?|united states|canada|north america|uk|global))?|(?:usa?|united states|canada)\s*[-,]\s*(?:remote|virtual)(?:\s+in\s+(?:usa?|canada))?|(?:remote|virtual)\s*[-,]\s*(?:usa?|united states|canada))$/i.test(
    s
  );
}

function parseLocationForSchema(locRaw, region) {
  const loc = String(locRaw || "United States").trim();
  const segments = loc.split(/[;|]/).map((s) => s.trim()).filter(Boolean);
  const isRemote = /\b(remote|virtual)\b/i.test(loc);
  const isPureRemote = segments.length > 0 && segments.every((seg) => isPureRemoteText(seg));

  const countryDefault =
    region === "canada" || /\b(canada|toronto|waterloo|vancouver|montreal|ottawa|calgary|ontario|quebec)\b/i.test(loc)
      ? "CA"
      : /\b(united kingdom|uk|london)\b/i.test(loc)
      ? "GB"
      : "US";

  if (isPureRemote) {
    return { place: null, isRemote: true, isPureRemote: true, country: countryDefault };
  }

  // Pick the first non-remote segment (e.g. "Remote; SF" -> "SF")
  const primary = segments.find((s) => !isPureRemoteText(s)) || segments[0] || "United States";
  let locality = primary;
  let state = "";
  let country = countryDefault;

  // 1. Direct city shorthand match ("NYC", "SF", "South SF", "LA", "Toronto", "San Jose")
  const directCity = CITY_SHORTHAND_MAP[primary.toLowerCase()];
  if (directCity) {
    locality = directCity.locality;
    state = directCity.state;
    country = directCity.country;
  } else if (primary.includes(" - ")) {
    // 2. "State - City" or "Country - City" pattern (e.g. "California - San Francisco", "Colombia - Bogota")
    const [left, right] = primary.split(/\s+-\s+/).map((p) => p.trim());
    const leftLower = (left || "").toLowerCase();
    const rightLower = (right || "").toLowerCase();
    if (US_STATES_MAP[leftLower]) {
      locality = right || left;
      state = US_STATES_MAP[leftLower];
      country = "US";
    } else if (CA_PROVINCES_MAP[leftLower]) {
      locality = right || left;
      state = CA_PROVINCES_MAP[leftLower];
      country = "CA";
    } else if (CITY_SHORTHAND_MAP[rightLower]) {
      locality = CITY_SHORTHAND_MAP[rightLower].locality;
      state = CITY_SHORTHAND_MAP[rightLower].state;
      country = CITY_SHORTHAND_MAP[rightLower].country;
    } else {
      locality = primary;
      state = "";
    }
  } else {
    // 3. Standard comma-separated format ("City, ST", "City, Province, Canada", "Ontario, Canada", "North Carolina")
    const parts = primary.split(",").map((p) => p.trim()).filter(Boolean);
    locality = parts[0] || "United States";
    state = parts.length >= 2 ? parts[1] : "";

    const firstLower = locality.toLowerCase();
    const secondLower = state.toLowerCase();

    if (parts.length === 1) {
      if (US_STATES_MAP[firstLower]) {
        state = US_STATES_MAP[firstLower];
        country = "US";
      } else if (CA_PROVINCES_MAP[firstLower]) {
        state = CA_PROVINCES_MAP[firstLower];
        country = "CA";
      }
    } else if (/^canada$/i.test(secondLower)) {
      country = "CA";
      if (CA_PROVINCES_MAP[firstLower]) {
        state = CA_PROVINCES_MAP[firstLower];
      } else if (CITY_SHORTHAND_MAP[firstLower]) {
        locality = CITY_SHORTHAND_MAP[firstLower].locality;
        state = CITY_SHORTHAND_MAP[firstLower].state;
      } else {
        state = "";
      }
    } else if (/^(usa?|united states)$/i.test(secondLower)) {
      country = "US";
      if (US_STATES_MAP[firstLower]) {
        state = US_STATES_MAP[firstLower];
      } else if (CITY_SHORTHAND_MAP[firstLower]) {
        locality = CITY_SHORTHAND_MAP[firstLower].locality;
        state = CITY_SHORTHAND_MAP[firstLower].state;
      } else {
        state = "";
      }
    } else if (US_STATES_MAP[secondLower]) {
      state = US_STATES_MAP[secondLower];
      country = "US";
    } else if (CA_PROVINCES_MAP[secondLower]) {
      state = CA_PROVINCES_MAP[secondLower];
      country = "CA";
    } else if (/^uk$/i.test(secondLower) || /united kingdom/i.test(secondLower)) {
      country = "GB";
      if (UK_SCOTLAND_CITIES.has(firstLower)) state = "Scotland";
      else if (UK_ENGLAND_CITIES.has(firstLower)) state = "England";
      else state = "";
    }
  }

  const place = {
    "@type": "Place",
    address: {
      "@type": "PostalAddress",
      addressLocality: locality,
      ...(state && state.length <= 50 ? { addressRegion: state } : {}),
      addressCountry: country,
    },
  };
  return { place, isRemote, isPureRemote: false, country };
}

function extractDomainFromLogo(rawLogo) {
  const p = normalizeLogoPath(rawLogo);
  const m = p.match(/^\/api\/logo\/([a-z0-9.-]+\.[a-z]{2,})$/i);
  return m ? m[1].toLowerCase() : "";
}

function buildJobPostingJsonLd(job, canonicalUrl) {
  const datePosted = String(job.posted_at || job.first_seen_at || new Date().toISOString()).slice(0, 10);
  const baseDateMs = Math.max(
    Date.parse(job.last_verified_at || job.first_seen_at || new Date().toISOString()) || Date.now(),
    Date.parse(datePosted) || Date.now()
  );
  let validThrough = job.deadline
    ? String(job.deadline).slice(0, 10)
    : new Date(baseDateMs + 60 * 86400 * 1000).toISOString().slice(0, 10);
  if (validThrough < datePosted) {
    validThrough = new Date(baseDateMs + 45 * 86400 * 1000).toISOString().slice(0, 10);
  }

  const logoPath = normalizeLogoPath(job.logo_url);
  const companyDomain = extractDomainFromLogo(job.logo_url);
  const { place, isRemote, country } = parseLocationForSchema(job.location, job.region);
  const catSlug = categoryToSlug(job.role_category, job);
  const catCfg = CATEGORY_CONFIGS[catSlug];

  const descBullets = [
    job.season_term ? `<li><strong>Season / Term:</strong> ${esc(formatSeason(job.season_term, false))}</li>` : "",
    job.degree_level && DEGREE_LABELS[job.degree_level]
      ? `<li><strong>Degree Eligibility:</strong> ${esc(DEGREE_LABELS[job.degree_level].en)}</li>`
      : "",
    job.salary ? `<li><strong>Disclosed Compensation:</strong> ${esc(job.salary)}</li>` : "",
    job.required_skills ? `<li><strong>Key Skills:</strong> ${esc(job.required_skills)}</li>` : "",
    job.visa_evidence ? `<li><strong>Work Authorization Note from JD:</strong> &ldquo;${esc(job.visa_evidence)}&rdquo;</li>` : "",
  ].filter(Boolean);

  const descriptionHtml = [
    `<p>${esc(job.company)} is hiring for <strong>${esc(job.role)}</strong> in ${esc(job.location || "North America")}.</p>`,
    job.summary ? `<p>${esc(job.summary)}</p>` : "",
    descBullets.length ? `<ul>${descBullets.join("")}</ul>` : "",
    `<p>Verified daily by InternPing directly from the employer&apos;s official ATS / career feed.</p>`,
  ]
    .filter(Boolean)
    .join("");

  const posting = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.role,
    description: descriptionHtml,
    identifier: {
      "@type": "PropertyValue",
      name: "InternPing",
      value: String(job.id),
    },
    datePosted,
    validThrough,
    employmentType: "INTERN",
    directApply: false,
    url: canonicalUrl,
    hiringOrganization: {
      "@type": "Organization",
      name: job.company,
      ...(companyDomain ? { sameAs: `https://${companyDomain}` } : {}),
      ...(logoPath ? { logo: `${SITE_URL}${logoPath}` } : {}),
    },
    ...(place ? { jobLocation: place } : {}),
    ...(catCfg ? { occupationalCategory: catCfg.shortEn } : {}),
    ...(job.industry ? { industry: job.industry } : {}),
    ...(job.required_skills ? { skills: job.required_skills } : {}),
  };

  if (isRemote) {
    posting.jobLocationType = "TELECOMMUTE";
    posting.applicantLocationRequirements = {
      "@type": "Country",
      name: country === "CA" ? "Canada" : country === "GB" ? "United Kingdom" : "United States",
    };
  }

  const sMin = Number(job.salary_min);
  const sMax = Number(job.salary_max);
  if ((Number.isFinite(sMin) && sMin > 0) || (Number.isFinite(sMax) && sMax > 0)) {
    const unitMap = { hour: "HOUR", month: "MONTH", year: "YEAR", week: "WEEK" };
    const unitText = unitMap[String(job.salary_period || "hour").toLowerCase()] || "HOUR";
    posting.baseSalary = {
      "@type": "MonetaryAmount",
      currency: job.currency || (country === "CA" ? "CAD" : "USD"),
      value: {
        "@type": "QuantitativeValue",
        ...(Number.isFinite(sMin) && sMin > 0 ? { minValue: sMin } : {}),
        ...(Number.isFinite(sMax) && sMax > 0 ? { maxValue: sMax } : {}),
        unitText,
      },
    };
  }

  return posting;
}

function buildBreadcrumbJsonLd(job, isZh, canonicalUrl) {
  const catSlug = categoryToSlug(job.role_category, job);
  const catCfg = CATEGORY_CONFIGS[catSlug];
  const catLabel = catCfg ? (isZh ? catCfg.shortZh : catCfg.shortEn) : "Internships";
  const coSlug = slugifyCompany(job.company);
  const q = isZh ? "?lang=zh" : "";
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: isZh ? "InternPing 实习雷达" : "InternPing",
        item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: catLabel,
        item: `${SITE_URL}/categories/${catSlug}${q}`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: job.company,
        item: `${SITE_URL}/companies/${coSlug}${q}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: isZh && job.role_zh ? job.role_zh : job.role,
        item: canonicalUrl,
      },
    ],
  };
}

function renderGa4Snippet() {
  if (!GA4_MEASUREMENT_ID) return "";
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA4_MEASUREMENT_ID}');</script>`;
}

function renderJobHtml(job, relatedJobs, isZh) {
  const enUrl = `${SITE_URL}/jobs/${job.id}`;
  const zhUrl = `${SITE_URL}/jobs/${job.id}?lang=zh`;
  const canonicalUrl = isZh ? zhUrl : enUrl;

  const displayRole = isZh && job.role_zh ? job.role_zh : job.role;
  const displayLoc = isZh && job.location_zh ? job.location_zh : job.location || "North America";
  const catKey = job.role_category || "unclassified";
  const catSlug = categoryToSlug(catKey, job);
  const coSlug = slugifyCompany(job.company);
  const langQ = isZh ? "?lang=zh" : "";
  const catLabel = CATEGORY_CONFIGS[catSlug]?.[isZh ? "shortZh" : "shortEn"] || CATEGORY_LABELS[catKey]?.[isZh ? "zh" : "en"] || catKey;
  const degLabel = job.degree_level && DEGREE_LABELS[job.degree_level] ? DEGREE_LABELS[job.degree_level][isZh ? "zh" : "en"] : null;
  const seasonLabel = formatSeason(job.season_term, isZh);
  const visaInfo = VISA_META[job.visa_status] || VISA_META.not_specified;
  const visaQuote = isZh && job.visa_evidence_zh ? job.visa_evidence_zh : job.visa_evidence;
  const degreeQuote = isZh && job.degree_evidence_zh ? job.degree_evidence_zh : job.degree_evidence;
  const h1bInfo = job.h1b_tier ? H1B_META[job.h1b_tier] : null;
  const logoPath = normalizeLogoPath(job.logo_url);
  const initials = String(job.company || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  const isClosed = job.status && job.status !== "active";
  const verifiedDate = String(job.last_verified_at || job.first_seen_at || "").slice(0, 10);

  const pageTitle = isZh
    ? `${job.company} — ${displayRole}（${displayLoc}）| InternPing 实习雷达`
    : `${displayRole} at ${job.company} (${displayLoc}) — InternPing`;

  const metaDesc = isZh
    ? `${job.company} ${displayRole} 实习岗位详情：地点 ${displayLoc}${job.salary ? `，披露薪资 ${job.salary}` : ""}，${visaInfo.zh}。每日直连官方 ATS 核验，无广告、免登录直投。`
    : `Apply to ${displayRole} at ${job.company} in ${displayLoc}${job.salary ? ` (${job.salary})` : ""}. ${visaInfo.en}. Verified directly from official ATS on InternPing — zero ads, zero login walls.`;

  const skills = String(job.required_skills || "")
    .split(/[,;|]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);

  const jobPostingJson = !isClosed ? buildJobPostingJsonLd(job, enUrl) : null;
  const breadcrumbJson = buildBreadcrumbJsonLd(job, isZh, canonicalUrl);

  const relatedHtml = relatedJobs.length
    ? `<section class="card" style="margin-top:20px">
        <div class="section-label">${isZh ? "更多相关核验在招岗位" : "More Verified Open Internships"}</div>
        <div class="related-grid">
          ${relatedJobs
            .map((r) => {
              const rRole = isZh && r.role_zh ? r.role_zh : r.role;
              const rLoc = isZh && r.location_zh ? r.location_zh : r.location || "North America";
              const rHref = `/jobs/${r.id}${isZh ? "?lang=zh" : ""}`;
              return `<a class="related-item" href="${rHref}">
                <div class="related-co">${esc(r.company)}</div>
                <div class="related-role">${esc(rRole)}</div>
                <div class="related-meta">${esc(rLoc)}${r.salary ? ` · ${esc(r.salary)}` : ""}</div>
              </a>`;
            })
            .join("")}
        </div>
      </section>`
    : "";

  return `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="/radar-favicon.svg" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(metaDesc)}" />
  <meta name="robots" content="${isClosed ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1"}" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="en" href="${esc(enUrl)}" />
  <link rel="alternate" hreflang="zh-Hans" href="${esc(zhUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${esc(enUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="InternPing · 实习雷达" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:title" content="${esc(pageTitle)}" />
  <meta property="og:description" content="${esc(metaDesc)}" />
  <meta property="og:image" content="${SITE_URL}/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(pageTitle)}" />
  <meta name="twitter:description" content="${esc(metaDesc)}" />
  <meta name="twitter:image" content="${SITE_URL}/og-image.png" />
  ${jobPostingJson ? `<script type="application/ld+json">${safeJsonLd(jobPostingJson)}</script>` : ""}
  <script type="application/ld+json">${safeJsonLd(breadcrumbJson)}</script>
  ${renderGa4Snippet()}
  <style>
    :root { --bg:#FAF9F6; --surface:#FFFFFF; --subtle:#F5F3EE; --border:#E7E5E0; --ink:#1C1917; --muted:#57534E; --dim:#78716C; --accent:#C2410C; --accent-h:#9A3412; --green-bg:#ECFDF5; --green-ink:#065F46; --red-bg:#FEF2F2; --red-ink:#991B1B; }
    @media (prefers-color-scheme: dark) {
      :root { --bg:#161514; --surface:#1F1E1C; --subtle:#282623; --border:#322F2B; --ink:#F5F3EE; --muted:#D6D3CD; --dim:#A8A29E; --accent:#EA580C; --accent-h:#C2410C; --green-bg:#06281E; --green-ink:#6EE7B7; --red-bg:#2E1212; --red-ink:#FCA5A5; }
    }
    * { box-sizing: border-box; }
    body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Inter","SF Pro Text","Segoe UI",Roboto,sans-serif; line-height:1.55; -webkit-font-smoothing:antialiased; }
    a { color:inherit; text-decoration:none; }
    .topbar { border-bottom:1px solid var(--border); background:var(--surface); position:sticky; top:0; z-index:20; }
    .topbar-inner { max-width:920px; margin:0 auto; padding:12px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .brand { display:inline-flex; align-items:center; gap:9px; font-weight:700; font-size:15px; letter-spacing:-0.02em; }
    .nav-actions { display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; }
    .pill-btn { padding:6px 11px; border-radius:9px; border:1px solid var(--border); background:var(--subtle); color:var(--muted); }
    .pill-btn:hover { border-color:var(--dim); color:var(--ink); }
    .wrap { max-width:920px; margin:0 auto; padding:22px 18px 56px; }
    .crumbs { font-size:12px; color:var(--dim); margin-bottom:16px; display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .crumbs a:hover { color:var(--accent); text-decoration:underline; }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:24px; }
    .hero-row { display:flex; align-items:flex-start; gap:16px; }
    .logo-box { width:52px; height:52px; border-radius:12px; border:1px solid var(--border); background:#FFF; display:flex; align-items:center; justify-content:center; flex-shrink:0; padding:6px; position:relative; overflow:hidden; font-family:ui-monospace,SFMono-Regular,monospace; font-weight:700; font-size:14px; color:#57534E; }
    .logo-box img { width:100%; height:100%; object-fit:contain; position:relative; z-index:1; }
    .co-name { font-size:14px; font-weight:600; color:var(--accent); margin-bottom:4px; display:inline-block; }
    .co-name:hover { text-decoration:underline; }
    h1 { margin:0 0 8px; font-size:24px; line-height:1.25; letter-spacing:-0.02em; }
    .sub-role { font-size:13px; color:var(--dim); margin-bottom:12px; }
    .meta-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .chip { font-size:12px; font-weight:500; padding:5px 10px; border-radius:8px; background:var(--subtle); border:1px solid var(--border); color:var(--muted); }
    .badge-green { background:var(--green-bg); color:var(--green-ink); border-color:transparent; font-weight:600; }
    .badge-red { background:var(--red-bg); color:var(--red-ink); border-color:transparent; font-weight:600; }
    .badge-neutral { background:var(--subtle); color:var(--muted); }
    .cta-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:22px; padding-top:18px; border-top:1px solid var(--border); align-items:center; }
    .btn-primary { display:inline-flex; align-items:center; gap:7px; padding:11px 20px; border-radius:11px; background:var(--accent); color:#FFF; font-weight:700; font-size:14px; }
    .btn-primary:hover { background:var(--accent-h); }
    .btn-secondary { display:inline-flex; align-items:center; gap:6px; padding:10px 15px; border-radius:11px; border:1px solid var(--border); background:var(--subtle); color:var(--ink); font-weight:600; font-size:13px; }
    .btn-secondary:hover { border-color:var(--dim); }
    .section-label { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:var(--dim); margin-bottom:10px; }
    .facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; margin-top:18px; }
    .fact { background:var(--subtle); border:1px solid var(--border); border-radius:12px; padding:12px 14px; }
    .fact-k { font-size:11px; color:var(--dim); font-weight:600; margin-bottom:4px; }
    .fact-v { font-size:14px; font-weight:600; color:var(--ink); }
    .quote-box { margin-top:16px; padding:14px 16px; border-radius:12px; background:var(--subtle); border-left:3px solid var(--accent); font-size:13px; color:var(--muted); }
    .quote-box strong { color:var(--ink); display:block; margin-bottom:4px; font-size:12px; }
    .disclaimer { font-size:11px; color:var(--dim); margin-top:6px; }
    .closed-banner { margin-bottom:16px; padding:12px 16px; border-radius:12px; background:var(--red-bg); color:var(--red-ink); font-size:13px; font-weight:600; }
    .related-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:10px; }
    .related-item { display:block; padding:12px 14px; border-radius:12px; border:1px solid var(--border); background:var(--subtle); }
    .related-item:hover { border-color:var(--accent); }
    .related-co { font-size:11px; font-weight:700; color:var(--accent); }
    .related-role { font-size:13px; font-weight:600; color:var(--ink); margin:2px 0 4px; }
    .related-meta { font-size:11px; color:var(--dim); }
    footer { margin-top:28px; font-size:12px; color:var(--dim); text-align:center; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${isZh ? "/?lang=zh" : "/"}">
        <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#1C1917"/>
          <circle cx="16" cy="16" r="9.5" stroke="#FAF9F6" stroke-width="1.6" stroke-opacity="0.35"/>
          <circle cx="16" cy="16" r="5" stroke="#FAF9F6" stroke-width="1.6" stroke-opacity="0.7"/>
          <circle cx="16" cy="16" r="2.2" fill="#EA580C"/>
          <line x1="16" y1="16" x2="23" y2="9" stroke="#EA580C" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
        <span>InternPing · 实习雷达</span>
      </a>
      <div class="nav-actions">
        <a class="pill-btn" href="${isZh ? enUrl : zhUrl}">${isZh ? "EN" : "中文"}</a>
        <a class="pill-btn" href="${isZh ? "/?lang=zh" : "/"}">${isZh ? "← 返回全部岗位" : "← All Internships"}</a>
      </div>
    </div>
  </header>

  <main class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="${isZh ? "/?lang=zh" : "/"}">${isZh ? "首页" : "Home"}</a>
      <span>/</span>
      <a href="/categories/${esc(catSlug)}${langQ}">${esc(catLabel)}</a>
      <span>/</span>
      <a href="/companies/${esc(coSlug)}${langQ}">${esc(job.company)}</a>
    </nav>

    ${isClosed ? `<div class="closed-banner">${isZh ? "该岗位已在官方 ATS 标记为关闭或过期，以下为历史核验档案，建议浏览下方同公司或其他在招岗位。" : "This posting has been marked closed or expired on the employer ATS. Browse active openings below."}</div>` : ""}

    <article class="card">
      <div class="hero-row">
        <div class="logo-box">
          ${logoPath ? `<img src="${esc(logoPath)}" alt="${esc(job.company)} logo" width="40" height="40" onerror="this.remove()" />` : ""}
          <span style="position:absolute">${esc(initials)}</span>
        </div>
        <div style="min-width:0;flex:1">
          <a class="co-name" href="/companies/${esc(coSlug)}${langQ}">${esc(job.company)}</a>
          <h1>${esc(displayRole)}</h1>
          ${isZh && job.role_zh && job.role_zh !== job.role ? `<div class="sub-role">${esc(job.role)}</div>` : ""}
          <div class="meta-chips">
            <span class="chip">${esc(displayLoc)}</span>
            <span class="chip">${esc(seasonLabel)}</span>
            <span class="chip">${esc(catLabel)}</span>
            ${degLabel ? `<span class="chip">${esc(degLabel)}</span>` : ""}
            <span class="chip ${visaInfo.badgeClass}">${esc(visaInfo[isZh ? "zh" : "en"])}</span>
          </div>
        </div>
      </div>

      <div class="facts">
        <div class="fact">
          <div class="fact-k">${isZh ? "披露薪资" : "Disclosed Compensation"}</div>
          <div class="fact-v">${esc(job.salary || (isZh ? "JD 未披露" : "Not disclosed in JD"))}</div>
        </div>
        <div class="fact">
          <div class="fact-k">${isZh ? "最近核验日期" : "Last Verified"}</div>
          <div class="fact-v">${esc(verifiedDate || "Today")}</div>
        </div>
        <div class="fact">
          <div class="fact-k">${isZh ? "数据来源" : "Verification Source"}</div>
          <div class="fact-v">${esc(job.source_type === "official_verified" ? (isZh ? "官方 ATS 直连核验" : "Official Employer ATS") : (isZh ? "社区与直投链接交叉核验" : "Cross-Verified ATS Feed"))}</div>
        </div>
      </div>

      ${visaQuote ? `<div class="quote-box"><strong>${isZh ? "JD 签证条款原文摘录" : "Verbatim Work-Authorization Evidence from JD"}</strong>“${esc(visaQuote)}”</div>` : ""}
      ${degreeQuote ? `<div class="quote-box"><strong>${isZh ? "JD 学历要求摘录" : "Degree Eligibility Evidence"}</strong>“${esc(degreeQuote)}”</div>` : ""}
      ${h1bInfo ? `<div class="quote-box"><strong>${esc(h1bInfo[isZh ? "zh" : "en"])}</strong><div class="disclaimer">${isZh ? "仅反映该雇主历史 USCIS H-1B 申请趋势，不代表此具体实习岗位的签证担保承诺。" : "Company-level historical USCIS H-1B filing trend only — NOT a sponsorship guarantee for this specific internship posting."}</div></div>` : ""}

      ${skills.length ? `<div style="margin-top:18px"><div class="section-label">${isZh ? "核心技术栈与技能要求" : "Required Skills & Stack"}</div><div class="meta-chips">${skills.map((s) => `<a class="chip" rel="nofollow" href="/?skill=${encodeURIComponent(s)}${isZh ? "&lang=zh" : ""}">${esc(s)}</a>`).join("")}</div></div>` : ""}

      <div class="cta-row">
        <a id="apply-direct-btn" class="btn-primary" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">
          ${isZh ? "前往官方 ATS 直接投递 →" : "Apply Direct on Official ATS →"}
        </a>
        <a class="btn-secondary" href="/companies/${esc(coSlug)}${langQ}">
          ${isZh ? `查看 ${esc(job.company)} 全部在招岗位` : `All ${esc(job.company)} Internships`}
        </a>
        <a class="btn-secondary" href="/categories/${esc(catSlug)}${langQ}">
          ${isZh ? `更多 ${esc(catLabel)} 岗位` : `More ${esc(catLabel)}`}
        </a>
        <a class="btn-secondary" href="${isZh ? "/digest/latest?lang=zh" : "/digest/latest"}">
          ${isZh ? "本周实习周报" : "Weekly Digest"}
        </a>
      </div>
    </article>

    ${relatedHtml}

    <footer>
      InternPing · 实习雷达 — ${isZh ? "零广告、免登录、可审计的北美科技 / AI / 量化实习雷达" : "Zero ads, zero login walls — auditable North America Tech, AI & Quant internship radar."}
    </footer>
  </main>

  <script>
    (function(){
      var btn = document.getElementById('apply-direct-btn');
      if (btn) {
        btn.addEventListener('click', function() {
          try {
            var payload = JSON.stringify({
              event_name: 'apply_click',
              internship_id: ${Number(job.id)},
              company: ${JSON.stringify(job.company || "")},
              label: 'job_detail_ssr',
              page_path: location.pathname,
              lang: ${JSON.stringify(isZh ? "zh" : "en")}
            });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/events', new Blob([payload], { type: 'application/json' }));
            if (typeof window.gtag === 'function') window.gtag('event', 'apply_click', { company: ${JSON.stringify(job.company || "")}, internship_id: ${Number(job.id)}, source_page: 'job_detail' });
          } catch (e) {}
        });
      }
      try {
        var landingPayload = JSON.stringify({
          event_name: 'page_landing',
          internship_id: ${Number(job.id)},
          company: ${JSON.stringify(job.company || "")},
          label: document.referrer ? ('ref:' + new URL(document.referrer).hostname) : 'direct',
          page_path: location.pathname,
          lang: ${JSON.stringify(isZh ? "zh" : "en")}
        });
        if (navigator.sendBeacon) navigator.sendBeacon('/api/events', new Blob([landingPayload], { type: 'application/json' }));
      } catch (e) {}
    })();
  </script>
  <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CF_BEACON_TOKEN}"}'></script>
</body>
</html>`;
}

export async function handleJobDetailPage(request, env, url, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  // Canonicalize /job/:id -> /jobs/:id (301) and strip trailing slash
  const match = url.pathname.match(/^\/jobs?\/(\d+)\/?$/);
  if (!match) {
    return new Response("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  const jobId = Number(match[1]);
  const isZh = url.searchParams.get("lang") === "zh";
  if (url.pathname !== `/jobs/${jobId}`) {
    const target = `${SITE_URL}/jobs/${jobId}${isZh ? "?lang=zh" : ""}`;
    return Response.redirect(target, 301);
  }

  const compute = async () => {
    const db = env.DB;
    // 1 primary-key lookup (1 row_read!)
    const job = await db.prepare("SELECT * FROM internship WHERE id = ? LIMIT 1").bind(jobId).first();
    if (!job) {
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, follow"><title>Internship Closed / Expired — InternPing</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:48px 20px;text-align:center;background:#FAF9F6;color:#1C1917"><h1>Internship Closed or Expired</h1><p style="color:#57534E">This internship posting has closed on the employer ATS and was removed by InternPing&apos;s daily link verification.</p><p style="margin-top:20px"><a href="/" style="color:#C2410C;font-weight:700;text-decoration:none">Browse Active Internships →</a> &nbsp;·&nbsp; <a href="/categories" style="color:#57534E;text-decoration:none">Browse by Category</a></p></body></html>`,
        {
          status: 410,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=600, s-maxage=3600",
            "X-InternPing-SSR": "job-gone",
          },
        }
      );
    }

    // Fetch up to 6 related active internships from shared memory+edge caches
    // (filters out current jobId in JS so all job pages at the same company/category share 1 cache entry)
    let related = [];
    try {
      related = await getRelatedJobsByCompany(db, ctx, job.company, jobId, 6);
      if (related.length < 4 && job.role_category) {
        const sameCat = await getRelatedJobsByCategory(db, ctx, job.role_category, jobId, 6);
        const seenIds = new Set(related.map((x) => x.id));
        for (const r of sameCat) {
          if (!seenIds.has(r.id)) {
            related.push(r);
            seenIds.add(r.id);
            if (related.length >= 6) break;
          }
        }
      }
    } catch {
      related = [];
    }

    const html = renderJobHtml(job, related, isZh);
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=14400, stale-while-revalidate=86400",
        "X-InternPing-SSR": "job-detail",
      },
    });
  };

  return withEdgeCache(request, url, ctx, 14400, compute, {
    browserMaxAge: 600,
    swrSeconds: 86400,
    stripTrackingParams: true,
  });
}
