import { useState, useEffect, useCallback, useRef } from 'react';

export const LANG_STORAGE_KEY = 'ia_lang_v1';

export function getInitialLanguage() {
  if (typeof window === 'undefined') return 'en';
  try {
    const sp = new URLSearchParams(window.location.search);
    const urlLang = (sp.get('lang') || '').toLowerCase();
    if (urlLang === 'zh' || urlLang === 'zh-cn') return 'zh';
    if (urlLang === 'en') return 'en';
    const stored = (window.localStorage.getItem(LANG_STORAGE_KEY) || '').toLowerCase();
    if (stored === 'zh' || stored === 'en') return stored;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function useLanguage() {
  const [lang, setLangState] = useState(getInitialLanguage);

  const setLang = useCallback((next) => {
    const normalized = next === 'zh' ? 'zh' : 'en';
    setLangState(normalized);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, normalized);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'zh' ? 'en' : 'zh');
  }, [lang, setLang]);

  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const targetHtmlLang = lang === 'zh' ? 'zh-Hans' : 'en';
    const isInitial = !hasMountedRef.current;
    hasMountedRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    const hasFilterQuery = [
      'cat',
      'term',
      'visa',
      'h1b',
      'sal',
      'location',
      'degree',
      'company',
      'skill',
      'q',
    ].some((k) => sp.has(k));
    const prevLang = document.documentElement.lang;
    document.documentElement.lang = targetHtmlLang;
    if (isInitial && (hasFilterQuery || prevLang === targetHtmlLang)) {
      return;
    }
    if (!hasFilterQuery) {
      document.title =
        lang === 'zh'
          ? 'InternPing · 实习雷达 — 北美科技、AI 与量化实习实时监控（2027/2026）'
          : 'InternPing · 实习雷达 — Verified North America Tech, AI & Quant Internships';
    }
  }, [lang]);

  return [lang, setLang, toggleLang];
}

// Official / widely accepted Chinese names for well-known employers
export const COMPANY_ZH_NAMES = {
  microsoft: '微软',
  google: '谷歌',
  apple: '苹果',
  amazon: '亚马逊',
  nvidia: '英伟达',
  tesla: '特斯拉',
  bytedance: '字节跳动',
  'goldman sachs': '高盛',
  'morgan stanley': '摩根士丹利',
  'jpmorgan chase': '摩根大通',
  jpmorgan: '摩根大通',
  'capital one': '第一资本',
  citadel: '城堡投资',
  'jane street': '简街',
  'two sigma': '双西格玛',
  blackrock: '贝莱德',
  qualcomm: '高通',
  intel: '英特尔',
  oracle: '甲骨文',
  netflix: '奈飞',
  walmart: '沃尔玛',
  'walmart global tech': '沃尔玛科技',
  'bank of america': '美国银行',
  'deutsche bank': '德意志银行',
  barclays: '巴克莱',
  citi: '花旗',
  citibank: '花旗银行',
  boeing: '波音',
  'lockheed martin': '洛克希德·马丁',
  'northrop grumman': '诺斯罗普·格鲁曼',
  'general dynamics': '通用动力',
  'general dynamics mission systems': '通用动力任务系统',
  cisco: '思科',
  uber: '优步',
  airbnb: '爱彼迎',
  paypal: '贝宝',
  linkedin: '领英',
  siemens: '西门子',
  bosch: '博世',
  sony: '索尼',
  samsung: '三星',
  'rockwell automation': '罗克韦尔自动化',
  'bank of montreal': '蒙特利尔银行',
  salesforce: '赛富时',
  'american express': '美国运通',
  mastercard: '万事达',
  'wells fargo': '富国银行',
  fidelity: '富达投资',
  'fidelity investments': '富达投资',
  'charles schwab': '嘉信理财',
  expedia: '亿客行',
  'expedia group': '亿客行集团',
  'general motors': '通用汽车',
  ford: '福特',
  'ford motor company': '福特汽车',
  honeywell: '霍尼韦尔',
  'texas instruments': '德州仪器',
  broadcom: '博通',
  micron: '美光科技',
  'micron technology': '美光科技',
  'applied materials': '应用材料',
  'hewlett packard enterprise': '慧与 (HPE)',
  'dell technologies': '戴尔科技',
  deloitte: '德勤',
  pwc: '普华永道',
  ey: '安永',
  kpmg: '毕马威',
  accenture: '埃森哲',
  mckinsey: '麦肯锡',
  'boston consulting group': '波士顿咨询 (BCG)',
  'disney': '迪士尼',
  'the walt disney company': '迪士尼',
  bloomberg: '彭博',
  'thomson reuters': '汤森路透',
  'electronic arts': '艺电 (EA)',
  'interactive brokers': '盈透证券',
  'hudson river trading': '哈德逊河交易',
  'point72': 'Point72 资产管理',
  'ubs': '瑞银',
  'hsbc': '汇丰',
  'rbc': '加拿大皇家银行',
  'td bank': '道明银行',
  'shopify': 'Shopify',
  'stripe': 'Stripe',
  'databricks': 'Databricks',
  'snowflake': 'Snowflake',
  'cloudflare': 'Cloudflare',
  'spacex': 'SpaceX',
  'nasa': 'NASA 美国宇航局',
};

export function formatCompanyName(company, lang, compact = false) {
  const raw = String(company || '').trim();
  if (!raw || lang !== 'zh') return raw;
  const zh = COMPANY_ZH_NAMES[raw.toLowerCase()];
  if (!zh || zh === raw) return raw;
  return compact ? zh : `${zh} (${raw})`;
}

export function getCompanyFullTitle(company, lang) {
  const raw = String(company || '').trim();
  if (!raw || lang !== 'zh') return raw;
  const zh = COMPANY_ZH_NAMES[raw.toLowerCase()];
  if (!zh || zh === raw) return raw;
  return `${zh} (${raw})`;
}

export function getJobRole(internship, lang) {
  if (!internship) return '';
  if (lang === 'zh' && internship.role_zh) return internship.role_zh;
  return internship.role || '';
}

export function getJobLocation(internship, lang) {
  if (!internship) return lang === 'zh' ? '美国' : 'United States';
  if (lang === 'zh' && internship.location_zh) return internship.location_zh;
  return internship.location || (lang === 'zh' ? '美国' : 'United States');
}

export function formatSalaryLocalized(salary, lang) {
  if (!salary) return '';
  const raw = String(salary);
  if (lang !== 'zh') return raw;
  return raw
    .replace(/\/hr\b/gi, '/小时')
    .replace(/\/hour\b/gi, '/小时')
    .replace(/\/mo\b/gi, '/月')
    .replace(/\/month\b/gi, '/月')
    .replace(/\/yr\b/gi, '/年')
    .replace(/\/year\b/gi, '/年');
}

export function getLocalizedExtractionEvidence(internship, lang) {
  const parse = (raw) => {
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      return obj && typeof obj === 'object' ? obj : null;
    } catch {
      return null;
    }
  };
  const enObj = parse(internship?.extraction_evidence);
  if (lang !== 'zh') return enObj;
  const zhObj = parse(internship?.extraction_evidence_zh);
  if (!zhObj) return enObj;
  return {
    salary_quote: zhObj.salary_quote || enObj?.salary_quote || null,
    required_skills_quote: zhObj.required_skills_quote || enObj?.required_skills_quote || null,
    preferred_skills_quote: zhObj.preferred_skills_quote || enObj?.preferred_skills_quote || null,
  };
}

export function getLocalizedEvidenceText(internship, field, lang) {
  if (!internship) return null;
  if (lang === 'zh') {
    const zhVal = internship[`${field}_zh`];
    if (zhVal) return zhVal;
  }
  return internship[field] || null;
}

export function formatDateLocalized(dateString, lang, withTime = false) {
  if (!dateString) return null;
  try {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return null;
    if (withTime) {
      return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: lang !== 'zh',
      });
    }
    return date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return null;
  }
}

export function getH1bMetaLocalized(h1bHistory, lang) {
  if (!h1bHistory) return null;
  if (lang !== 'zh') return h1bHistory;
  const map = {
    high_volume: {
      tier: 'high_volume',
      label: 'H-1B 历史记录：高频赞助雇主',
      short_label: 'H-1B 高频',
      source: 'USCIS H-1B 雇主数据库 (FY2020–FY2025)',
      disclaimer: '仅代表企业历史 USCIS H-1B 获批趋势，不构成当前实习岗位的签证赞助承诺。',
    },
    active: {
      tier: 'active',
      label: 'H-1B 历史记录：活跃赞助雇主',
      short_label: 'H-1B 活跃',
      source: 'USCIS H-1B 雇主数据库 (FY2020–FY2025)',
      disclaimer: '仅代表企业历史 USCIS H-1B 获批趋势，不构成当前实习岗位的签证赞助承诺。',
    },
    rare_or_restricted: {
      tier: 'rare_or_restricted',
      label: 'H-1B 历史记录：极少赞助 / 国防受限',
      short_label: 'H-1B 极少',
      source: 'USCIS H-1B 雇主数据库 (FY2020–FY2025)',
      disclaimer: '仅代表企业历史 USCIS H-1B 趋势；国防/联邦相关雇主通常要求美国公民身份或 ITAR 资格。',
    },
  };
  return map[h1bHistory.tier] || h1bHistory;
}

export const STAGE_LABELS = {
  en: {
    Applied: 'Applied',
    OA: 'OA',
    Interview: 'Interview',
    Offer: 'Offer',
    Rejected: 'Rejected',
  },
  zh: {
    Applied: '已投递',
    OA: '笔试 OA',
    Interview: '面试中',
    Offer: '已拿 Offer',
    Rejected: '已拒',
  },
};

export const DEGREE_CHIP_LABELS = {
  en: {
    bachelors: 'BS / Undergrad',
    masters: "MS / Master's",
    phd: 'PhD',
    underclassmen: 'Underclassmen',
    phd_only: 'PhD Only',
    masters_only: "Master's Only",
    bs_ms: 'BS / MS',
    ms_phd: 'MS / PhD',
    bs_ms_phd: 'BS / MS / PhD',
    unspecified: 'Unstated',
  },
  zh: {
    bachelors: '本科',
    masters: '硕士',
    phd: '博士',
    underclassmen: '大一/大二',
    phd_only: '仅限博士',
    masters_only: '仅限硕士',
    bs_ms: '本/硕',
    ms_phd: '硕/博',
    bs_ms_phd: '本/硕/博',
    unspecified: '未注明',
  },
};

export const DEGREE_SHORT_LABELS = {
  en: {
    underclassmen: 'Fr/So',
    bachelors: 'BS',
    bs_ms: 'BS/MS',
    masters: 'MS',
    ms_phd: 'MS/PhD',
    phd: 'PhD',
    bs_ms_phd: 'BS/MS/PhD',
  },
  zh: {
    underclassmen: '大一/大二',
    bachelors: '本科',
    bs_ms: '本/硕',
    masters: '硕士',
    ms_phd: '硕/博',
    phd: '博士',
    bs_ms_phd: '本/硕/博',
  },
};

export const CATEGORY_LABELS = {
  en: {
    software_engineering: 'Software Eng',
    ai_ml: 'AI / ML',
    data_analytics: 'Data Science',
    research: 'Research',
    other: 'Quant / PM / HW',
    unclassified: 'General / Other',
  },
  zh: {
    software_engineering: '软件工程',
    ai_ml: 'AI / 机器学习',
    data_analytics: '数据科学',
    research: '科研',
    other: '量化 / 产品 / 硬件',
    unclassified: '综合 / 其他',
  },
};

export const CARD_CATEGORY_LABELS = {
  en: {
    ai_ml: 'AI / ML',
    software_engineering: 'SWE',
    data_analytics: 'Data',
    research: 'Research',
    other: 'Quant / PM',
  },
  zh: {
    ai_ml: 'AI / 机器学习',
    software_engineering: '软件工程',
    data_analytics: '数据',
    research: '科研',
    other: '量化 / 产品',
  },
};

export const JOB_TYPE_LABELS = {
  en: {
    internship: 'Internship',
    'co-op': 'Co-op',
    fellowship: 'Fellowship',
    new_grad_full_time: 'New Grad',
    other_student_program: 'Student Program',
  },
  zh: {
    internship: '实习',
    'co-op': 'Co-op 实习',
    fellowship: '研究实习',
    new_grad_full_time: '校招全职',
    other_student_program: '学生项目',
  },
};

export const SEASON_TERM_LABELS = {
  en: {
    summer_2027: 'Summer 2027',
    winter_spring_2027: 'W/S 2027',
    fall_2027: 'Fall 2027',
    fall_2026: 'Fall 2026',
    summer_2026: 'Summer 2026',
    rolling: 'Rolling',
  },
  zh: {
    summer_2027: '2027 暑期',
    winter_spring_2027: '2027 冬/春',
    fall_2027: '2027 秋季',
    fall_2026: '2026 秋季',
    summer_2026: '2026 暑期',
    rolling: '滚动招录',
  },
};

export const TERM_CHIP_LABELS = {
  en: {
    summer_2027: 'Summer 2027',
    winter_spring_2027: 'Winter / Spring 2027',
    fall_2027: 'Fall 2027',
    summer_2026: 'Summer 2026',
    fall_2026: 'Fall 2026',
  },
  zh: {
    summer_2027: '2027 暑期',
    winter_spring_2027: '2027 冬/春季',
    fall_2027: '2027 秋季',
    summer_2026: '2026 暑期',
    fall_2026: '2026 秋季',
  },
};

export const REGION_LABELS = {
  en: {
    '': 'All Regions',
    north_america: 'US & Canada',
    us: 'U.S. Only',
    canada: 'Canada Only',
    international: 'International',
  },
  zh: {
    '': '全部地区',
    north_america: '美加地区',
    us: '仅限美国',
    canada: '仅限加拿大',
    international: '国际地区',
  },
};

export const SOURCE_TIER_TEXT = {
  en: {
    official_api: 'Official API',
    public_ats: 'Public ATS',
    official_portal: 'Official Portal',
    community_verified: 'Verified',
  },
  zh: {
    official_api: '官方 API',
    public_ats: '官方 ATS',
    official_portal: '官网直采',
    community_verified: '社区核验',
  },
};

export const VISA_TEXT = {
  en: {
    sponsorship_explicitly_supported: {
      label: 'Sponsor OK',
      shortLabel: 'Sponsor OK',
      fullLabel: 'Sponsorship Explicitly Supported',
      defaultNote: 'Current posting explicitly supports visa sponsorship or F-1/CPT/OPT work authorization.',
    },
    explicitly_restricted: {
      label: 'U.S. Citizen / No Sponsor',
      shortLabel: 'Citizen / No Sp.',
      fullLabel: 'Explicitly Restricted',
      defaultNote: 'Posting explicitly requires U.S. citizenship/clearance or states no visa sponsorship.',
    },
    needs_review: {
      label: 'Visa Review',
      shortLabel: 'Visa Review',
      fullLabel: 'Needs Review',
      defaultNote: 'Posting contains conditional or conflicting work authorization statements.',
    },
    not_specified: {
      label: 'Visa Unstated',
      shortLabel: 'Unstated',
      fullLabel: 'Not Specified in JD',
      defaultNote: 'No explicit visa sponsorship or citizenship restriction stated in this posting.',
    },
  },
  zh: {
    sponsorship_explicitly_supported: {
      label: '支持签证赞助',
      shortLabel: '支持赞助',
      fullLabel: 'JD 明确支持签证赞助',
      defaultNote: '当前职位 JD 明确说明支持签证赞助或 F-1/CPT/OPT 工作授权。',
    },
    explicitly_restricted: {
      label: '限美籍 / 不赞助',
      shortLabel: '限美籍/不赞助',
      fullLabel: '明确受限（仅美籍 / 不赞助）',
      defaultNote: '当前职位 JD 明确要求美国公民身份、安全审查，或声明不提供签证赞助。',
    },
    needs_review: {
      label: '签证待核实',
      shortLabel: '待核实',
      fullLabel: '需进一步核实',
      defaultNote: '当前职位包含附带条件或存在冲突的工作授权表述。',
    },
    not_specified: {
      label: '未提及签证',
      shortLabel: '未注明',
      fullLabel: 'JD 未提及签证限制',
      defaultNote: '当前职位 JD 中未明确提及签证赞助政策或公民身份限制。',
    },
  },
};

export const LOCATION_FILTER_DISPLAY = {
  en: {
    Remote: 'Remote',
    'San Francisco': 'SF Bay Area',
    'New York': 'NYC Metro',
    Seattle: 'Seattle Metro',
    Austin: 'Austin & Texas',
    Boston: 'Boston Metro',
    Chicago: 'Chicago Metro',
    Canada: 'Canada',
  },
  zh: {
    Remote: '远程办公',
    'San Francisco': '旧金山湾区',
    'New York': '纽约都会区',
    Seattle: '西雅图都会区',
    Austin: '奥斯汀与得州',
    Boston: '波士顿都会区',
    Chicago: '芝加哥都会区',
    Canada: '加拿大',
  },
};

export const UI_TEXT = {
  en: {
    seasonBadge: '2027 Season',
    rssButtonTitle: 'Real-Time RSS 2.0 Feed for Discord, Slack, or RSS Readers',
    githubTitle: 'GitHub Repository',
    toggleDarkMode: 'Toggle Dark Mode',
    switchLangTitle: 'Switch language (EN / 中文)',
    heroEyebrow: 'Direct ATS Feeds · Verbatim JD Evidence · Zero Fabricated Scores',
    heroTitle: 'Verified North America Tech Internships',
    heroSubtitle:
      'Auditable real-time radar across Tech, AI, and Quant. Transparent compensation, degree requirements, and USCIS H-1B context — without ads or login walls.',
    topEmployersHeading: 'Top Active Hiring Employers · Click to filter openings',
    activeOpeningsSuffix: 'active openings',
    searchPlaceholder: 'Search role, company, stack, or city... (e.g. NVIDIA, PyTorch, NYC)',
    pressSlashToSearch: 'Press / to search',
    clearSearch: 'Clear search',
    searchBtn: 'Search',
    trending: 'Trending',
    filtersTitle: 'Filters',
    activeCountSuffix: 'active',
    savedLocally: 'Saved locally',
    savedLocallyTitle: 'Saved in this browser so returning visits keep your degree, region & international preferences automatically',
    hideCitizenBtn: 'Hide Citizen / Clearance',
    hideCitizenTitle: 'Remembered across visits: hides postings requiring U.S. Citizenship, Security Clearance, or ITAR',
    hideDefenseBtn: 'Hide Defense / ITAR',
    hideDefenseTitle: 'Remembered across visits: hides defense/federal/ITAR employers (e.g. SpaceX, Shield AI, Lockheed, Booz Allen)',
    resetBtn: 'Reset',
    presets: 'Presets',
    sinceLastVisit: 'Since Last Visit',
    last48hDrops: 'Last 48h Drops',
    degreeLevelLabel: 'Degree Level',
    locationMetroLabel: 'Location & Metro',
    workAuthLabel: 'Work Auth / Visa',
    compensationLabel: 'Compensation',
    roleCategoryLabel: 'Role Category',
    skillsLabel: 'Skills',
    skillsAndSuffix: 'AND',
    skillsTitle: 'Select multiple skills to find postings requiring all selected skills',
    // LiveStatsBanner
    liveRadar: 'Live Radar',
    auditPassed: 'Audit Passed',
    auditPassedTooltip: (n) =>
      `Stratified Audit Passed (n=${n}): 100% Valid Detail URLs · 100% Internship Accuracy · 0% Duplicates · 100% Evidence`,
    verifiedPrefix: 'Verified',
    syncing: 'Syncing...',
    justNow: 'Just now',
    verifiedStudentOpenings: 'verified student openings',
    f1Friendly: 'F-1 Friendly',
    noCitizenLock: 'No Citizen Lock',
    aiAndMl: 'AI & ML',
    llmAndResearch: 'LLM & Research',
    companies: 'Companies',
    directEmployers: 'Direct Employers',
    // MarketInsightsPanel
    insightsTitle: 'Recruiting Season Market Insights',
    insightsBadge: 'Live DB Benchmarks',
    insightsSubtitle: 'Disclosed pay medians, degree breakdown, USCIS H-1B sponsor landscape & top hiring companies',
    hide: 'Hide',
    explore: 'Explore',
    payBenchmarksTitle: 'Disclosed Hourly Pay Benchmarks',
    medianPrefix: 'Median',
    hrUnit: '/hr',
    visaLandscapeTitle: 'Visa & Company H-1B Landscape',
    uscisRefBadge: 'USCIS FY20–25 Ref',
    atActiveH1b: 'At Active H-1B Sponsors',
    unstatedWithH1b: 'Unstated JD + H-1B Active',
    citizenRestricted: 'U.S. Citizen / Restricted',
    newDrops7d: 'New Drops (Last 7 Days)',
    extractedDegreesTitle: 'Extracted Degree Targets',
    topActiveCompaniesTitle: 'Top Active Hiring Companies',
    clickToFilter: 'Click to filter',
    mostRequestedSkillsTitle: 'Most Requested Skills in Verified JDs',
    clickSkillToFilter: 'Click any skill to filter',
    // Tracker bar & controls
    allVerifiedTab: 'All Verified',
    savedTab: 'Saved',
    appliedTab: 'Applied',
    openNextPrefix: 'Open Next',
    openNextTitle: 'Open up to 5 unapplied saved postings in new tabs for a focused apply sprint',
    backupBtn: 'Backup',
    backupTitle: 'Download JSON backup of Saved, Applied stages, notes, deadlines & preferences',
    restoreBtn: 'Restore',
    restoreTitle: 'Restore Saved & Applied tracker progress from a JSON backup file',
    csvTitle: 'Export tracked roles, notes & deadlines to CSV',
    unappliedOnly: 'Unapplied Only',
    hideApplied: 'Hide Applied',
    cardGridView: 'Card Grid View',
    compactTableView: 'Compact Table View',
    sortNewest: 'Sort: Newest Discovered',
    sortPostedAt: 'Sort: Employer Posted Date',
    sortHighestSalary: 'Sort: Highest Disclosed Pay',
    sortOfficialFirst: 'Sort: Official API / ATS First',
    trackerSearchPlaceholder: (tab) =>
      `Search your ${tab} roles by company, title, city, or personal note...`,
    dueSoonSuffix: 'OA / Interview Due Soon',
    pipelineLabel: 'Pipeline',
    allLabel: 'All',
    clearAll: 'Clear all',
    mutedPrefix: 'Muted',
    // Results & Pagination
    unableToLoad: 'Unable to Load Postings',
    fetchErrorMsg: 'Unable to fetch internship data. Please check your connection and try again.',
    retryBtn: 'Retry',
    noSavedMatch: 'No Saved Roles Match Your Search',
    noSavedYet: 'No Saved Roles Yet',
    noAppliedMatch: 'No Matching Applied Roles',
    allAppliedOnPage: (n) => `All ${n} Roles on This Page Are Applied`,
    noMatchingRoles: 'No Matching Roles Found',
    allAppliedHint: 'Great grind! Turn off Hide Applied or jump to the next page to see more roles.',
    noMatchingHint: 'Try removing a filter chip above, adjusting your degree level, or clearing filters.',
    clearTrackerHint: 'Clear the tracker search or deadline filter to view all tracked roles.',
    emptyTrackerHint:
      'Use the bookmark or Applied buttons on any role to track your applications locally — or click Restore to import a JSON backup.',
    clearTrackerFilterBtn: 'Clear Tracker Filter',
    showAppliedRolesBtn: 'Show Applied Roles',
    backToAllVerifiedBtn: 'Back to All Verified',
    resetAllFiltersBtn: 'Reset All Filters',
    showingRange: (start, end, total) => ({ start, end, total }),
    perPage: 'Per page',
    hiddenAppliedBadge: (n, backfilled) =>
      `Hidden ${n} applied${backfilled ? ' · auto-filled' : ''}`,
    hiddenAppliedFooter: (n) =>
      `${n} already-applied ${n === 1 ? 'role' : 'roles'} hidden in this view`,
    prevPage: 'Previous Page',
    nextPage: 'Next Page',
    backToTop: 'Back to top',
    // Card & Table
    stackLabel: 'Stack',
    plusLabel: 'Plus',
    postedPrefix: 'Posted',
    seenPrefix: 'Seen',
    recently: 'Recently',
    employerPostedDate: 'Employer posted date',
    firstSeenByRadar: 'First seen by radar',
    evidenceBtn: 'Evidence',
    degreeEvidenceLabel: 'Degree',
    workAuthJdLabel: 'Work Auth (JD)',
    companyH1bRefLabel: 'Company H-1B Ref',
    payQuoteLabel: 'Pay Quote',
    reqSkillsLabel: 'Req Skills',
    prefSkillsLabel: 'Pref Skills',
    skillsQuoteLabel: 'Skills Quote',
    lastVerifiedActive: 'Last verified active',
    originalQuoteToggle: 'Original EN',
    hideOriginalToggle: 'Hide EN',
    notePlaceholder: 'Personal note (e.g. Referred by Alex, OA due Friday)...',
    oaInterviewDue: 'OA / Interview Due',
    clear: 'Clear',
    cancel: 'Cancel',
    save: 'Save',
    editNoteTitle: 'Click to edit personal note or OA/interview deadline',
    addNoteTitle: 'Add personal note or OA/interview deadline',
    editNoteBtnTitle: 'Edit note / OA deadline',
    removeFromSaved: 'Remove from Saved',
    saveRole: 'Save role',
    markedAsApplied: 'Marked as Applied',
    markedAsAppliedUndo: 'Marked as Applied (click to undo)',
    markAsApplied: 'Mark as Applied',
    appliedLabel: 'Applied',
    logAppliedPrompt: 'Log Applied?',
    applicationStageAria: 'Application Stage',
    copied: 'Copied!',
    copySnippetTitle: 'Copy formatted role snippet',
    copySnippet: 'Copy Snippet',
    muteCompanyTitle: (c) => `Mute ${c}`,
    muteCompanyBtn: (c) => `Mute ${c}`,
    reportClosedTitle: 'Report closed or dead link',
    reportClosedBtn: 'Report Closed',
    closedQuestion: 'Closed?',
    yes: 'Yes',
    no: 'No',
    applyBtn: 'Apply',
    viewAllOpeningsAt: (c) => `View all active openings at ${c}`,
    newSinceLastVisit: 'New posting discovered since your last visit (or within last 48h)',
    // Table headers
    thCompany: 'Company',
    thRoleStack: 'Role & Stack',
    thLocation: 'Location',
    thPayAuth: 'Pay & Auth',
    thDate: 'Date',
    thActions: 'Actions',
    viewEvidenceTooltip: 'View verbatim JD evidence & options',
    moreRowOptionsTooltip: 'More row options',
    // EmailSubscription
    weeklyRadarEyebrow: 'Weekly Monday Radar · Zero Spam',
    weeklyDigestTitle: 'Weekly Top 20 Verified Internships Digest',
    rssDiscordFeed: 'RSS / Discord Feed',
    previewDigest: 'Preview Digest',
    publicDigestLink: 'Public Digest Page',
    openPublicDigest: 'Open Shareable Page',
    digestDescPrefix: 'Receive a clean Monday summary of the ',
    digestDescBold: '20 freshest verified Tech, AI, and Quant openings',
    digestDescSuffix: ' — or connect the live RSS feed directly to Discord or Slack.',
    emailPlaceholder: 'Enter your email (e.g. student@stanford.edu)',
    sending: 'Sending...',
    subscribe: 'Subscribe',
    invalidEmailMsg: 'Please enter a valid email address (e.g. alex@berkeley.edu)',
    subscribeSuccessFallback: (email) => `Subscribed! Top 20 freshest internships sent to ${email}`,
    subscribeErrorFallback: 'Subscription failed. Please check your connection and try again.',
    previewModalTitle: 'Top 20 Postings Email Digest Preview',
    closePreview: 'Close Preview',
    // RssFeedModal
    rssModalTitle: 'Real-Time RSS 2.0 Feed',
    rssModalSubtitle: 'Pipe live InternPing drops into Discord, Slack, or any RSS reader',
    useActiveFilters: 'My Active Filters',
    allVerifiedPostings: 'All Verified',
    quickRecipesLabel: 'Quick Community Recipes (1-Click)',
    rssFeedLangLabel: 'Feed Language',
    rssUrlLabel: 'RSS 2.0 XML Feed URL',
    copyUrl: 'Copy URL',
    copiedShort: 'Copied',
    openXml: 'Open XML',
    discordBotTitle: 'Discord (60s Setup)',
    slackChannelTitle: 'Slack (30s Setup)',
    rssReadersTitle: 'RSS Readers',
    copySlackCmd: 'Copy Command',
    copyDiscordPitch: 'Copy Mod Invite Note',
    copiedDiscordPitch: 'Note Copied!',
    // Footer
    footerDigestLink: 'Weekly Digest',
    footerRssLink: 'RSS Feed',
    footerTagline: '· Verified openings, verbatim evidence, zero fluff.',
    footerRight: 'Synced daily across Tech, AI & Quant · Cloudflare Workers & D1',
    // Toasts
    toastMuted: (c) => `Muted "${c}". Click its chip above the list anytime to restore.`,
    toastReportedFallback: 'Reported closed and hidden from your view.',
    toastReportedLocal: 'Hidden from your view locally. Thank you for reporting this expired posting!',
    toastBackupExported: (s, a) => `Exported backup (${s} saved, ${a} applied, notes & deadlines).`,
    toastBackupRestored: (s, a) => `Restored backup: ${s} saved & ${a} applied roles synced.`,
    toastBackupParseError: 'Could not parse backup JSON file.',
    toastBatchOpened: (n) =>
      `Opened ${n} saved application ${n === 1 ? 'tab' : 'tabs'} — mark each as Applied once submitted!`,
    // Chip prefixes
    chipSearch: 'Search',
    chipCompany: 'Company',
    chipRegion: 'Region',
    chipDegree: 'Degree',
    chipLocation: 'Location',
    chipCategory: 'Category',
    chipSkill: 'Skill',
    chipH1bActive: 'H-1B Active Sponsors',
    chipHideCitizen: 'Hide U.S. Citizen / Clearance',
    chipHideDefense: 'Hide Defense / ITAR',
    chipVisa: 'Visa',
    chipPay: 'Pay',
    chipVerifiedPay: 'Verified Pay Only',
    chipOfficialAts: 'Official API & ATS',
    chipSeason: 'Season',
    chipType: 'Type',
    chipLastDays: (d) => `Last ${d} Days`,
    chipSource: 'Source',
  },
  zh: {
    seasonBadge: '2027 招聘季',
    rssButtonTitle: '实时 RSS 2.0 订阅源（支持 Discord、Slack 或任意 RSS 阅读器）',
    githubTitle: 'GitHub 开源仓库',
    toggleDarkMode: '切换深色/浅色模式',
    switchLangTitle: '切换语言 (EN / 中文)',
    heroEyebrow: '官方 ATS 直连 · JD 原文证据链 · 零虚构评分',
    heroTitle: '北美科技、AI 与量化实习实时雷达',
    heroSubtitle:
      '面向北美高校学生的可审计实时实习数据库，完整展示披露薪资、学历要求、JD 签证原文与 USCIS H-1B 历史参考——零广告、零登录墙。',
    topEmployersHeading: '当前热门在招企业 · 点击筛选该企业职位',
    activeOpeningsSuffix: '个在招岗位',
    searchPlaceholder: '搜索职位、公司、技术栈或城市（支持中英文，如：微软、机器学习、旧金山、PyTorch）',
    pressSlashToSearch: '按 / 快捷键聚焦搜索',
    clearSearch: '清空搜索',
    searchBtn: '搜索',
    trending: '热门方向',
    filtersTitle: '筛选条件',
    activeCountSuffix: '项已选',
    savedLocally: '本地已记住偏好',
    savedLocallyTitle: '浏览器本地自动保存你的学历、地区与国际生过滤偏好，下次访问自动生效',
    hideCitizenBtn: '隐藏限美籍 / 安审岗',
    hideCitizenTitle: '跨访问自动记住：隐藏明确要求美国公民身份、安全审查或 ITAR 限制的岗位',
    hideDefenseBtn: '隐藏国防 / ITAR 企业',
    hideDefenseTitle: '跨访问自动记住：隐藏国防、联邦或 ITAR 受限企业（如 SpaceX、Lockheed、Booz Allen 等）',
    resetBtn: '重置',
    presets: '快捷预设',
    sinceLastVisit: '上次访问后上新',
    last48hDrops: '近 48 小时上新',
    degreeLevelLabel: '学历要求',
    locationMetroLabel: '工作地点与都市圈',
    workAuthLabel: '签证与工作授权',
    compensationLabel: '薪资待遇',
    roleCategoryLabel: '岗位方向',
    skillsLabel: '技术栈',
    skillsAndSuffix: '同时满足',
    skillsTitle: '可多选技能标签，筛选同时要求全部所选技能的岗位',
    // LiveStatsBanner
    liveRadar: '实时雷达',
    auditPassed: '抽样审计通过',
    auditPassedTooltip: (n) =>
      `分层抽样审计通过 (n=${n})：100% 有效投递链接 · 100% 实习类型准确 · 0% 重复岗位 · 100% 原文证据覆盖`,
    verifiedPrefix: '核验于',
    syncing: '同步中...',
    justNow: '刚刚',
    verifiedStudentOpenings: '个已核验在招实习岗位',
    f1Friendly: '国际生可投',
    noCitizenLock: '无美籍限制',
    aiAndMl: 'AI 与机器学习',
    llmAndResearch: '大模型与科研',
    companies: '在招企业',
    directEmployers: '直招雇主',
    // MarketInsightsPanel
    insightsTitle: '本季实习市场实时洞察',
    insightsBadge: '数据库实时基准',
    insightsSubtitle: '分方向披露时薪中位数、学历分布、USCIS H-1B 雇主格局与热门招聘企业',
    hide: '收起',
    explore: '展开查看',
    payBenchmarksTitle: '披露时薪分方向基准',
    medianPrefix: '整体中位数',
    hrUnit: '/小时',
    visaLandscapeTitle: '签证与企业 H-1B 格局',
    uscisRefBadge: 'USCIS FY20–25 参考',
    atActiveH1b: '活跃 H-1B 雇主岗位',
    unstatedWithH1b: '未注明签证 + H-1B 活跃',
    citizenRestricted: '限美籍 / 不赞助',
    newDrops7d: '近 7 天新上岗',
    extractedDegreesTitle: '岗位目标学历分布',
    topActiveCompaniesTitle: '当前在招岗位最多企业',
    clickToFilter: '点击筛选',
    mostRequestedSkillsTitle: 'JD 高频要求技术栈',
    clickSkillToFilter: '点击任意技能筛选',
    // Tracker bar & controls
    allVerifiedTab: '全部岗位',
    savedTab: '已收藏',
    appliedTab: '已投递',
    openNextPrefix: '批量打开前',
    openNextTitle: '在新标签页一次性打开最多 5 个未投递的收藏岗位，便于集中网申',
    backupBtn: '备份',
    backupTitle: '导出 JSON 备份文件（含收藏、投递进度、备注、截止日与筛选偏好）',
    restoreBtn: '恢复',
    restoreTitle: '从 JSON 备份文件恢复收藏与投递追踪进度',
    csvTitle: '将当前追踪列表、备注与截止日期导出为 CSV',
    unappliedOnly: '仅看未投递',
    hideApplied: '隐藏已投递',
    cardGridView: '卡片视图',
    compactTableView: '紧凑表格视图',
    sortNewest: '排序：最新收录',
    sortPostedAt: '排序：雇主发布时间',
    sortHighestSalary: '排序：披露薪资最高',
    sortOfficialFirst: '排序：官方 API / ATS 优先',
    trackerSearchPlaceholder: (tab) =>
      `在${tab === 'saved' ? '已收藏' : '已投递'}列表中按公司、职位、城市或备注搜索...`,
    dueSoonSuffix: '个 OA / 面试即将截止',
    pipelineLabel: '投递漏斗',
    allLabel: '全部',
    clearAll: '清除全部',
    mutedPrefix: '已屏蔽',
    // Results & Pagination
    unableToLoad: '无法加载岗位列表',
    fetchErrorMsg: '获取实习数据失败，请检查网络连接后重试。',
    retryBtn: '重试',
    noSavedMatch: '没有符合搜索条件的收藏岗位',
    noSavedYet: '还没有收藏任何岗位',
    noAppliedMatch: '没有符合条件的已投递岗位',
    allAppliedOnPage: (n) => `当前页全部 ${n} 个岗位均已投递`,
    noMatchingRoles: '没有找到匹配的实习岗位',
    allAppliedHint: '投递进度很棒！可关闭「隐藏已投递」或翻至下一页继续浏览。',
    noMatchingHint: '可尝试移除上方的筛选标签、调整学历选项或重置全部筛选条件。',
    clearTrackerHint: '请清空列表搜索词或关闭紧急截止筛选以查看全部追踪记录。',
    emptyTrackerHint:
      '点击任意岗位的收藏或已投递按钮即可在本地记录进度，也可点击「恢复」导入 JSON 备份。',
    clearTrackerFilterBtn: '清空列表筛选',
    showAppliedRolesBtn: '显示已投递岗位',
    backToAllVerifiedBtn: '返回全部岗位',
    resetAllFiltersBtn: '重置全部筛选',
    showingRange: (start, end, total) => ({ start, end, total }),
    perPage: '每页显示',
    hiddenAppliedBadge: (n, backfilled) =>
      `已隐藏 ${n} 个已投岗位${backfilled ? ' · 已自动补位' : ''}`,
    hiddenAppliedFooter: (n) => `当前视图已隐藏 ${n} 个已投递岗位`,
    prevPage: '上一页',
    nextPage: '下一页',
    backToTop: '返回顶部',
    // Card & Table
    stackLabel: '技术栈',
    plusLabel: '加分项',
    postedPrefix: '发布于',
    seenPrefix: '收录于',
    recently: '近期',
    employerPostedDate: '雇主官方发布日期',
    firstSeenByRadar: '雷达首次收录日期',
    evidenceBtn: 'JD 证据',
    degreeEvidenceLabel: '学历依据',
    workAuthJdLabel: '签证条款 (JD)',
    companyH1bRefLabel: '企业 H-1B 参考',
    payQuoteLabel: '薪资原文',
    reqSkillsLabel: '必备技能依据',
    prefSkillsLabel: '加分技能依据',
    skillsQuoteLabel: '技能原文',
    lastVerifiedActive: '最近核验有效',
    originalQuoteToggle: '英文原文',
    hideOriginalToggle: '收起原文',
    notePlaceholder: '添加个人备注（例如：Alex 内推、周五前做完 OA）...',
    oaInterviewDue: 'OA / 面试截止日',
    clear: '清除',
    cancel: '取消',
    save: '保存',
    editNoteTitle: '点击编辑个人备注或 OA/面试截止日期',
    addNoteTitle: '添加个人备注或 OA/面试截止日期',
    editNoteBtnTitle: '编辑备注 / 截止日期',
    removeFromSaved: '取消收藏',
    saveRole: '收藏岗位',
    markedAsApplied: '已标记为投递',
    markedAsAppliedUndo: '已标记为投递（点击取消）',
    markAsApplied: '标记为已投递',
    appliedLabel: '已投递',
    logAppliedPrompt: '记录已投？',
    applicationStageAria: '投递阶段',
    copied: '已复制！',
    copySnippetTitle: '复制格式化岗位分享文本',
    copySnippet: '复制分享',
    muteCompanyTitle: (c) => `屏蔽 ${c}`,
    muteCompanyBtn: (c) => `屏蔽 ${c}`,
    reportClosedTitle: '反馈岗位已关闭或链接失效',
    reportClosedBtn: '反馈失效',
    closedQuestion: '已关闭？',
    yes: '确认',
    no: '取消',
    applyBtn: '去投递',
    viewAllOpeningsAt: (c) => `查看 ${c} 的全部在招岗位`,
    newSinceLastVisit: '上次访问后（或近 48 小时内）新发现的岗位',
    // Table headers
    thCompany: '公司',
    thRoleStack: '职位与技术栈',
    thLocation: '地点',
    thPayAuth: '薪资与签证',
    thDate: '日期',
    thActions: '操作',
    viewEvidenceTooltip: '查看 JD 证据译文与更多操作',
    moreRowOptionsTooltip: '更多行操作',
    // EmailSubscription
    weeklyRadarEyebrow: '每周一精选推送 · 绝无垃圾邮件',
    weeklyDigestTitle: '每周精选 Top 20 核验实习周报',
    rssDiscordFeed: 'RSS / Discord 订阅',
    previewDigest: '预览周报',
    publicDigestLink: '公开周报页',
    openPublicDigest: '打开可分享周报页',
    digestDescPrefix: '每周一收到精选汇总，涵盖最新 ',
    digestDescBold: '20 个已核验科技、AI 与量化实习岗位',
    digestDescSuffix: ' —— 也可直接将实时 RSS 接入 Discord 或 Slack 频道。',
    emailPlaceholder: '输入你的邮箱（例如 student@stanford.edu）',
    sending: '提交中...',
    subscribe: '订阅周报',
    invalidEmailMsg: '请输入有效的邮箱地址（例如 alex@berkeley.edu）',
    subscribeSuccessFallback: (email) => `订阅成功！最新 Top 20 实习精选已登记发送至 ${email}`,
    subscribeErrorFallback: '订阅失败，请检查网络连接后重试。',
    previewModalTitle: '每周 Top 20 精选实习邮件预览',
    closePreview: '关闭预览',
    // RssFeedModal
    rssModalTitle: '实时 RSS 2.0 订阅源',
    rssModalSubtitle: '将 InternPing 实时岗位推送至 Discord、Slack 或任意 RSS 阅读器',
    useActiveFilters: '当前筛选条件',
    allVerifiedPostings: '全部核验岗位',
    quickRecipesLabel: '热门社群一键配方',
    rssFeedLangLabel: '推送语言',
    rssUrlLabel: 'RSS 2.0 XML 订阅地址',
    copyUrl: '复制链接',
    copiedShort: '已复制',
    openXml: '打开 XML',
    discordBotTitle: 'Discord（1 分钟接入）',
    slackChannelTitle: 'Slack（30 秒命令）',
    rssReadersTitle: 'RSS 阅读器',
    copySlackCmd: '复制命令',
    copyDiscordPitch: '复制群主推荐话术',
    copiedDiscordPitch: '已复制话术',
    // Footer
    footerDigestLink: '每周精选周报',
    footerRssLink: 'RSS 订阅',
    footerTagline: '· 真实在招岗位，完整 JD 证据，零水分。',
    footerRight: '每日自动同步北美科技、AI 与量化岗位 · Cloudflare Workers & D1 驱动',
    // Toasts
    toastMuted: (c) => `已屏蔽「${c}」，可随时点击列表上方标签恢复显示。`,
    toastReportedFallback: '已反馈岗位关闭并在当前视图隐藏。',
    toastReportedLocal: '已在本地视图隐藏该岗位，感谢你的反馈！',
    toastBackupExported: (s, a) => `已导出备份（${s} 个收藏、${a} 个已投、备注与截止日期）。`,
    toastBackupRestored: (s, a) => `已恢复备份：同步了 ${s} 个收藏与 ${a} 个已投递岗位。`,
    toastBackupParseError: '无法解析备份 JSON 文件，请检查文件格式。',
    toastBatchOpened: (n) => `已在新标签页打开 ${n} 个收藏岗位，投递完成后记得标记为「已投递」！`,
    // Chip prefixes
    chipSearch: '搜索',
    chipCompany: '公司',
    chipRegion: '地区',
    chipDegree: '学历',
    chipLocation: '地点',
    chipCategory: '方向',
    chipSkill: '技能',
    chipH1bActive: 'H-1B 活跃雇主',
    chipHideCitizen: '隐藏限美籍 / 安审',
    chipHideDefense: '隐藏国防 / ITAR',
    chipVisa: '签证',
    chipPay: '薪资',
    chipVerifiedPay: '仅看披露薪资',
    chipOfficialAts: '官方 API & ATS',
    chipSeason: '招录季',
    chipType: '类型',
    chipLastDays: (d) => `近 ${d} 天`,
    chipSource: '数据源',
  },
};
