/**
 * InternPing (实习雷达) — Shared SEO Catalog & Slug Utilities (Zero-Dependency Module)
 *
 * Single source of truth shared across:
 *   - landing_pages.js (/categories/*, /companies/*)
 *   - job_pages.js (/jobs/:id JobPosting JSON-LD + breadcrumbs)
 *   - d1_optimizer.js (/sitemap.xml dynamic generation)
 */

export const SITE_URL = "https://internping.com";
export const CF_BEACON_TOKEN = "cccd289ffe33481a9f6ad17e76a2a4e6";
// GA4 Measurement ID for InternPing (Flanexus · properties/569466361)
export const GA4_MEASUREMENT_ID = "G-0SRGG1J8JX";
export const ACTIVE_WHERE = "status = 'active' AND job_type IN ('internship', 'co-op', 'fellowship')";

export const QUANT_FIRMS_LOWER = [
  "jane street",
  "jane street capital",
  "citadel",
  "citadel securities",
  "two sigma",
  "hudson river trading",
  "hrt",
  "jump trading",
  "optiver",
  "imc",
  "imc trading",
  "akuna capital",
  "drw",
  "susquehanna",
  "susquehanna international group",
  "sig",
  "virtu",
  "virtu financial",
  "millennium",
  "point72",
  "d.e. shaw",
  "de shaw",
  "deshaw",
  "five rings",
  "belvedere trading",
  "old mission",
  "flow traders",
  "wolverine trading",
  "maven securities",
  "bridgewater",
  "aqr",
  "tower research",
  "tower research capital",
  "worldquant",
  "schonfeld",
  "teza technologies",
  "dymon asia capital",
  "all options",
  "graviton",
  "balyasny",
  "xtx markets",
  "headlands technologies",
  "radix trading",
  "squarepoint",
  "squarepoint capital",
  "qube research & technologies",
  "qrt",
  "voleon",
  "renaissance technologies",
];

const QUANT_FIRMS_SQL_LIST = QUANT_FIRMS_LOWER.map((f) => `'${f.replace(/'/g, "''")}'`).join(",");

export const QUANT_SQL_PREDICATE = `(
  lower(role) NOT LIKE '%quantum%'
  AND lower(role) NOT LIKE '%trading card%'
  AND lower(role) NOT LIKE '%ux quant%'
  AND (
    lower(role) LIKE '%quantitative%'
    OR lower(role) LIKE '%quant %'
    OR lower(role) LIKE '% quant%'
    OR lower(role) LIKE '%algo%trading%'
    OR lower(role) LIKE '%systematic%trading%'
    OR lower(role) LIKE '%trader%'
    OR lower(role) LIKE '%sales & trading%'
    OR lower(role) LIKE '%sales and trading%'
    OR lower(company) IN (${QUANT_FIRMS_SQL_LIST})
  )
)`;

export const CATEGORY_CONFIGS = {
  "swe-intern": {
    slug: "swe-intern",
    roleCategory: "software_engineering",
    shortEn: "SWE Intern",
    shortZh: "软件工程 (SWE)",
    enTitle: "Software Engineering (SWE) Internships 2027 & 2026",
    zhTitle: "北美软件工程（SWE）实习岗位（2027 / 2026）",
    enH1: "Software Engineering (SWE) Internships",
    zhH1: "北美软件工程（SWE）实习岗位",
    enDesc:
      "Verified North America Software Engineering (SWE) internships and co-ops for 2027 & 2026 — direct employer ATS links, disclosed hourly pay, degree eligibility, and verbatim F-1 visa quotes.",
    zhDesc:
      "实时追踪北美大厂与独角兽软件工程（SWE）实习及 Co-op 岗位（2027/2026），100% 直连官方 ATS，披露真实时薪、学历要求与 F-1 签证原文。",
    enIntro:
      "Daily-verified backend, frontend, systems, infrastructure, mobile, and full-stack software engineering internships across North America. Every listing links directly to the employer's official ATS.",
    zhIntro:
      "每日直连官方 ATS 核验的北美后端、前端、系统基础设施、移动端与全栈软件工程实习岗位，零广告、免登录、无虚构数据。",
    radarHrefEn: "/?cat=software_engineering",
    radarHrefZh: "/?cat=software_engineering&lang=zh",
    whereSql: "role_category = 'software_engineering'",
    priority: "0.92",
  },
  "ai-intern": {
    slug: "ai-intern",
    roleCategory: "ai_ml",
    shortEn: "AI / ML Intern",
    shortZh: "AI / 机器学习",
    enTitle: "AI & Machine Learning Internships 2027 & 2026",
    zhTitle: "北美 AI 与机器学习实习岗位（2027 / 2026）",
    enH1: "AI & Machine Learning Internships",
    zhH1: "北美 AI 与机器学习实习岗位",
    enDesc:
      "Verified North America AI, Machine Learning, LLM, Computer Vision & Robotics internships for BS, MS & PhD students — direct official ATS links, transparent hourly pay, and USCIS H-1B employer context.",
    zhDesc:
      "实时聚合北美 AI、机器学习、大模型（LLM）、计算机视觉与机器人实习岗位，面向本/硕/博及国际生，直连官方招聘页并披露真实时薪与签证信息。",
    enIntro:
      "Audited Machine Learning Engineer, Generative AI, LLM Systems, NLP, Computer Vision, and Autonomous Systems internships verified directly from official company career portals and ATS feeds.",
    zhIntro:
      "涵盖机器学习工程师、生成式 AI、大模型系统、NLP、计算机视觉与自动驾驶方向，全部来自官方招聘渠道每日核验。",
    radarHrefEn: "/?cat=ai_ml",
    radarHrefZh: "/?cat=ai_ml&lang=zh",
    whereSql: "role_category = 'ai_ml'",
    priority: "0.92",
  },
  "quant-intern": {
    slug: "quant-intern",
    roleCategory: null,
    shortEn: "Quant Intern",
    shortZh: "量化 / 交易 (Quant)",
    enTitle: "Quant, Quantitative Research & Trading Internships 2027 & 2026",
    zhTitle: "北美量化研究、量化开发与交易（Quant）实习岗位（2027 / 2026）",
    enH1: "Quant, Quantitative Research & Trading Internships",
    zhH1: "北美量化（Quant）研究、开发与交易实习",
    enDesc:
      "Verified Quantitative Research, Quantitative Developer, Systematic Trading & Quant Analytics internships at prop trading firms, hedge funds, and investment banks — direct ATS links and disclosed pay.",
    zhDesc:
      "实时追踪北美自营交易机构、对冲基金与投行的量化研究（QR）、量化开发（QD）及量化交易（QT）实习岗位，直连官方 ATS，零中介零广告。",
    enIntro:
      "Focused exclusively on Quantitative Research, Quantitative Engineering, Algorithmic Trading, and Systematic Strategies internships — filtered to exclude unrelated non-finance matches.",
    zhIntro:
      "精准筛选量化研究、量化开发、程序化交易与金融建模实习岗位，自动剔除非量化噪音，直连机构官方招聘页。",
    radarHrefEn: "/?q=quantitative",
    radarHrefZh: "/?q=quantitative&lang=zh",
    whereSql: QUANT_SQL_PREDICATE,
    priority: "0.92",
  },
  "data-intern": {
    slug: "data-intern",
    roleCategory: "data_analytics",
    shortEn: "Data Science Intern",
    shortZh: "数据科学与分析",
    enTitle: "Data Science, Analytics & Data Engineering Internships 2027 & 2026",
    zhTitle: "北美数据科学、数据分析与数据工程实习岗位（2027 / 2026）",
    enH1: "Data Science & Analytics Internships",
    zhH1: "北美数据科学与分析实习岗位",
    enDesc:
      "Verified North America Data Science, Product Analytics, Business Intelligence & Data Engineering internships — direct ATS apply links, disclosed hourly pay, and F-1 visa quotes.",
    zhDesc:
      "北美数据科学、商业分析与数据工程在招实习实时列表，直连官方 ATS，提供透明时薪、学历要求与 F-1 签证原文摘录。",
    enIntro:
      "Live verified openings across Data Science, Data Engineering, Analytics, and Applied Statistics teams at North American tech and enterprise employers.",
    zhIntro:
      "覆盖北美科技与企业团队的数据科学、数据工程、产品分析与统计建模实习岗位，每日自动核验链接有效性。",
    radarHrefEn: "/?cat=data_analytics",
    radarHrefZh: "/?cat=data_analytics&lang=zh",
    whereSql: "role_category = 'data_analytics'",
    priority: "0.88",
  },
  "research-intern": {
    slug: "research-intern",
    roleCategory: "research",
    shortEn: "Research Intern",
    shortZh: "科研 / 应用科学家",
    enTitle: "Research Scientist & Applied Science Internships (MS / PhD) 2027 & 2026",
    zhTitle: "北美科研、研究科学家与应用科学实习岗位（硕/博 2027 / 2026）",
    enH1: "Research & Applied Science Internships",
    zhH1: "北美科研与应用科学家实习岗位",
    enDesc:
      "Verified North America Research Intern, Research Scientist & Applied Science internships for Master's and PhD candidates across industrial AI labs, robotics, semiconductors, and biotech.",
    zhDesc:
      "面向硕士与博士在读生的北美工业界实验室科研实习（Research / Applied Scientist），覆盖 AI、机器人、半导体与生物计算，直连官方招聘页。",
    enIntro:
      "Curated research internships at industrial labs and R&D organizations covering AI, Systems, Semiconductors, Robotics, and Computational Science.",
    zhIntro:
      "精选工业界研究院与研发实验室的科研及应用科学家实习岗位，涵盖 AI、系统架构、芯片半导体与前沿计算领域。",
    radarHrefEn: "/?cat=research",
    radarHrefZh: "/?cat=research&lang=zh",
    whereSql: "role_category = 'research'",
    priority: "0.88",
  },
};

export const CATEGORY_ORDER = [
  "swe-intern",
  "ai-intern",
  "quant-intern",
  "data-intern",
  "research-intern",
];

export const CATEGORY_SLUG_ALIASES = {
  swe: "swe-intern",
  "software-engineering": "swe-intern",
  software_engineering: "swe-intern",
  "software-engineer": "swe-intern",
  ai: "ai-intern",
  "ai-ml": "ai-intern",
  ai_ml: "ai-intern",
  ml: "ai-intern",
  "machine-learning": "ai-intern",
  quant: "quant-intern",
  quantitative: "quant-intern",
  trading: "quant-intern",
  data: "data-intern",
  "data-science": "data-intern",
  "data-analytics": "data-intern",
  data_analytics: "data-intern",
  research: "research-intern",
  "research-science": "research-intern",
  phd: "research-intern",
};

export const FLAGSHIP_COMPANIES = {
  palantir: { name: "Palantir", zh: "Palantir", sector: "AI & Data Infrastructure" },
  nvidia: { name: "NVIDIA", zh: "英伟达 (NVIDIA)", sector: "AI & Semiconductors" },
  amazon: { name: "Amazon", zh: "亚马逊 (Amazon)", sector: "Cloud & Tech" },
  microsoft: { name: "Microsoft", zh: "微软 (Microsoft)", sector: "Cloud & AI" },
  google: { name: "Google", zh: "谷歌 (Google)", sector: "Big Tech & AI" },
  meta: { name: "Meta", zh: "Meta", sector: "Big Tech & AI" },
  apple: { name: "Apple", zh: "苹果 (Apple)", sector: "Hardware & Software" },
  tiktok: { name: "TikTok", zh: "TikTok / 字节跳动", sector: "Consumer Tech & AI" },
  tesla: { name: "Tesla", zh: "特斯拉 (Tesla)", sector: "Autonomous & Robotics" },
  waymo: { name: "Waymo", zh: "Waymo", sector: "Autonomous Driving" },
  stripe: { name: "Stripe", zh: "Stripe", sector: "Fintech Infrastructure" },
  robinhood: { name: "Robinhood", zh: "Robinhood", sector: "Fintech" },
  spacex: { name: "SpaceX", zh: "SpaceX", sector: "Aerospace & Systems" },
  adobe: { name: "Adobe", zh: "Adobe", sector: "Creative Cloud & AI" },
  qualcomm: { name: "Qualcomm", zh: "高通 (Qualcomm)", sector: "Semiconductors" },
  salesforce: { name: "Salesforce", zh: "Salesforce", sector: "Enterprise Cloud" },
  databricks: { name: "Databricks", zh: "Databricks", sector: "Data & AI" },
  "scale-ai": { name: "Scale AI", zh: "Scale AI", sector: "AI Infrastructure" },
  cloudflare: { name: "Cloudflare", zh: "Cloudflare", sector: "Edge Cloud & Security" },
  figma: { name: "Figma", zh: "Figma", sector: "Design Tools" },
  pinterest: { name: "Pinterest", zh: "Pinterest", sector: "Consumer Tech" },
  "capital-one": { name: "Capital One", zh: "第一资本 (Capital One)", sector: "Fintech & Banking" },
  "jp-morgan-chase": { name: "JP Morgan Chase", zh: "摩根大通 (JPMorgan)", sector: "Investment Banking & Quant" },
  "goldman-sachs": { name: "Goldman Sachs", zh: "高盛 (Goldman Sachs)", sector: "Investment Banking & Quant" },
  "morgan-stanley": { name: "Morgan Stanley", zh: "摩根士丹利 (Morgan Stanley)", sector: "Investment Banking & Tech" },
  citi: { name: "Citi", zh: "花旗 (Citi)", sector: "Markets & Banking" },
  point72: { name: "Point72", zh: "Point72", sector: "Hedge Fund & Quant" },
  "imc-trading": { name: "IMC Trading", zh: "IMC Trading", sector: "Quant Trading" },
  "jane-street": { name: "Jane Street", zh: "简街 (Jane Street)", sector: "Quant Trading" },
  citadel: { name: "Citadel", zh: "城堡 (Citadel)", sector: "Hedge Fund & Quant" },
  "two-sigma": { name: "Two Sigma", zh: "Two Sigma", sector: "Quant & AI" },
  "hudson-river-trading": { name: "Hudson River Trading", zh: "Hudson River Trading (HRT)", sector: "Quant Trading" },
  intel: { name: "Intel", zh: "英特尔 (Intel)", sector: "Semiconductors" },
  bosch: { name: "Bosch", zh: "博世 (Bosch)", sector: "Engineering & Mobility" },
  "rockwell-automation": { name: "Rockwell Automation", zh: "罗克韦尔自动化", sector: "Industrial Automation" },
  "western-digital": { name: "Western Digital", zh: "西部数据 (Western Digital)", sector: "Storage & Hardware" },
  lightmatter: { name: "Lightmatter", zh: "Lightmatter", sector: "Photonic AI Chips" },
  synopsys: { name: "Synopsys", zh: "新思科技 (Synopsys)", sector: "EDA & Semiconductors" },
  asml: { name: "ASML", zh: "ASML", sector: "Semiconductor Lithography" },
  globalfoundries: { name: "GlobalFoundries", zh: "格芯 (GlobalFoundries)", sector: "Semiconductors" },
  "samsung-research-america": { name: "Samsung Research America", zh: "三星北美研究院", sector: "AI & R&D" },
  zoox: { name: "Zoox", zh: "Zoox", sector: "Autonomous Mobility" },
  anduril: { name: "Anduril", zh: "Anduril", sector: "Defense Tech & Autonomy" },
  duolingo: { name: "Duolingo", zh: "多邻国 (Duolingo)", sector: "EdTech & AI" },
  ramp: { name: "Ramp", zh: "Ramp", sector: "Fintech" },
  "applied-materials": { name: "Applied Materials", zh: "应用材料 (Applied Materials)", sector: "Semiconductors" },
  "toyota-research-institute": { name: "Toyota Research Institute", zh: "丰田研究院 (TRI)", sector: "Robotics & AI" },
  skydio: { name: "Skydio", zh: "Skydio", sector: "Autonomous Drones" },
  "shield-ai": { name: "Shield AI", zh: "Shield AI", sector: "Autonomy & AI" },
  "intercontinental-exchange": { name: "Intercontinental Exchange", zh: "洲际交易所 (ICE)", sector: "Financial Exchanges" },
  "qube-research-and-technologies": { name: "Qube Research & Technologies", zh: "Qube Research (QRT)", sector: "Quant Hedge Fund" },
  "teza-technologies": { name: "Teza Technologies", zh: "Teza Technologies", sector: "Quant Trading" },
  schonfeld: { name: "Schonfeld", zh: "Schonfeld", sector: "Multi-Manager Hedge Fund" },
  openai: { name: "OpenAI", zh: "OpenAI", sector: "Frontier AI" },
  anthropic: { name: "Anthropic", zh: "Anthropic", sector: "Frontier AI" },
  uber: { name: "Uber", zh: "优步 (Uber)", sector: "Mobility & Tech" },
  netflix: { name: "Netflix", zh: "奈飞 (Netflix)", sector: "Streaming & Tech" },
  oracle: { name: "Oracle", zh: "甲骨文 (Oracle)", sector: "Cloud & Databases" },
  cisco: { name: "Cisco", zh: "思科 (Cisco)", sector: "Networking & Security" },
  "royal-bank-of-canada": { name: "Royal Bank of Canada", zh: "加拿大皇家银行 (RBC)", sector: "Banking & Tech" },
  genentech: { name: "Genentech", zh: "基因泰克 (Genentech)", sector: "Biotech & AI" },
  marvell: { name: "Marvell", zh: "美满电子 (Marvell)", sector: "Semiconductors" },
  nintendo: { name: "Nintendo", zh: "任天堂 (Nintendo)", sector: "Gaming & Tech" },
  "lucid-motors": { name: "Lucid Motors", zh: "Lucid Motors", sector: "EV & Autonomy" },
  "general-motors": { name: "General Motors", zh: "通用汽车 (GM)", sector: "Automotive & Software" },
};

export const COMPANY_SLUG_ALIASES = {
  jpmorgan: "jp-morgan-chase",
  "jpmorgan-chase": "jp-morgan-chase",
  jpmc: "jp-morgan-chase",
  jpm: "jp-morgan-chase",
  nvda: "nvidia",
  msft: "microsoft",
  aws: "amazon",
  fb: "meta",
  facebook: "meta",
  bytedance: "tiktok",
  imc: "imc-trading",
  qrt: "qube-research-and-technologies",
  hrt: "hudson-river-trading",
  rbc: "royal-bank-of-canada",
  gm: "general-motors",
  ice: "intercontinental-exchange",
  tri: "toyota-research-institute",
  sra: "samsung-research-america",
};

export function slugifyCompany(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function isQuantJob(job) {
  const role = String(job?.role || "").toLowerCase();
  const company = String(job?.company || "").toLowerCase();
  if (role.includes("quantum") || role.includes("trading card") || role.includes("ux quant")) {
    return false;
  }
  if (QUANT_FIRMS_LOWER.includes(company)) return true;
  return (
    role.includes("quantitative") ||
    /(?:^|\s)quant(?:\s|$|-)/.test(role) ||
    /algo.*trading/.test(role) ||
    /systematic.*trading/.test(role) ||
    role.includes("trader") ||
    role.includes("sales & trading") ||
    role.includes("sales and trading")
  );
}

export function categoryToSlug(roleCategory, job = null) {
  if (job && isQuantJob(job)) return "quant-intern";
  const map = {
    software_engineering: "swe-intern",
    ai_ml: "ai-intern",
    data_analytics: "data-intern",
    research: "research-intern",
  };
  return map[roleCategory] || "swe-intern";
}
