/**
 * InternPing (实习雷达) — Edge SSR Landing Pages for Categories & Core Companies
 *
 * Serves SEO-optimized, zero-CLS, bilingual Edge SSR landing pages:
 *   - /categories                 (Hub directory for SWE / AI / Quant / Data / Research)
 *   - /categories/:slug           (Standalone SSR landing pages: swe-intern, ai-intern, quant-intern, data-intern, research-intern)
 *   - /companies                  (Hub directory of top verified hiring employers)
 *   - /companies/:slug            (Standalone SSR landing pages for core flagship & active employers)
 *
 * Design & Architecture:
 *   - Warm Editorial Minimalism (90/8/2 stone / terracotta orange / emerald-red)
 *   - Complete server-rendered job tables linking directly to /jobs/:id (JobPosting leaf pages)
 *   - Schema.org JSON-LD @graph (CollectionPage + BreadcrumbList + ItemList + Organization)
 *   - Full bilingual (?lang=zh) with reciprocal hreflang & self-referencing canonical
 *   - 1-hour Cloudflare Edge Cache (caches.default) -> 0 D1 reads on repeat hits
 *   - Zero fabricated data: all counts, pay ranges, H-1B tiers, and visa badges come strictly from D1
 */

import {
  withEdgeCache,
  getAllCompanyStats,
  lookupCompanyStatsBySlug,
  getTopPeerCompanies,
  getCategorySummaries,
} from "./d1_optimizer.js";
import {
  SITE_URL,
  CF_BEACON_TOKEN,
  GA4_MEASUREMENT_ID,
  ACTIVE_WHERE,
  CATEGORY_CONFIGS,
  CATEGORY_ORDER,
  CATEGORY_SLUG_ALIASES,
  FLAGSHIP_COMPANIES,
  COMPANY_SLUG_ALIASES,
  slugifyCompany,
  categoryToSlug,
} from "./seo_catalog.js";

const H1B_META = {
  high_volume: {
    en: "USCIS H-1B: High-Volume Sponsor (FY2020–FY2025)",
    zh: "USCIS H-1B 历史：高频赞助雇主（FY2020–FY2025）",
    shortEn: "H-1B High-Volume",
    shortZh: "高频 H-1B 雇主",
  },
  active: {
    en: "USCIS H-1B: Active Sponsor (FY2020–FY2025)",
    zh: "USCIS H-1B 历史：活跃赞助雇主（FY2020–FY2025）",
    shortEn: "H-1B Active",
    shortZh: "活跃 H-1B 雇主",
  },
  rare_or_restricted: {
    en: "USCIS H-1B: Rare / Defense Restricted (FY2020–FY2025)",
    zh: "USCIS H-1B 历史：较少或国防受限（FY2020–FY2025）",
    shortEn: "H-1B Rare / Restricted",
    shortZh: "H-1B 较少/受限",
  },
};

const VISA_SHORT = {
  sponsorship_explicitly_supported: { en: "Sponsor OK", zh: "支持赞助", cls: "badge-green" },
  open_to_international: { en: "F-1 Open", zh: "国际生可投", cls: "badge-green" },
  explicitly_restricted: { en: "US Citizen / PR", zh: "限美籍/绿卡", cls: "badge-red" },
  not_specified: { en: "Visa Unstated", zh: "签证未提及", cls: "badge-neutral" },
};

const DEGREE_SHORT = {
  underclassmen: { en: "Fr/So", zh: "大一/大二" },
  bachelors: { en: "BS", zh: "本科" },
  masters: { en: "MS", zh: "硕士" },
  phd: { en: "PhD", zh: "博士" },
  bs_ms: { en: "BS/MS", zh: "本/硕" },
  ms_phd: { en: "MS/PhD", zh: "硕/博" },
  bs_ms_phd: { en: "BS/MS/PhD", zh: "本/硕/博" },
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

function normalizeLogoPath(rawLogo) {
  const s = String(rawLogo || "").trim();
  if (s.startsWith("/api/logo/")) return s;
  const m = s.match(/[?&]domain=([a-z0-9.-]+\.[a-z]{2,})/i);
  if (m) return `/api/logo/${m[1].toLowerCase()}`;
  return "";
}

function extractDomainFromLogo(rawLogo) {
  const p = normalizeLogoPath(rawLogo);
  const m = p.match(/^\/api\/logo\/([a-z0-9.-]+\.[a-z]{2,})$/i);
  return m ? m[1].toLowerCase() : "";
}

function formatSeason(term, isZh) {
  if (!term) return "";
  const map = {
    summer_2027: { en: "Summer 2027", zh: "2027 暑期" },
    winter_spring_2027: { en: "Win/Spr 2027", zh: "2027 冬/春" },
    fall_2027: { en: "Fall 2027", zh: "2027 秋季" },
    summer_2026: { en: "Summer 2026", zh: "2026 暑期" },
    fall_2026: { en: "Fall 2026", zh: "2026 秋季" },
    year_round: { en: "Year-Round", zh: "全年/Co-op" },
  };
  return map[term]?.[isZh ? "zh" : "en"] || "";
}

function computeHourlyStats(jobs) {
  const hourly = [];
  let disclosedCount = 0;
  for (const j of jobs) {
    if (j.salary && String(j.salary).trim()) disclosedCount += 1;
    const period = String(j.salary_period || "").toLowerCase();
    const sMin = Number(j.salary_min);
    const sMax = Number(j.salary_max);
    if (period === "hour" || (!period && Number.isFinite(sMin) && sMin >= 15 && sMin <= 250)) {
      const vals = [sMin, sMax].filter((v) => Number.isFinite(v) && v >= 15 && v <= 300);
      if (vals.length) {
        const mid = vals.reduce((a, b) => a + b, 0) / vals.length;
        hourly.push(mid);
      }
    }
  }
  hourly.sort((a, b) => a - b);
  if (!hourly.length) {
    return { disclosedCount, hourlyCount: 0, median: null, min: null, max: null };
  }
  const midIdx = Math.floor(hourly.length / 2);
  const median =
    hourly.length % 2 === 1 ? hourly[midIdx] : (hourly[midIdx - 1] + hourly[midIdx]) / 2;
  return {
    disclosedCount,
    hourlyCount: hourly.length,
    median: Math.round(median),
    min: Math.round(hourly[0]),
    max: Math.round(hourly[hourly.length - 1]),
  };
}

function topCounts(items, limit = 8) {
  const map = new Map();
  for (const item of items) {
    const k = String(item || "").trim();
    if (!k) continue;
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit);
}

function formatDegreeFull(deg, isZh) {
  const map = {
    underclassmen: { en: "Freshman / Sophomore", zh: "大一/大二" },
    bachelors: { en: "Bachelor's", zh: "本科" },
    masters: { en: "Master's", zh: "硕士" },
    phd: { en: "PhD", zh: "博士" },
    bs_ms: { en: "Bachelor's / Master's", zh: "本科/硕士" },
    ms_phd: { en: "Master's / PhD", zh: "硕士/博士" },
    bs_ms_phd: { en: "Bachelor's / Master's / PhD", zh: "本/硕/博" },
  };
  return map[deg]?.[isZh ? "zh" : "en"] || "";
}

function buildHiringBriefAndFaq({
  jobs,
  totalCount,
  isZh,
  entityName,
  entityKind, // "company" | "category"
  lastMod,
  payStats,
  topLocations = [],
  topSkills = [],
  topEmployers = [],
  h1bInfo = null,
}) {
  const seasonCounts = topCounts(
    jobs.map((j) => formatSeason(j.season_term, isZh)).filter(Boolean),
    4
  );
  const degreeCounts = topCounts(
    jobs.map((j) => formatDegreeFull(j.degree_level, isZh)).filter(Boolean),
    4
  );
  const visaOpen = jobs.filter(
    (j) => j.visa_status === "sponsorship_explicitly_supported" || j.visa_status === "open_to_international"
  ).length;
  const visaRestricted = jobs.filter((j) => j.visa_status === "explicitly_restricted").length;

  const seasonSummary = seasonCounts.length
    ? seasonCounts.map(([k, n]) => `${k} (${n})`).join(isZh ? "、" : ", ")
    : isZh
    ? "2027 暑期及滚动招聘（以各岗位 JD 为准）"
    : "Summer 2027 & rolling cycles (per JD)";

  const degreeSummary = degreeCounts.length
    ? degreeCounts.map(([k, n]) => `${k} (${n})`).join(isZh ? "、" : ", ")
    : isZh
    ? "覆盖本科、硕士及博士在读（详见各岗位 JD）"
    : "Bachelor's, Master's & PhD students (see individual JDs)";

  const paySummary = payStats.median
    ? isZh
      ? `披露时薪中位数 $${payStats.median}/hr，区间 $${payStats.min}–$${payStats.max}/hr（共 ${payStats.hourlyCount} 个时薪披露岗位，零虚构估算）。`
      : `Disclosed hourly median is $${payStats.median}/hr (range $${payStats.min}–$${payStats.max}/hr across ${payStats.hourlyCount} hourly-disclosed openings; no estimated figures).`
    : payStats.disclosedCount > 0
    ? isZh
      ? `当前有 ${payStats.disclosedCount} 个岗位在官方 JD 中披露了薪资区间，其余岗位以官方 JD 为准（零虚构估算）。`
      : `${payStats.disclosedCount} openings disclose compensation directly in their official JD; remaining roles list pay per employer JD.`
    : isZh
    ? "当前在招岗位未在公开 JD 中统一标注时薪，请点击具体岗位直达官方 ATS 查看（零虚构估算）。"
    : "Public JDs for these openings do not standardize hourly pay; open individual listings for official ATS compensation details.";

  const visaSummary = isZh
    ? `${visaOpen > 0 ? `明确标注支持赞助或国际生可投 ${visaOpen} 个` : "签证政策以各岗位 JD 原文为准"}${visaRestricted > 0 ? `，限美籍/绿卡 ${visaRestricted} 个` : ""}${h1bInfo ? `；${h1bInfo.zh}` : ""}。`
    : `${visaOpen > 0 ? `${visaOpen} openings explicitly indicate sponsorship or F-1 eligibility` : "Work authorization is stated per individual JD"}${visaRestricted > 0 ? `, ${visaRestricted} require US citizenship/PR` : ""}${h1bInfo ? `. ${h1bInfo.en}` : ""}.`;

  const locSummary = topLocations.length
    ? topLocations.slice(0, 4).map(([l]) => l).join(isZh ? "、" : ", ")
    : isZh
    ? "北美主要科技城市及远程"
    : "Major North America hubs & remote";

  const skillSummary = topSkills.length
    ? topSkills.slice(0, 6).map(([s]) => s).join(", ")
    : "";

  const empSummary = topEmployers.length
    ? topEmployers.slice(0, 5).map((e) => e.company).join(isZh ? "、" : ", ")
    : "";

  const activeCount = Number(totalCount || jobs.length || 0);

  const briefHtml = `<section class="card" style="margin-top:18px" aria-label="${esc(isZh ? "招聘时间线、薪资与申请门槛速览" : "Hiring Timeline, Pay & Eligibility Brief")}">
    <div class="section-head">
      <div>
        <div class="section-label">${isZh ? "核心投递速览" : "AT-A-GLANCE HIRING BRIEF"}</div>
        <h2 class="section-title">${
          isZh
            ? `${esc(entityName)} 招聘时间线、薪资与申请门槛`
            : `${esc(entityName)} Hiring Timeline, Compensation & Eligibility`
        }</h2>
      </div>
      <span class="chip">${isZh ? `数据核验：${lastMod}` : `Verified ${lastMod}`}</span>
    </div>
    <div class="brief-grid">
      <div class="brief-item">
        <div class="brief-k">${isZh ? "开放招聘季与节奏" : "Active Recruiting Cycles"}</div>
        <p class="brief-v">${esc(seasonSummary)}${isZh ? `。每日自动同步官方 ATS，截至 ${lastMod} 共核验 ${activeCount} 个在招岗位。` : `. Daily official ATS verification confirms ${activeCount} active openings as of ${lastMod}.`}</p>
      </div>
      <div class="brief-item">
        <div class="brief-k">${isZh ? "披露薪资范围" : "Disclosed Compensation"}</div>
        <p class="brief-v">${esc(paySummary)}</p>
      </div>
      <div class="brief-item">
        <div class="brief-k">${isZh ? "学历门槛与签证参考" : "Degree & Visa Eligibility"}</div>
        <p class="brief-v">${esc(degreeSummary)} · ${esc(visaSummary)}</p>
      </div>
    </div>
  </section>`;

  const faqs =
    entityKind === "company"
      ? [
          {
            q: isZh
              ? `${entityName} 目前开放了哪些 2027 / 2026 实习岗位？`
              : `Is ${entityName} hiring interns for 2027 & 2026 right now?`,
            a:
              activeCount > 0
                ? isZh
                  ? `截至 ${lastMod}，InternPing 从 ${entityName} 官方招聘系统核验到 ${activeCount} 个在招实习与 Co-op 岗位，主要覆盖周期：${seasonSummary}，主要地点包括 ${locSummary}。`
                  : `Yes. As of ${lastMod}, InternPing verifies ${activeCount} open ${entityName} internships and co-ops directly from official ATS feeds, covering ${seasonSummary} across ${locSummary}.`
                : isZh
                ? `截至 ${lastMod}，${entityName} 当前窗口暂无开放的核验实习岗位。InternPing 每日自动巡检官方 ATS，新岗位放出后将第一时间收录。`
                : `As of ${lastMod}, ${entityName} has no active verified internship openings in this recruiting window. InternPing checks official ATS boards daily and lists new roles as soon as they open.`,
          },
          {
            q: isZh
              ? `${entityName} 实习生薪资/时薪大概是多少？`
              : `How much do ${entityName} internships pay?`,
            a: paySummary,
          },
          {
            q: isZh
              ? `${entityName} 实习对学历和国际生签证（F-1/CPT/H-1B）有什么要求？`
              : `What degree levels and visa sponsorship options apply to ${entityName} internships?`,
            a: isZh
              ? `当前在招岗位学历分布：${degreeSummary}。${visaSummary}${skillSummary ? ` 常见技能要求包括 ${skillSummary}。` : ""}`
              : `Openings span ${degreeSummary}. ${visaSummary}${skillSummary ? ` Frequent skills mentioned include ${skillSummary}.` : ""}`,
          },
        ]
      : [
          {
            q: isZh
              ? `目前有多少个在招的 ${entityName} 实习岗位？哪些名企在招？`
              : `How many verified ${entityName} internships are open right now?`,
            a: isZh
              ? `截至 ${lastMod}，InternPing 共核验 ${activeCount} 个在招 ${entityName} 实习岗位，主要开放周期为 ${seasonSummary}${empSummary ? `，高频招聘雇主包括 ${empSummary} 等` : ""}。`
              : `As of ${lastMod}, InternPing tracks ${activeCount} verified active ${entityName} internships across ${seasonSummary}${empSummary ? `, with top hiring employers including ${empSummary}` : ""}.`,
          },
          {
            q: isZh
              ? `${entityName} 实习的披露时薪水平是多少？`
              : `What is the typical pay range for ${entityName} internships?`,
            a: paySummary,
          },
          {
            q: isZh
              ? `申请 ${entityName} 实习常见学历门槛、核心技能与签证情况如何？`
              : `What degree levels, core skills, and visa options are common for ${entityName} internships?`,
            a: isZh
              ? `学历门槛涵盖 ${degreeSummary}。${visaSummary}${skillSummary ? ` 高频技术栈包括 ${skillSummary}。` : ""}`
              : `Eligibility spans ${degreeSummary}. ${visaSummary}${skillSummary ? ` Most requested skills include ${skillSummary}.` : ""}`,
          },
        ];

  const faqHtml = `<section class="card" style="margin-top:18px" aria-label="${esc(isZh ? "常见问题" : "Frequently Asked Questions")}">
    <div class="section-head">
      <div>
        <div class="section-label">${isZh ? "常见问题解答" : "FREQUENTLY ASKED QUESTIONS"}</div>
        <h2 class="section-title">${isZh ? `${esc(entityName)} 实习申请 FAQ` : `${esc(entityName)} Internship FAQ`}</h2>
      </div>
    </div>
    <dl class="faq-list">
      ${faqs
        .map(
          (f) => `<div class="faq-item"><dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd></div>`
        )
        .join("")}
    </dl>
  </section>`;

  const faqJsonLd = {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return { briefHtml, faqHtml, faqJsonLd, seasonCounts };
}

function renderGa4Snippet() {
  if (!GA4_MEASUREMENT_ID) return "";
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA4_MEASUREMENT_ID}');</script>`;
}

const SHARED_CSS = `
:root { --bg:#FAF9F6; --surface:#FFFFFF; --subtle:#F5F3EE; --border:#E7E5E0; --ink:#1C1917; --muted:#57534E; --dim:#78716C; --accent:#C2410C; --accent-h:#9A3412; --green-bg:#ECFDF5; --green-ink:#065F46; --red-bg:#FEF2F2; --red-ink:#991B1B; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#161514; --surface:#1F1E1C; --subtle:#282623; --border:#322F2B; --ink:#F5F3EE; --muted:#D6D3CD; --dim:#A8A29E; --accent:#EA580C; --accent-h:#C2410C; --green-bg:#06281E; --green-ink:#6EE7B7; --red-bg:#2E1212; --red-ink:#FCA5A5; }
}
* { box-sizing:border-box; }
html, body { overflow-x:clip; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"Inter","SF Pro Text","Segoe UI",Roboto,sans-serif; line-height:1.55; -webkit-font-smoothing:antialiased; }
a { color:inherit; text-decoration:none; }
.topbar { border-bottom:1px solid var(--border); background:var(--surface); position:sticky; top:0; z-index:20; }
.topbar-inner { max-width:1120px; margin:0 auto; padding:12px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
.brand { display:inline-flex; align-items:center; gap:9px; font-weight:700; font-size:15px; letter-spacing:-0.02em; }
.nav-links { display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:12px; font-weight:600; }
.pill-btn { padding:6px 11px; border-radius:9px; border:1px solid var(--border); background:var(--subtle); color:var(--muted); display:inline-flex; align-items:center; gap:5px; }
.pill-btn:hover, .pill-btn.active { border-color:var(--accent); color:var(--accent); }
.wrap { max-width:1120px; margin:0 auto; padding:24px 18px 60px; }
.crumbs { font-size:12px; color:var(--dim); margin-bottom:16px; display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.crumbs a:hover { color:var(--accent); text-decoration:underline; }
.card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:24px; }
.card + .card { margin-top:18px; }
.hero-head { display:flex; align-items:flex-start; gap:16px; justify-content:space-between; flex-wrap:wrap; }
.hero-left { display:flex; align-items:flex-start; gap:16px; min-width:0; flex:1; }
.logo-box { width:56px; height:56px; border-radius:14px; border:1px solid var(--border); background:#FFF; display:flex; align-items:center; justify-content:center; flex-shrink:0; padding:7px; position:relative; overflow:hidden; font-family:ui-monospace,SFMono-Regular,monospace; font-weight:700; font-size:15px; color:#57534E; }
.logo-box img { width:100%; height:100%; object-fit:contain; position:relative; z-index:1; }
.kicker { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:var(--accent); margin-bottom:4px; }
h1 { margin:0 0 8px; font-size:26px; line-height:1.22; letter-spacing:-0.025em; }
.lead { margin:0; font-size:14px; color:var(--muted); max-width:740px; }
.stats-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin-top:20px; }
.stat { background:var(--subtle); border:1px solid var(--border); border-radius:12px; padding:12px 14px; }
.stat-k { font-size:11px; font-weight:600; color:var(--dim); margin-bottom:3px; }
.stat-v { font-size:18px; font-weight:700; color:var(--ink); letter-spacing:-0.02em; }
.stat-sub { font-size:11px; color:var(--dim); margin-top:2px; }
.chips { display:flex; flex-wrap:wrap; gap:7px; margin-top:14px; }
.chip { font-size:12px; font-weight:500; padding:4px 10px; border-radius:8px; background:var(--subtle); border:1px solid var(--border); color:var(--muted); display:inline-flex; align-items:center; gap:5px; }
a.chip:hover { border-color:var(--accent); color:var(--accent); }
.badge-green { background:var(--green-bg); color:var(--green-ink); border-color:transparent; font-weight:600; }
.badge-red { background:var(--red-bg); color:var(--red-ink); border-color:transparent; font-weight:600; }
.badge-neutral { background:var(--subtle); color:var(--muted); }
.cta-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:18px; align-items:center; }
.btn-primary { display:inline-flex; align-items:center; gap:6px; padding:10px 18px; border-radius:10px; background:var(--accent); color:#FFF; font-weight:700; font-size:13px; }
.btn-primary:hover { background:var(--accent-h); }
.btn-secondary { display:inline-flex; align-items:center; gap:6px; padding:9px 14px; border-radius:10px; border:1px solid var(--border); background:var(--subtle); color:var(--ink); font-weight:600; font-size:13px; }
.btn-secondary:hover { border-color:var(--dim); }
.section-head { display:flex; align-items:baseline; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px; }
.section-label { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.06em; color:var(--dim); }
.section-title { margin:0; font-size:17px; font-weight:700; letter-spacing:-0.015em; }
.job-list { display:flex; flex-direction:column; border-top:1px solid var(--border); }
.job-row { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px 4px; border-bottom:1px solid var(--border); }
.job-row:hover { background:var(--subtle); margin:0 -10px; padding:14px 14px; border-radius:10px; }
.job-main { min-width:0; flex:1; display:flex; align-items:flex-start; gap:12px; }
.mini-logo { width:34px; height:34px; border-radius:8px; border:1px solid var(--border); background:#FFF; display:flex; align-items:center; justify-content:center; flex-shrink:0; padding:4px; position:relative; overflow:hidden; font-family:ui-monospace,SFMono-Regular,monospace; font-weight:700; font-size:11px; color:#57534E; margin-top:2px; }
.mini-logo img { width:100%; height:100%; object-fit:contain; position:relative; z-index:1; }
.job-co { font-size:12px; font-weight:700; color:var(--accent); }
.job-co:hover { text-decoration:underline; }
.job-role { display:block; font-size:14.5px; font-weight:700; color:var(--ink); line-height:1.3; margin:2px 0 5px; }
.job-role:hover { color:var(--accent); }
.job-meta { display:flex; flex-wrap:wrap; gap:6px; align-items:center; font-size:12px; color:var(--muted); }
.tag { font-size:11px; padding:2px 7px; border-radius:6px; border:1px solid var(--border); background:var(--subtle); color:var(--muted); font-weight:500; }
.job-actions { display:flex; align-items:center; gap:8px; flex-shrink:0; }
.btn-sm { padding:7px 12px; border-radius:8px; font-size:12px; font-weight:600; white-space:nowrap; }
.btn-sm-detail { border:1px solid var(--border); background:var(--surface); color:var(--ink); }
.btn-sm-detail:hover { border-color:var(--accent); color:var(--accent); }
.btn-sm-apply { background:var(--accent); color:#FFF; }
.btn-sm-apply:hover { background:var(--accent-h); }
.dir-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:12px; }
.dir-card { display:flex; align-items:center; gap:12px; padding:14px; border-radius:12px; border:1px solid var(--border); background:var(--subtle); transition:border-color .15s; }
.dir-card:hover { border-color:var(--accent); }
.dir-title { font-size:14px; font-weight:700; color:var(--ink); }
.dir-meta { font-size:12px; color:var(--dim); margin-top:2px; }
.disclaimer { font-size:11.5px; color:var(--dim); margin-top:10px; padding:10px 12px; border-radius:10px; background:var(--subtle); border-left:3px solid var(--accent); }
.brief-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
.brief-item { background:var(--subtle); border:1px solid var(--border); border-radius:12px; padding:13px 14px; }
.brief-k { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.05em; color:var(--accent); margin-bottom:6px; }
.brief-v { margin:0; font-size:13px; color:var(--muted); line-height:1.55; }
.faq-list { margin:0; display:flex; flex-direction:column; gap:12px; }
.faq-item { background:var(--subtle); border:1px solid var(--border); border-radius:12px; padding:13px 15px; }
.faq-item dt { font-size:14px; font-weight:700; color:var(--ink); margin-bottom:5px; }
.faq-item dd { margin:0; font-size:13px; color:var(--muted); line-height:1.58; }
footer { margin-top:36px; padding-top:20px; border-top:1px solid var(--border); font-size:12px; color:var(--dim); display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; align-items:center; }
footer a { color:var(--muted); font-weight:600; }
footer a:hover { color:var(--accent); }
@media (max-width:780px) {
  .stats-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .brief-grid { grid-template-columns:1fr; }
  .job-row { flex-direction:column; align-items:flex-start; }
  .job-actions { width:100%; justify-content:flex-start; }
}
`;

function renderTopbar(isZh, enUrl, zhUrl, activeNav) {
  const q = isZh ? "?lang=zh" : "";
  return `<header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="/${q}">
        <svg width="24" height="24" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <rect width="64" height="64" rx="16" fill="#1C1917"/>
          <path d="M 48 32 A 16 16 0 1 1 32 16" stroke="#FAF9F6" stroke-width="6.5" stroke-linecap="round"/>
          <circle cx="32" cy="32" r="3.6" fill="#FAF9F6"/>
          <circle cx="45.5" cy="18.5" r="5" fill="#EA580C"/>
        </svg>
        <span>InternPing · 实习雷达</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a class="pill-btn${activeNav === "swe-intern" ? " active" : ""}" href="/categories/swe-intern${q}">${isZh ? "SWE 实习" : "SWE Intern"}</a>
        <a class="pill-btn${activeNav === "ai-intern" ? " active" : ""}" href="/categories/ai-intern${q}">${isZh ? "AI 实习" : "AI Intern"}</a>
        <a class="pill-btn${activeNav === "quant-intern" ? " active" : ""}" href="/categories/quant-intern${q}">${isZh ? "Quant 量化" : "Quant Intern"}</a>
        <a class="pill-btn${activeNav === "companies" ? " active" : ""}" href="/companies${q}">${isZh ? "核心名企" : "Top Companies"}</a>
        <a class="pill-btn" href="${esc(isZh ? enUrl : zhUrl)}">${isZh ? "EN" : "中文"}</a>
      </nav>
    </div>
  </header>`;
}

function renderFooter(isZh) {
  const q = isZh ? "?lang=zh" : "";
  return `<footer>
    <div>InternPing · 实习雷达 — ${isZh ? "零广告、免登录、100% 官方 ATS 核验的北美实习雷达" : "Zero ads, zero login walls — auditable North America Tech, AI & Quant internship radar."}</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap">
      <a href="/categories${q}">${isZh ? "全部赛道" : "All Categories"}</a>
      <a href="/companies${q}">${isZh ? "名企目录" : "Companies"}</a>
      <a href="/digest/latest${q}">${isZh ? "本周周报" : "Weekly Digest"}</a>
      <a href="/sitemap.xml">Sitemap</a>
      <a href="/${q}">${isZh ? "交互式雷达" : "Live Radar"}</a>
    </div>
  </footer>`;
}

function renderJobRow(job, isZh, showCompany = true) {
  const q = isZh ? "?lang=zh" : "";
  const roleText = isZh && job.role_zh ? job.role_zh : job.role;
  const locText = isZh && job.location_zh ? job.location_zh : job.location || "North America";
  const season = formatSeason(job.season_term, isZh);
  const deg = job.degree_level && DEGREE_SHORT[job.degree_level] ? DEGREE_SHORT[job.degree_level][isZh ? "zh" : "en"] : "";
  const visa = VISA_SHORT[job.visa_status] || VISA_SHORT.not_specified;
  const logoPath = normalizeLogoPath(job.logo_url);
  const initials = String(job.company || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
  const coSlug = slugifyCompany(job.company);

  return `<article class="job-row">
    <div class="job-main">
      ${
        showCompany
          ? `<div class="mini-logo">${logoPath ? `<img src="${esc(logoPath)}" alt="${esc(job.company)} logo" width="26" height="26" loading="lazy" onerror="this.remove()" />` : ""}<span style="position:absolute">${esc(initials)}</span></div>`
          : ""
      }
      <div style="min-width:0;flex:1">
        ${showCompany ? `<a class="job-co" href="/companies/${esc(coSlug)}${q}">${esc(job.company)}</a>` : ""}
        <a class="job-role" href="/jobs/${Number(job.id)}${q}">${esc(roleText)}</a>
        <div class="job-meta">
          <span>${esc(locText)}</span>
          ${job.salary ? `<span class="tag badge-green">${esc(job.salary)}</span>` : ""}
          ${season ? `<span class="tag">${esc(season)}</span>` : ""}
          ${deg ? `<span class="tag">${esc(deg)}</span>` : ""}
          ${job.visa_status && job.visa_status !== "not_specified" ? `<span class="tag ${visa.cls}">${esc(visa[isZh ? "zh" : "en"])}</span>` : ""}
        </div>
      </div>
    </div>
    <div class="job-actions">
      <a class="btn-sm btn-sm-detail" href="/jobs/${Number(job.id)}${q}">${isZh ? "详情 & 证据" : "Details"}</a>
      <a class="btn-sm btn-sm-apply" href="${esc(job.url)}" target="_blank" rel="noopener noreferrer" data-apply-id="${Number(job.id)}" data-apply-co="${esc(job.company)}">${isZh ? "官方直投 →" : "Apply →"}</a>
    </div>
  </article>`;
}

function renderTrackingScript(pageType, label, isZh) {
  return `<script>
  (function(){
    try {
      var p = JSON.stringify({
        event_name: 'page_landing',
        label: ${JSON.stringify(`${pageType}:${label}`)},
        page_path: location.pathname,
        lang: ${JSON.stringify(isZh ? "zh" : "en")}
      });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/events', new Blob([p], { type: 'application/json' }));
    } catch (e) {}
    document.addEventListener('click', function(ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('[data-apply-id]') : null;
      if (!a) return;
      try {
        var id = Number(a.getAttribute('data-apply-id')) || undefined;
        var co = a.getAttribute('data-apply-co') || '';
        var payload = JSON.stringify({
          event_name: 'apply_click',
          internship_id: id,
          company: co,
          label: ${JSON.stringify(pageType)},
          page_path: location.pathname,
          lang: ${JSON.stringify(isZh ? "zh" : "en")}
        });
        if (navigator.sendBeacon) navigator.sendBeacon('/api/events', new Blob([payload], { type: 'application/json' }));
        if (typeof window.gtag === 'function') window.gtag('event', 'apply_click', { company: co, internship_id: id, source_page: ${JSON.stringify(pageType)} });
      } catch (e) {}
    });
  })();
  </script>
  <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${CF_BEACON_TOKEN}"}'></script>`;
}

function wrapHtml({
  isZh,
  title,
  description,
  enUrl,
  zhUrl,
  robots = "index, follow, max-image-preview:large, max-snippet:-1",
  jsonLdGraph,
  activeNav,
  bodyHtml,
  pageType,
  trackLabel,
}) {
  const canonicalUrl = isZh ? zhUrl : enUrl;
  return `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="/radar-favicon.svg" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="${esc(robots)}" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" hreflang="en" href="${esc(enUrl)}" />
  <link rel="alternate" hreflang="zh-Hans" href="${esc(zhUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${esc(enUrl)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="InternPing · 实习雷达" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:image" content="${SITE_URL}/og-image.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${SITE_URL}/og-image.png" />
  <script type="application/ld+json">${safeJsonLd(jsonLdGraph)}</script>
  ${renderGa4Snippet()}
  <style>${SHARED_CSS}</style>
</head>
<body>
  ${renderTopbar(isZh, enUrl, zhUrl, activeNav)}
  <main class="wrap">
    ${bodyHtml}
    ${renderFooter(isZh)}
  </main>
  ${renderTrackingScript(pageType, trackLabel, isZh)}
</body>
</html>`;
}

async function handleCategoriesIndex(env, isZh, ctx) {
  const db = env.DB;
  const summaries = await getCategorySummaries(db, ctx);
  const counts = {};
  const todayIso = new Date().toISOString().slice(0, 10);
  if (summaries) {
    for (const slug of CATEGORY_ORDER) {
      const s = summaries[slug];
      counts[slug] = {
        count: Number(s?.count || 0),
        lastMod: String(s?.last_mod || todayIso).slice(0, 10),
      };
    }
  } else {
    await Promise.all(
      CATEGORY_ORDER.map(async (slug) => {
        const cfg = CATEGORY_CONFIGS[slug];
        const row = await db
          .prepare(`SELECT COUNT(*) AS cnt, MAX(substr(COALESCE(last_verified_at, first_seen_at), 1, 10)) AS lm FROM internship WHERE ${ACTIVE_WHERE} AND ${cfg.whereSql}`)
          .first()
          .catch(() => ({ cnt: 0, lm: null }));
        counts[slug] = { count: Number(row?.cnt || 0), lastMod: row?.lm || todayIso };
      })
    );
  }

  const q = isZh ? "?lang=zh" : "";
  const enUrl = `${SITE_URL}/categories`;
  const zhUrl = `${SITE_URL}/categories?lang=zh`;
  const canonicalUrl = isZh ? zhUrl : enUrl;
  const title = isZh
    ? "北美科技实习赛道导航（SWE / AI / Quant / Data / Research）— InternPing 实习雷达"
    : "North America Tech Internship Categories (SWE, AI, Quant, Data & Research) — InternPing";
  const description = isZh
    ? "按岗位类别浏览每日核验的北美实习岗位：软件工程 (SWE)、AI 与机器学习、量化 (Quant)、数据科学与科研实习，全部直连官方 ATS。"
    : "Browse verified North America internships by track: SWE Intern, AI/ML Intern, Quant Intern, Data Science & Research — direct employer ATS links and transparent pay.";

  const jsonLdGraph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: isZh ? "zh-Hans" : "en",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: isZh ? "InternPing 实习雷达" : "InternPing", item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: isZh ? "岗位类别" : "Categories", item: canonicalUrl },
        ],
      },
      {
        "@type": "ItemList",
        numberOfItems: CATEGORY_ORDER.length,
        itemListElement: CATEGORY_ORDER.map((slug, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          url: `${SITE_URL}/categories/${slug}${q}`,
          name: isZh ? CATEGORY_CONFIGS[slug].zhH1 : CATEGORY_CONFIGS[slug].enH1,
        })),
      },
    ],
  };

  const cardsHtml = CATEGORY_ORDER.map((slug) => {
    const cfg = CATEGORY_CONFIGS[slug];
    const info = counts[slug] || { count: 0 };
    return `<a class="card" href="/categories/${slug}${q}" style="display:block;transition:border-color .15s">
      <div class="kicker">${esc(isZh ? cfg.shortZh : cfg.shortEn)}</div>
      <div style="font-size:18px;font-weight:700;margin-bottom:6px">${esc(isZh ? cfg.zhH1 : cfg.enH1)}</div>
      <p style="margin:0 0 12px;font-size:13px;color:var(--muted)">${esc(isZh ? cfg.zhIntro : cfg.enIntro)}</p>
      <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;color:var(--accent)">
        <span>${info.count.toLocaleString()} ${isZh ? "个核验在招岗位" : "verified open roles"}</span>
        <span>${isZh ? "进入赛道 →" : "Explore track →"}</span>
      </div>
    </a>`;
  }).join("");

  const bodyHtml = `
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="/${q}">${isZh ? "首页" : "Home"}</a>
      <span>/</span>
      <span>${isZh ? "岗位类别" : "Categories"}</span>
    </nav>
    <section class="card" style="margin-bottom:18px">
      <div class="kicker">${isZh ? "核心实习赛道 · 每日核验" : "VERIFIED INTERNSHIP TRACKS"}</div>
      <h1>${isZh ? "北美科技、AI 与量化实习类别目录" : "North America Tech, AI & Quant Internship Categories"}</h1>
      <p class="lead">${esc(description)}</p>
    </section>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px">
      ${cardsHtml}
    </div>`;

  const html = wrapHtml({
    isZh,
    title,
    description,
    enUrl,
    zhUrl,
    jsonLdGraph,
    activeNav: "categories",
    bodyHtml,
    pageType: "category_hub",
    trackLabel: "categories",
  });

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=600, s-maxage=14400, stale-while-revalidate=86400",
      "X-InternPing-SSR": "categories-hub",
    },
  });
}

export async function handleCategoryPage(request, env, url, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  const isZh = url.searchParams.get("lang") === "zh";
  const q = isZh ? "?lang=zh" : "";

  // Normalize /category/... -> /categories/... and strip trailing slashes
  const cleanPath = url.pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === "/category" || cleanPath === "/categories") {
    if (url.pathname !== "/categories") {
      return Response.redirect(`${SITE_URL}/categories${q}`, 301);
    }
    return withEdgeCache(
      request,
      url,
      ctx,
      14400,
      () => handleCategoriesIndex(env, isZh, ctx),
      { browserMaxAge: 600, swrSeconds: 86400, stripTrackingParams: true }
    );
  }

  const m = cleanPath.match(/^\/(?:categories|category)\/([a-z0-9_-]+)$/i);
  if (!m) {
    return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const rawSlug = m[1].toLowerCase();
  const canonicalSlug = CATEGORY_CONFIGS[rawSlug] ? rawSlug : CATEGORY_SLUG_ALIASES[rawSlug];
  if (!canonicalSlug) {
    return new Response("Category Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (url.pathname !== `/categories/${canonicalSlug}`) {
    return Response.redirect(`${SITE_URL}/categories/${canonicalSlug}${q}`, 301);
  }

  const cfg = CATEGORY_CONFIGS[canonicalSlug];

  const compute = async () => {
    const db = env.DB;
    const [summaries, jobsRes] = await Promise.all([
      getCategorySummaries(db, ctx),
      db
        .prepare(
          `SELECT id, company, role, role_zh, location, location_zh, salary, salary_min, salary_max, salary_period,
                  season_term, degree_level, visa_status, h1b_tier, logo_url, url, required_skills, last_verified_at, first_seen_at
           FROM internship
           WHERE ${ACTIVE_WHERE} AND ${cfg.whereSql}
           ORDER BY first_seen_at DESC, id DESC
           LIMIT 80`
        )
        .all(),
    ]);

    const jobs = jobsRes?.results || [];
    const catSummary = summaries?.[cfg.slug] || null;
    let totalCount = Number(catSummary?.count ?? -1);
    let totalCompanies = Number(catSummary?.companies ?? -1);
    let lastMod = String(catSummary?.last_mod || "").slice(0, 10);
    let topHiringCos = Array.isArray(catSummary?.top_companies) ? catSummary.top_companies : null;

    if (totalCount < 0 || !topHiringCos) {
      const [countRow, allMetaRes] = await Promise.all([
        db
          .prepare(
            `SELECT COUNT(*) AS cnt, COUNT(DISTINCT company) AS companies, MAX(substr(COALESCE(last_verified_at, first_seen_at), 1, 10)) AS lm
             FROM internship WHERE ${ACTIVE_WHERE} AND ${cfg.whereSql}`
          )
          .first(),
        db
          .prepare(
            `SELECT company, COUNT(*) AS cnt
             FROM internship
             WHERE ${ACTIVE_WHERE} AND ${cfg.whereSql}
             GROUP BY company
             ORDER BY cnt DESC, company ASC
             LIMIT 16`
          )
          .all(),
      ]);
      totalCount = Number(countRow?.cnt || 0);
      totalCompanies = Number(countRow?.companies || 0);
      lastMod = String(countRow?.lm || new Date().toISOString().slice(0, 10)).slice(0, 10);
      topHiringCos = allMetaRes?.results || [];
    }
    if (!lastMod) lastMod = new Date().toISOString().slice(0, 10);

    const payStats = computeHourlyStats(jobs);
    const visaOpenCount = jobs.filter(
      (j) => j.visa_status === "sponsorship_explicitly_supported" || j.visa_status === "open_to_international"
    ).length;
    const topSkills = topCounts(
      jobs.flatMap((j) =>
        String(j.required_skills || "")
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter(Boolean)
      ),
      10
    );

    const enUrl = `${SITE_URL}/categories/${cfg.slug}`;
    const zhUrl = `${SITE_URL}/categories/${cfg.slug}?lang=zh`;
    const canonicalUrl = isZh ? zhUrl : enUrl;
    const catGeo = buildHiringBriefAndFaq({
      jobs,
      totalCount,
      isZh,
      entityName: isZh ? cfg.shortZh : cfg.shortEn,
      entityKind: "category",
      lastMod,
      payStats,
      topSkills,
      topEmployers: topHiringCos,
    });
    const paySnippet = payStats.median
      ? isZh
        ? `披露时薪中位数 $${payStats.median}/hr，`
        : `Disclosed pay median $${payStats.median}/hr ($${payStats.min}–$${payStats.max}/hr). `
      : "";
    const pageTitle = isZh
      ? `${cfg.zhTitle}（${totalCount} 个在招）— InternPing 实习雷达`
      : `${cfg.enTitle} (${totalCount} Verified Open) — InternPing`;
    const pageDesc = isZh
      ? `${paySnippet}${cfg.zhDesc}`
      : `${paySnippet}${cfg.enDesc}`;

    const jsonLdGraph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: pageTitle,
          description: pageDesc,
          inLanguage: isZh ? "zh-Hans" : "en",
          dateModified: lastMod,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          mainEntity: { "@id": `${canonicalUrl}#itemlist` },
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: isZh ? "InternPing 实习雷达" : "InternPing", item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/` },
            { "@type": "ListItem", position: 2, name: isZh ? "岗位类别" : "Categories", item: `${SITE_URL}/categories${q}` },
            { "@type": "ListItem", position: 3, name: isZh ? cfg.shortZh : cfg.shortEn, item: canonicalUrl },
          ],
        },
        {
          "@type": "ItemList",
          "@id": `${canonicalUrl}#itemlist`,
          name: isZh ? cfg.zhH1 : cfg.enH1,
          numberOfItems: jobs.length,
          itemListElement: jobs.slice(0, 50).map((j, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            url: `${SITE_URL}/jobs/${j.id}`,
            name: `${j.company} — ${j.role}`,
          })),
        },
        catGeo.faqJsonLd,
      ],
    };

    const payValueText = payStats.median
      ? `$${payStats.median}/hr`
      : payStats.disclosedCount > 0
      ? `${payStats.disclosedCount}`
      : isZh
      ? "以 JD 为准"
      : "Per JD";
    const paySubText = payStats.median
      ? `${isZh ? "区间" : "Range"} $${payStats.min}–$${payStats.max}/hr (n=${payStats.hourlyCount})`
      : payStats.disclosedCount > 0
      ? isZh
        ? "个岗位披露薪资"
        : "roles with disclosed pay"
      : isZh
      ? "零虚构估算"
      : "No estimated pay";

    const otherCatsHtml = CATEGORY_ORDER.map((slug) => {
      const c = CATEGORY_CONFIGS[slug];
      const active = slug === cfg.slug ? " active" : "";
      return `<a class="pill-btn${active}" href="/categories/${slug}${q}">${esc(isZh ? c.shortZh : c.shortEn)}</a>`;
    }).join("");

    const topCosHtml = topHiringCos.length
      ? `<section class="card">
          <div class="section-head">
            <div>
              <div class="section-label">${isZh ? "该赛道高频在招名企" : "TOP HIRING EMPLOYERS IN THIS TRACK"}</div>
              <h2 class="section-title">${isZh ? `正在招聘 ${cfg.shortZh} 实习的企业` : `Companies Hiring ${cfg.shortEn}s Right Now`}</h2>
            </div>
            <a class="pill-btn" href="/companies${q}">${isZh ? "查看全部名企 →" : "All Companies →"}</a>
          </div>
          <div class="chips">
            ${topHiringCos
              .map(
                (c) =>
                  `<a class="chip" href="/companies/${esc(slugifyCompany(c.company))}${q}"><strong>${esc(c.company)}</strong><span>(${Number(c.cnt)})</span></a>`
              )
              .join("")}
          </div>
        </section>`
      : "";

    const bodyHtml = `
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/${q}">${isZh ? "首页" : "Home"}</a>
        <span>/</span>
        <a href="/categories${q}">${isZh ? "岗位类别" : "Categories"}</a>
        <span>/</span>
        <span>${esc(isZh ? cfg.shortZh : cfg.shortEn)}</span>
      </nav>

      <section class="card">
        <div class="kicker">${isZh ? `核心赛道 · 更新于 ${lastMod}` : `VERIFIED TRACK · UPDATED ${lastMod}`}</div>
        <h1>${esc(isZh ? cfg.zhH1 : cfg.enH1)}</h1>
        <p class="lead">${esc(isZh ? cfg.zhIntro : cfg.enIntro)}</p>

        <div class="stats-grid">
          <div class="stat">
            <div class="stat-k">${isZh ? "核验在招岗位" : "Verified Open Roles"}</div>
            <div class="stat-v">${totalCount.toLocaleString()}</div>
            <div class="stat-sub">${isZh ? "官方 ATS 每日巡检" : "Daily ATS verified"}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "活跃招聘企业" : "Hiring Employers"}</div>
            <div class="stat-v">${totalCompanies.toLocaleString()}</div>
            <div class="stat-sub">${isZh ? "覆盖北美及全球" : "North America & Global"}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "披露时薪中位数" : "Disclosed Pay Median"}</div>
            <div class="stat-v">${esc(payValueText)}</div>
            <div class="stat-sub">${esc(paySubText)}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "明确国际生友好 / 披露薪资" : "Visa Open / Disclosed Pay"}</div>
            <div class="stat-v">${visaOpenCount} / ${payStats.disclosedCount}</div>
            <div class="stat-sub">${isZh ? `本页前 ${jobs.length} 条统计` : `Across top ${jobs.length} roles`}</div>
          </div>
        </div>

        ${
          topSkills.length
            ? `<div class="chips" style="margin-top:16px">
                ${topSkills.map(([s, n]) => `<a class="chip" rel="nofollow" href="/?skill=${encodeURIComponent(s)}${isZh ? "&lang=zh" : ""}">${esc(s)} (${n})</a>`).join("")}
              </div>`
            : ""
        }

        <div class="cta-row">
          <a class="btn-primary" rel="nofollow" href="${esc(isZh ? cfg.radarHrefZh : cfg.radarHrefEn)}">
            ${isZh ? `在交互式雷达中按城市 / 学历 / 签证筛选全部 ${totalCount} 条 →` : `Filter All ${totalCount} Roles by City, Degree & Visa →`}
          </a>
          <a class="btn-secondary" href="/digest/latest${q}">${isZh ? "查看本周周报" : "Weekly Digest"}</a>
        </div>
      </section>

      <div class="chips" style="margin:16px 0 4px">${otherCatsHtml}</div>

      ${catGeo.briefHtml}

      ${topCosHtml}

      <section class="card" style="margin-top:18px">
        <div class="section-head">
          <div>
            <div class="section-label">${isZh ? "实时核验岗位清单" : "VERIFIED OPEN INTERNSHIPS"}</div>
            <h2 class="section-title">${
              isZh
                ? `最新 ${jobs.length} 个 ${cfg.shortZh} 实习（共 ${totalCount} 个在招）`
                : `Latest ${jobs.length} ${cfg.shortEn} Openings (${totalCount} Active)`
            }</h2>
          </div>
          <a class="pill-btn" rel="nofollow" href="${esc(isZh ? cfg.radarHrefZh : cfg.radarHrefEn)}">${isZh ? "交互式筛选全部 →" : "Interactive Search →"}</a>
        </div>

        <div class="job-list">
          ${
            jobs.length
              ? jobs.map((j) => renderJobRow(j, isZh, true)).join("")
              : `<p style="padding:20px 0;color:var(--muted)">${isZh ? "当前该类别暂无在招岗位，每日自动同步后会立即更新。" : "No active postings in this track right now. Synced daily from official ATS feeds."}</p>`
          }
        </div>
      </section>

      ${catGeo.faqHtml}`;

    const html = wrapHtml({
      isZh,
      title: pageTitle,
      description: pageDesc,
      enUrl,
      zhUrl,
      jsonLdGraph,
      activeNav: cfg.slug,
      bodyHtml,
      pageType: "category_ssr",
      trackLabel: cfg.slug,
    });

    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=14400, stale-while-revalidate=86400",
        "X-InternPing-SSR": `category-${cfg.slug}`,
      },
    });
  };

  return withEdgeCache(request, url, ctx, 14400, compute, {
    browserMaxAge: 600,
    swrSeconds: 86400,
    stripTrackingParams: true,
  });
}

async function handleCompaniesIndex(env, isZh, ctx) {
  const allCompanies = await getAllCompanyStats(env.DB, ctx);
  const companies = allCompanies.filter((c) => Number(c.cnt) >= 2).slice(0, 120);
  const totalShown = companies.length;
  const lastMod = companies[0]?.last_mod || new Date().toISOString().slice(0, 10);
  const q = isZh ? "?lang=zh" : "";
  const enUrl = `${SITE_URL}/companies`;
  const zhUrl = `${SITE_URL}/companies?lang=zh`;
  const canonicalUrl = isZh ? zhUrl : enUrl;

  const title = isZh
    ? `北美核心名企实习目录（${totalShown} 家活跃在招企业）— InternPing 实习雷达`
    : `Top Tech, AI & Quant Companies Hiring Interns (${totalShown} Active) — InternPing`;
  const description = isZh
    ? "按企业浏览北美科技大厂、AI 独角兽、半导体巨头与量化机构在招实习岗位，含披露时薪、官方 ATS 直投链接与 USCIS H-1B 历史参考。"
    : "Directory of top North America tech, AI, semiconductor & quant companies actively hiring interns — direct ATS links, disclosed pay, and USCIS H-1B employer history.";

  const jsonLdGraph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: title,
        description,
        inLanguage: isZh ? "zh-Hans" : "en",
        dateModified: lastMod,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        mainEntity: { "@id": `${canonicalUrl}#itemlist` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: isZh ? "InternPing 实习雷达" : "InternPing", item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: isZh ? "核心名企" : "Companies", item: canonicalUrl },
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${canonicalUrl}#itemlist`,
        numberOfItems: companies.length,
        itemListElement: companies.slice(0, 60).map((c, idx) => ({
          "@type": "ListItem",
          position: idx + 1,
          url: `${SITE_URL}/companies/${slugifyCompany(c.company)}`,
          name: `${c.company} Internships (${c.cnt} Open)`,
        })),
      },
    ],
  };

  const gridHtml = companies
    .map((c) => {
      const slug = slugifyCompany(c.company);
      const logoPath = normalizeLogoPath(c.logo_url);
      const initials = String(c.company || "?").replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
      const h1b = c.h1b_tier && H1B_META[c.h1b_tier] ? H1B_META[c.h1b_tier][isZh ? "shortZh" : "shortEn"] : "";
      const flag = FLAGSHIP_COMPANIES[slug];
      const displayName = isZh && flag?.zh ? flag.zh : c.company;
      return `<a class="dir-card" href="/companies/${esc(slug)}${q}">
        <div class="mini-logo">${logoPath ? `<img src="${esc(logoPath)}" alt="${esc(c.company)} logo" width="26" height="26" loading="lazy" onerror="this.remove()" />` : ""}<span style="position:absolute">${esc(initials)}</span></div>
        <div style="min-width:0;flex:1">
          <div class="dir-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(displayName)}</div>
          <div class="dir-meta">${Number(c.cnt)} ${isZh ? "个在招" : "open"}${h1b ? ` · ${esc(h1b)}` : ""}</div>
        </div>
      </a>`;
    })
    .join("");

  const bodyHtml = `
    <nav class="crumbs" aria-label="Breadcrumb">
      <a href="/${q}">${isZh ? "首页" : "Home"}</a>
      <span>/</span>
      <span>${isZh ? "核心名企" : "Companies"}</span>
    </nav>
    <section class="card" style="margin-bottom:18px">
      <div class="kicker">${isZh ? `核心名企目录 · 更新于 ${lastMod}` : `VERIFIED EMPLOYER DIRECTORY · UPDATED ${lastMod}`}</div>
      <h1>${isZh ? "北美科技、AI 与量化核心名企实习目录" : "Top Tech, AI & Quant Companies Hiring Interns"}</h1>
      <p class="lead">${esc(description)}</p>
      <div class="cta-row">
        <a class="btn-primary" href="/${q}">${isZh ? "打开实时实习雷达 →" : "Open Live Internship Radar →"}</a>
        <a class="btn-secondary" href="/categories/swe-intern${q}">SWE Intern</a>
        <a class="btn-secondary" href="/categories/ai-intern${q}">AI Intern</a>
        <a class="btn-secondary" href="/categories/quant-intern${q}">Quant Intern</a>
      </div>
    </section>
    <section class="card">
      <div class="section-head">
        <div>
          <div class="section-label">${isZh ? "按在招岗位数排序（≥2 个活跃岗位）" : "RANKED BY VERIFIED OPEN ROLES (2+ ACTIVE)"}</div>
          <h2 class="section-title">${isZh ? `共 ${totalShown} 家活跃招聘名企` : `${totalShown} Actively Hiring Employers`}</h2>
        </div>
      </div>
      <div class="dir-grid">${gridHtml}</div>
    </section>`;

  const html = wrapHtml({
    isZh,
    title,
    description,
    enUrl,
    zhUrl,
    jsonLdGraph,
    activeNav: "companies",
    bodyHtml,
    pageType: "companies_hub",
    trackLabel: "companies",
  });

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=600, s-maxage=14400, stale-while-revalidate=86400",
      "X-InternPing-SSR": "companies-hub",
    },
  });
}

async function resolveCompanyBySlug(db, ctx, slug) {
  // 1. Check curated flagship dictionary (0 D1 reads)
  const flagship = FLAGSHIP_COMPANIES[slug];
  if (flagship) {
    return { companyName: flagship.name, flagship };
  }

  // 2. Shared memory + Edge-cached company_stats directory (0 D1 reads when warm, 1 row_read on cold PoP)
  const hit = await lookupCompanyStatsBySlug(db, ctx, slug);
  if (hit?.company) {
    return { companyName: hit.company, flagship: null };
  }

  return null;
}

export async function handleCompanyPage(request, env, url, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  const isZh = url.searchParams.get("lang") === "zh";
  const q = isZh ? "?lang=zh" : "";

  const cleanPath = url.pathname.replace(/\/+$/, "") || "/";
  if (cleanPath === "/company" || cleanPath === "/companies") {
    if (url.pathname !== "/companies") {
      return Response.redirect(`${SITE_URL}/companies${q}`, 301);
    }
    return withEdgeCache(
      request,
      url,
      ctx,
      14400,
      () => handleCompaniesIndex(env, isZh, ctx),
      { browserMaxAge: 600, swrSeconds: 86400, stripTrackingParams: true }
    );
  }

  const m = cleanPath.match(/^\/(?:companies|company)\/([a-z0-9-]+)$/i);
  if (!m) {
    return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const rawSlug = m[1].toLowerCase();
  const canonicalSlug = COMPANY_SLUG_ALIASES[rawSlug] || rawSlug;
  if (url.pathname !== `/companies/${canonicalSlug}`) {
    return Response.redirect(`${SITE_URL}/companies/${canonicalSlug}${q}`, 301);
  }

  const compute = async () => {
    const db = env.DB;
    const resolved = await resolveCompanyBySlug(db, ctx, canonicalSlug);
    if (!resolved) {
      return new Response(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, follow"><title>No Active Internships — InternPing</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:48px 20px;text-align:center;background:#FAF9F6;color:#1C1917"><h1>No Active Internships Currently Listed</h1><p style="color:#57534E">This employer currently has no open verified internships in InternPing&apos;s daily feed.</p><p style="margin-top:20px"><a href="/companies" style="color:#C2410C;font-weight:700;text-decoration:none">Browse All Hiring Companies →</a> &nbsp;·&nbsp; <a href="/" style="color:#57534E;text-decoration:none">Live Radar</a></p></body></html>`,
        {
          status: 410,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=600, s-maxage=3600",
            "X-InternPing-SSR": "company-gone",
          },
        }
      );
    }

    const { companyName, flagship } = resolved;
    // Uses partial index ix_internship_active_company + shared cached peer list (0 SQL GROUP BY scans!)
    const [jobsRes, peers] = await Promise.all([
      db
        .prepare(
          `SELECT id, company, role, role_zh, role_category, location, location_zh, salary, salary_min, salary_max, salary_period,
                  season_term, degree_level, visa_status, h1b_tier, logo_url, url, required_skills, last_verified_at, first_seen_at
           FROM internship
           WHERE ${ACTIVE_WHERE} AND company = ? COLLATE NOCASE
           ORDER BY first_seen_at DESC, id DESC
           LIMIT 120`
        )
        .bind(companyName)
        .all(),
      getTopPeerCompanies(db, ctx, companyName, 12),
    ]);

    const jobs = jobsRes?.results || [];
    const displayCompany = jobs[0]?.company || companyName;
    const zhDisplay = flagship?.zh || displayCompany;
    const logoPath = normalizeLogoPath(jobs.find((j) => j.logo_url)?.logo_url);
    const domain = extractDomainFromLogo(jobs.find((j) => j.logo_url)?.logo_url);
    const initials = String(displayCompany).replace(/[^a-zA-Z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
    const h1bTier = jobs.find((j) => j.h1b_tier)?.h1b_tier || null;
    const h1bInfo = h1bTier && H1B_META[h1bTier] ? H1B_META[h1bTier] : null;
    const lastMod = String(jobs[0]?.last_verified_at || jobs[0]?.first_seen_at || new Date().toISOString()).slice(0, 10);
    const payStats = computeHourlyStats(jobs);

    const catBreakdown = topCounts(
      jobs.map((j) => categoryToSlug(j.role_category, j)),
      5
    );
    const topLocations = topCounts(
      jobs.map((j) => String(j.location || "").split(/[;|]/)[0].trim()),
      6
    );
    const topSkills = topCounts(
      jobs.flatMap((j) =>
        String(j.required_skills || "")
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter(Boolean)
      ),
      10
    );

    const enUrl = `${SITE_URL}/companies/${canonicalSlug}`;
    const zhUrl = `${SITE_URL}/companies/${canonicalSlug}?lang=zh`;
    const canonicalUrl = isZh ? zhUrl : enUrl;

    const compGeo = buildHiringBriefAndFaq({
      jobs,
      totalCount: jobs.length,
      isZh,
      entityName: isZh ? zhDisplay : displayCompany,
      entityKind: "company",
      lastMod,
      payStats,
      topLocations,
      topSkills,
      h1bInfo,
    });
    const seasonLead = compGeo.seasonCounts.length
      ? compGeo.seasonCounts.slice(0, 2).map(([s]) => s).join(isZh ? "/" : " & ")
      : "2027 & 2026";
    const payLead = payStats.median
      ? isZh
        ? `披露时薪中位数 $${payStats.median}/hr（$${payStats.min}–$${payStats.max}/hr），`
        : `Disclosed pay median $${payStats.median}/hr ($${payStats.min}–$${payStats.max}/hr). `
      : "";

    const title = isZh
      ? `${zhDisplay} 北美实习岗位（${jobs.length} 个在招 · ${seasonLead}）— 时薪、门槛与官方直投 | InternPing`
      : `${displayCompany} Internships ${seasonLead} (${jobs.length} Open) — Pay, Timeline & Visa | InternPing`;
    const description = isZh
      ? `截至 ${lastMod} 核验 ${zhDisplay} 共 ${jobs.length} 个在招北美实习与 Co-op（${seasonLead}），${payLead}直连官方 ATS，附学历门槛、JD 签证原句与 H-1B 参考。`
      : `${jobs.length} verified open ${displayCompany} internships & co-ops (${seasonLead}, updated ${lastMod}). ${payLead}Direct official ATS links, degree eligibility, and USCIS H-1B history.`;

    const robots =
      jobs.length > 0
        ? "index, follow, max-image-preview:large, max-snippet:-1"
        : "noindex, follow";

    const jsonLdGraph = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": `${canonicalUrl}#webpage`,
          url: canonicalUrl,
          name: title,
          description,
          inLanguage: isZh ? "zh-Hans" : "en",
          dateModified: lastMod,
          isPartOf: { "@id": `${SITE_URL}/#website` },
          about: {
            "@type": "Organization",
            name: displayCompany,
            ...(logoPath ? { logo: `${SITE_URL}${logoPath}` } : {}),
            ...(domain ? { sameAs: `https://${domain}` } : {}),
          },
          ...(jobs.length ? { mainEntity: { "@id": `${canonicalUrl}#itemlist` } } : {}),
        },
        {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: isZh ? "InternPing 实习雷达" : "InternPing", item: isZh ? `${SITE_URL}/?lang=zh` : `${SITE_URL}/` },
            { "@type": "ListItem", position: 2, name: isZh ? "核心名企" : "Companies", item: `${SITE_URL}/companies${q}` },
            { "@type": "ListItem", position: 3, name: isZh ? zhDisplay : displayCompany, item: canonicalUrl },
          ],
        },
        ...(jobs.length
          ? [
              {
                "@type": "ItemList",
                "@id": `${canonicalUrl}#itemlist`,
                name: `${displayCompany} Open Internships`,
                numberOfItems: jobs.length,
                itemListElement: jobs.slice(0, 50).map((j, idx) => ({
                  "@type": "ListItem",
                  position: idx + 1,
                  url: `${SITE_URL}/jobs/${j.id}`,
                  name: `${displayCompany} — ${j.role}`,
                })),
              },
            ]
          : []),
        compGeo.faqJsonLd,
      ],
    };

    const payValueText = payStats.median
      ? `$${payStats.median}/hr`
      : payStats.disclosedCount > 0
      ? `${payStats.disclosedCount}`
      : isZh
      ? "以 JD 为准"
      : "Per JD";
    const paySubText = payStats.median
      ? `${isZh ? "披露区间" : "Disclosed"} $${payStats.min}–$${payStats.max}/hr`
      : payStats.disclosedCount > 0
      ? isZh
        ? "个岗位披露薪资"
        : "disclosed pay roles"
      : isZh
      ? "零虚构估算"
      : "No fabricated figures";

    const bodyHtml = `
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="/${q}">${isZh ? "首页" : "Home"}</a>
        <span>/</span>
        <a href="/companies${q}">${isZh ? "核心名企" : "Companies"}</a>
        <span>/</span>
        <span>${esc(isZh ? zhDisplay : displayCompany)}</span>
      </nav>

      <section class="card">
        <div class="hero-head">
          <div class="hero-left">
            <div class="logo-box">
              ${logoPath ? `<img src="${esc(logoPath)}" alt="${esc(displayCompany)} logo" width="42" height="42" onerror="this.remove()" />` : ""}
              <span style="position:absolute">${esc(initials)}</span>
            </div>
            <div style="min-width:0;flex:1">
              <div class="kicker">${esc(flagship?.sector || (isZh ? "核验招聘雇主" : "VERIFIED EMPLOYER"))} · ${isZh ? `更新于 ${lastMod}` : `UPDATED ${lastMod}`}</div>
              <h1>${isZh ? `${esc(zhDisplay)} 北美实习岗位（2027 / 2026）` : `${esc(displayCompany)} Internships & Co-ops`}</h1>
              <p class="lead">${esc(description)}</p>
            </div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat">
            <div class="stat-k">${isZh ? "核验在招岗位" : "Verified Open Roles"}</div>
            <div class="stat-v">${jobs.length}</div>
            <div class="stat-sub">${isZh ? "直连官方 ATS" : "Direct official ATS"}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "披露时薪中位数" : "Disclosed Pay Median"}</div>
            <div class="stat-v">${esc(payValueText)}</div>
            <div class="stat-sub">${esc(paySubText)}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "主要工作地点" : "Primary Locations"}</div>
            <div class="stat-v" style="font-size:15px">${esc(topLocations[0]?.[0] || "North America")}</div>
            <div class="stat-sub">${topLocations.length > 1 ? `${isZh ? "及" : "+"} ${topLocations.length - 1} ${isZh ? "个城市" : "more hubs"}` : isZh ? "详见具体岗位" : "See roles below"}</div>
          </div>
          <div class="stat">
            <div class="stat-k">${isZh ? "USCIS H-1B 历史参考" : "USCIS H-1B History"}</div>
            <div class="stat-v" style="font-size:15px">${esc(h1bInfo ? h1bInfo[isZh ? "shortZh" : "shortEn"] : isZh ? "未匹配记录" : "Unmatched")}</div>
            <div class="stat-sub">FY2020–FY2025</div>
          </div>
        </div>

        ${
          h1bInfo
            ? `<div class="disclaimer"><strong>${esc(h1bInfo[isZh ? "zh" : "en"])}</strong> — ${
                isZh
                  ? "仅反映雇主级历史 USCIS H-1B 审批趋势，不代表具体实习岗位的签证赞助承诺；请以各岗位 JD 签证原文为准。"
                  : "Company-level historical USCIS H-1B filing trend only — NOT a sponsorship guarantee for individual internship postings. Check each role's verbatim JD quote."
              }</div>`
            : ""
        }

        ${
          catBreakdown.length || topSkills.length
            ? `<div class="chips" style="margin-top:14px">
                ${catBreakdown
                  .map(([slug, cnt]) => {
                    const c = CATEGORY_CONFIGS[slug];
                    return c
                      ? `<a class="chip" href="/categories/${slug}${q}"><strong>${esc(isZh ? c.shortZh : c.shortEn)}</strong> (${cnt})</a>`
                      : "";
                  })
                  .join("")}
                ${topSkills
                  .slice(0, 8)
                  .map(([s]) => `<a class="chip" rel="nofollow" href="/?skill=${encodeURIComponent(s)}${isZh ? "&lang=zh" : ""}">${esc(s)}</a>`)
                  .join("")}
              </div>`
            : ""
        }

        <div class="cta-row">
          <a class="btn-primary" rel="nofollow" href="/?company=${encodeURIComponent(displayCompany)}${isZh ? "&lang=zh" : ""}">
            ${isZh ? `在交互式雷达中筛选 ${esc(displayCompany)} 岗位 →` : `Filter ${esc(displayCompany)} in Interactive Radar →`}
          </a>
          <a class="btn-secondary" href="/companies${q}">${isZh ? "全部核心名企" : "All Top Companies"}</a>
        </div>
      </section>

      ${compGeo.briefHtml}

      <section class="card" style="margin-top:18px">
        <div class="section-head">
          <div>
            <div class="section-label">${isZh ? "官方 ATS 实时在招清单" : "VERIFIED ACTIVE OPENINGS"}</div>
            <h2 class="section-title">${
              jobs.length
                ? isZh
                  ? `${esc(zhDisplay)} 当前 ${jobs.length} 个核验在招实习`
                  : `${jobs.length} Open ${esc(displayCompany)} Internships`
                : isZh
                ? `${esc(zhDisplay)} 当前暂无在招实习`
                : `No Active ${esc(displayCompany)} Internships Right Now`
            }</h2>
          </div>
        </div>
        <div class="job-list">
          ${
            jobs.length
              ? jobs.map((j) => renderJobRow(j, isZh, false)).join("")
              : `<p style="padding:18px 0;color:var(--muted)">${
                  isZh
                    ? `${esc(zhDisplay)} 当前招聘季窗口暂未开放新实习或已招满。InternPing 每日自动巡检官方招聘源，一旦开放将第一时间上架。你可以先浏览下方正在热招的同类科技名企。`
                    : `${esc(displayCompany)} currently has no open verified internships in this recruiting window. InternPing monitors official ATS feeds daily and will list new openings as soon as they go live.`
                }</p>`
          }
        </div>
      </section>

      ${compGeo.faqHtml}

      ${
        peers.length
          ? `<section class="card" style="margin-top:18px">
              <div class="section-head">
                <div>
                  <div class="section-label">${isZh ? "更多正在热招的核心名企" : "MORE ACTIVELY HIRING EMPLOYERS"}</div>
                  <h2 class="section-title">${isZh ? "探索其他在招名企实习" : "Explore Other Top Companies Hiring Interns"}</h2>
                </div>
                <a class="pill-btn" href="/companies${q}">${isZh ? "查看全部 →" : "View All →"}</a>
              </div>
              <div class="chips">
                ${peers
                  .map(
                    (p) =>
                      `<a class="chip" href="/companies/${esc(slugifyCompany(p.company))}${q}"><strong>${esc(p.company)}</strong> (${Number(p.cnt)})</a>`
                  )
                  .join("")}
              </div>
            </section>`
          : ""
      }`;

    const html = wrapHtml({
      isZh,
      title,
      description,
      enUrl,
      zhUrl,
      robots,
      jsonLdGraph,
      activeNav: "companies",
      bodyHtml,
      pageType: "company_ssr",
      trackLabel: canonicalSlug,
    });

    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=600, s-maxage=14400, stale-while-revalidate=86400",
        "X-InternPing-SSR": `company-${canonicalSlug}`,
      },
    });
  };

  return withEdgeCache(request, url, ctx, 14400, compute, {
    browserMaxAge: 600,
    swrSeconds: 86400,
    stripTrackingParams: true,
  });
}
