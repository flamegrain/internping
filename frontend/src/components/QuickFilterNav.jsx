import React from 'react';
import {
  MapPin,
  DollarSign,
  Globe,
  Building2,
  RotateCcw,
  SlidersHorizontal,
  GraduationCap,
  ShieldAlert,
  Code2,
  ShieldOff,
} from 'lucide-react';
import { UI_TEXT } from '../i18n';

const CITIES = [
  { label: { en: 'All Locations', zh: '全部地点' }, value: '' },
  { label: { en: 'Fully Remote (WFH)', zh: '完全远程 (Remote)' }, value: 'Remote' },
  { label: { en: 'SF Bay Area (SF / MV / SJ / PA)', zh: '旧金山湾区（旧金山 / 山景城 / 圣何塞）' }, value: 'San Francisco' },
  { label: { en: 'NYC Metro (NYC / Brooklyn / JC)', zh: '纽约都会区（纽约 / 布鲁克林 / 泽西市）' }, value: 'New York' },
  { label: { en: 'Seattle Metro (Seattle / Bellevue)', zh: '西雅图都会区（西雅图 / 贝尔维尤）' }, value: 'Seattle' },
  { label: { en: 'Austin & Texas (Austin / Dallas / Houston)', zh: '得州（奥斯汀 / 达拉斯 / 休斯顿）' }, value: 'Austin' },
  { label: { en: 'Boston Metro (Boston / Cambridge)', zh: '波士顿都会区（波士顿 / 剑桥）' }, value: 'Boston' },
  { label: { en: 'Chicago Metro (IL)', zh: '芝加哥都会区（伊利诺伊州）' }, value: 'Chicago' },
  { label: { en: 'Canada (Toronto / Waterloo / Vancouver)', zh: '加拿大（多伦多 / 滑铁卢 / 温哥华）' }, value: 'Canada' },
];

const HOT_SKILLS = [
  'Python',
  'C++',
  'Java',
  'TypeScript',
  'React',
  'PyTorch',
  'SQL',
  'Go',
  'Rust',
  'Docker',
  'AWS',
  'Kubernetes',
];

const DEGREE_OPTIONS = [
  { label: { en: 'All Degree Levels', zh: '全部学历层次' }, value: '' },
  { label: { en: 'My Level: BS / Undergrad (Hides MS/PhD)', zh: '我的学历：本科（自动隐藏硕博岗）' }, value: 'bachelors' },
  { label: { en: "My Level: MS / Master's (Hides UG/PhD-only)", zh: '我的学历：硕士（自动隐藏仅本/仅博岗）' }, value: 'masters' },
  { label: { en: 'My Level: PhD / Doctoral (Hides UG-only)', zh: '我的学历：博士（自动隐藏仅本科岗）' }, value: 'phd' },
  { label: { en: 'My Level: Underclassmen (Fr/So)', zh: '我的学历：大一 / 大二低年级' }, value: 'underclassmen' },
  { label: { en: 'PhD & MS/PhD Roles Only', zh: '仅看博士及硕博岗位' }, value: 'phd_only' },
  { label: { en: "Master's Roles Only", zh: '仅看硕士岗位' }, value: 'masters_only' },
];

const VISA_OPTIONS = [
  { label: { en: 'All Work Authorizations', zh: '全部签证状态' }, value: '' },
  { label: { en: 'Open to F-1 / No Restriction Stated', zh: '国际生可投 / 无美籍限制' }, value: 'open_to_international' },
  { label: { en: 'Sponsorship Explicitly Supported', zh: 'JD 明确支持签证赞助' }, value: 'sponsorship_explicitly_supported' },
  { label: { en: 'Not Specified in JD', zh: 'JD 未提及签证条款' }, value: 'not_specified' },
  { label: { en: 'Explicitly Restricted (Citizen / No Sponsor)', zh: '限美籍 / 明确不赞助签证' }, value: 'explicitly_restricted' },
];

const SALARY_OPTIONS = [
  { label: { en: 'Any Compensation', zh: '薪资不限' }, value: '' },
  { label: { en: 'Disclosed Pay Only', zh: '仅看已披露薪资' }, value: 'disclosed' },
  { label: { en: '$35+ / hr Disclosed', zh: '披露时薪 $35+/小时' }, value: '35' },
  { label: { en: '$50+ / hr Disclosed', zh: '披露时薪 $50+/小时' }, value: '50' },
  { label: { en: '$65+ / hr Disclosed', zh: '披露时薪 $65+/小时' }, value: '65' },
];

const REGION_OPTIONS = [
  { label: { en: 'All Regions', zh: '全部地区' }, value: '' },
  { label: { en: 'US & Canada', zh: '美加地区' }, value: 'north_america' },
  { label: { en: 'U.S. Only', zh: '仅美国' }, value: 'us' },
];

const ROLE_CATEGORIES = [
  { label: { en: 'All Categories', zh: '全部方向' }, value: '' },
  { label: { en: 'Software Engineering', zh: '软件工程 (SWE)' }, value: 'software_engineering' },
  { label: { en: 'AI & Machine Learning', zh: 'AI 与机器学习' }, value: 'ai_ml' },
  { label: { en: 'Data Science & Analytics', zh: '数据科学与分析' }, value: 'data_analytics' },
  { label: { en: 'Research Scientist / Intern', zh: '科研 / 研究实习' }, value: 'research' },
  { label: { en: 'Quant / Product / Hardware', zh: '量化 / 产品 / 硬件' }, value: 'other' },
];

const PRESETS = [
  { id: 'since_visit', label: { en: 'New Drops', zh: '最新上新' }, apply: { days: 2, since: '', source_type: '', visa_status: '', h1b_history: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'fresh7', label: { en: 'Last 7 Days', zh: '近 7 天上新' }, apply: { days: 7, since: '', source_type: '', visa_status: '', h1b_history: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'h1b_active', label: { en: 'H-1B Active Sponsors', zh: 'H-1B 活跃雇主' }, apply: { h1b_history: 'active', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'official', label: { en: 'Official API & ATS', zh: '官方 API & ATS' }, apply: { source_type: 'official_verified', h1b_history: '', days: null, since: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'visa_open', label: { en: 'F-1 Friendly', zh: '国际生友好' }, apply: { visa_status: 'open_to_international', h1b_history: '', days: null, since: '', source_type: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'swe', label: { en: 'Software Eng', zh: '软件工程' }, apply: { role_category: 'software_engineering', h1b_history: '', days: null, since: '', ai_only: false, company_type: '', source_type: '', visa_status: '', location: '', high_salary: false, job_type: '', term: '', skill: '' } },
  { id: 'ai', label: { en: 'AI & ML', zh: 'AI / 机器学习' }, apply: { role_category: 'ai_ml', h1b_history: '', days: null, since: '', ai_only: false, company_type: '', source_type: '', visa_status: '', location: '', high_salary: false, job_type: '', term: '', skill: '' } },
  { id: 'salary', label: { en: 'Pay Disclosed', zh: '已披露薪资' }, apply: { high_salary: true, h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'summer2027', label: { en: 'Summer 2027', zh: '2027 暑期' }, apply: { term: 'summer_2027', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', skill: '' } },
  { id: 'ws2027', label: { en: 'Winter / Spring 2027', zh: '2027 冬/春季' }, apply: { term: 'winter_spring_2027', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', skill: '' } },
  { id: 'coop', label: { en: 'Co-op Only', zh: '仅 Co-op' }, apply: { job_type: 'co-op', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, term: '', skill: '' } },
  { id: 'remote', label: { en: 'Remote', zh: '远程办公' }, apply: { location: 'Remote', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
];

const SELECT_CLASS =
  'w-full text-xs sm:text-sm bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] rounded-xl px-3 py-2 text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-orange-700/15 focus:border-stone-400 dark:focus:border-stone-500 cursor-pointer transition-colors';

const QuickFilterNav = ({ filters, onFilterChange, onReset, previousVisitAt = null, lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const activeCount = Object.entries(filters).filter(([key, val]) => {
    if (key === 'source') return false;
    if (typeof val === 'boolean') return val;
    return val !== null && val !== undefined && val !== '';
  }).length;

  const isInternationalLocked = Boolean(filters.exclude_restricted);
  const isDefenseExcluded = Boolean(filters.exclude_defense);
  const isDegreeLocked = Boolean(filters.degree_level);
  const isRegionLocked = Boolean(filters.region);

  const selectedSkills = (filters.skill || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const toggleSkill = (sk) => {
    const exists = selectedSkills.some((s) => s.toLowerCase() === sk.toLowerCase());
    const next = exists
      ? selectedSkills.filter((s) => s.toLowerCase() !== sk.toLowerCase())
      : [...selectedSkills, sk];
    onFilterChange({ skill: next.join(',') });
  };

  const salarySelectValue = filters.min_hourly
    ? String(filters.min_hourly)
    : filters.high_salary
    ? 'disclosed'
    : '';

  return (
    <div className="w-full max-w-7xl mx-auto mb-5">
      <div className="bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] p-4 transition-colors">
        {/* Top Row: Title + Persistent Region & International Guardrails */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5 pb-3 border-b border-[#E7E5E0]/80 dark:border-[#322F2B]">
          <div className="flex items-center gap-2 flex-wrap">
            <SlidersHorizontal className="w-4 h-4 text-stone-500 dark:text-stone-400" />
            <h3 className="text-sm font-semibold text-stone-900 dark:text-[#F5F3EE]">
              {t.filtersTitle}
            </h3>
            {activeCount > 0 && (
              <span className="bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] text-stone-700 dark:text-stone-200 text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums">
                {activeCount} {t.activeCountSuffix}
              </span>
            )}
            {(isDegreeLocked || isInternationalLocked || isDefenseExcluded || isRegionLocked) && (
              <span
                className="text-[11px] text-stone-500 dark:text-stone-400 inline-flex items-center gap-1"
                title={t.savedLocallyTitle}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                {t.savedLocally}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Persistent Region Segmented Pill */}
            <div className="inline-flex items-center rounded-xl bg-[#F5F3EE] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] p-0.5 text-xs font-medium">
              {REGION_OPTIONS.map((opt) => {
                const active = (filters.region || '') === opt.value;
                return (
                  <button
                    key={opt.value || 'all'}
                    type="button"
                    onClick={() => onFilterChange({ region: opt.value })}
                    className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514] font-semibold'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label[lang] || opt.label.en}
                  </button>
                );
              })}
            </div>

            {/* Persistent International Student Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={isInternationalLocked}
              onClick={() =>
                onFilterChange({
                  exclude_restricted: !isInternationalLocked,
                  visa_status:
                    !isInternationalLocked && filters.visa_status === 'explicitly_restricted'
                      ? ''
                      : filters.visa_status,
                })
              }
              title={t.hideCitizenTitle}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                isInternationalLocked
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE] font-semibold'
                  : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>{t.hideCitizenBtn}</span>
            </button>

            {/* Persistent Defense / ITAR Exclusion Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={isDefenseExcluded}
              onClick={() => onFilterChange({ exclude_defense: !isDefenseExcluded })}
              title={t.hideDefenseTitle}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                isDefenseExcluded
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE] font-semibold'
                  : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              <ShieldOff className="w-3.5 h-3.5 shrink-0" />
              <span>{t.hideDefenseBtn}</span>
            </button>

            {activeCount > 0 && (
              <button
                onClick={onReset}
                className="text-xs font-medium text-stone-500 hover:text-red-700 dark:text-stone-400 dark:hover:text-red-400 flex items-center gap-1 transition-colors cursor-pointer ml-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.resetBtn}
              </button>
            )}
          </div>
        </div>

        {/* 1-Click Fast Presets */}
        <div className="mb-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <span className="text-[11px] font-semibold text-stone-400 dark:text-stone-500 uppercase tracking-wider shrink-0 mr-1">
              {t.presets}
            </span>
            {PRESETS.map((p) => {
              const isMatch =
                (p.id === 'since_visit' && (Boolean(filters.since) || filters.days === 2)) ||
                (p.id === 'fresh7' && filters.days === 7) ||
                (p.id === 'h1b_active' && filters.h1b_history === 'active') ||
                (p.id === 'official' && filters.source_type === 'official_verified') ||
                (p.id === 'visa_open' && filters.visa_status === 'open_to_international') ||
                (p.id === 'swe' && filters.role_category === 'software_engineering') ||
                (p.id === 'ai' && filters.role_category === 'ai_ml') ||
                (p.id === 'salary' && filters.high_salary) ||
                (p.id === 'summer2027' && filters.term === 'summer_2027') ||
                (p.id === 'ws2027' && filters.term === 'winter_spring_2027') ||
                (p.id === 'coop' && filters.job_type === 'co-op') ||
                (p.id === 'remote' && filters.location === 'Remote');

              const displayLabel =
                p.id === 'since_visit'
                  ? previousVisitAt
                    ? t.sinceLastVisit
                    : t.last48hDrops
                  : p.label[lang] || p.label.en;

              return (
                <button
                  key={p.id}
                  onClick={() => {
                    if (isMatch) {
                      onFilterChange({
                        days: null,
                        since: '',
                        h1b_history: '',
                        source_type: '',
                        visa_status: '',
                        role_category: '',
                        location: '',
                        company_type: '',
                        high_salary: false,
                        ai_only: false,
                        job_type: '',
                        term: '',
                      });
                    } else if (p.id === 'since_visit' && previousVisitAt) {
                      onFilterChange({ ...p.apply, days: null, since: previousVisitAt });
                    } else {
                      onFilterChange(p.apply);
                    }
                  }}
                  className={`text-xs px-2.5 py-1 rounded-lg whitespace-nowrap font-medium transition-colors cursor-pointer border ${
                    isMatch
                      ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE] font-semibold'
                      : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Core Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1.5 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-stone-400" />
              {t.degreeLevelLabel}
            </label>
            <select
              value={filters.degree_level || ''}
              onChange={(e) => onFilterChange({ degree_level: e.target.value })}
              className={`${SELECT_CLASS} ${isDegreeLocked ? 'border-stone-900 dark:border-stone-300 font-semibold' : ''}`}
            >
              {DEGREE_OPTIONS.map((d) => (
                <option key={d.value || 'all'} value={d.value}>
                  {d.label[lang] || d.label.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1.5 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-stone-400" />
              {t.locationMetroLabel}
            </label>
            <select
              value={filters.location || ''}
              onChange={(e) => onFilterChange({ location: e.target.value })}
              className={SELECT_CLASS}
            >
              {CITIES.map((c) => (
                <option key={c.value || 'all'} value={c.value}>
                  {c.label[lang] || c.label.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1.5 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-stone-400" />
              {t.workAuthLabel}
            </label>
            <select
              value={filters.visa_status || ''}
              onChange={(e) =>
                onFilterChange({
                  visa_status: e.target.value,
                  min_score: null,
                  ...(e.target.value === 'explicitly_restricted' ? { exclude_restricted: false } : {}),
                })
              }
              className={SELECT_CLASS}
            >
              {VISA_OPTIONS.map((v) => (
                <option key={v.value || 'all'} value={v.value}>
                  {v.label[lang] || v.label.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1.5 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-stone-400" />
              {t.compensationLabel}
            </label>
            <select
              value={salarySelectValue}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) {
                  onFilterChange({ high_salary: false, min_hourly: null });
                } else if (v === 'disclosed') {
                  onFilterChange({ high_salary: true, min_hourly: null });
                } else {
                  onFilterChange({ high_salary: false, min_hourly: Number(v) });
                }
              }}
              className={SELECT_CLASS}
            >
              {SALARY_OPTIONS.map((s) => (
                <option key={s.value || 'all'} value={s.value}>
                  {s.label[lang] || s.label.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 mb-1.5 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-stone-400" />
              {t.roleCategoryLabel}
            </label>
            <select
              value={filters.role_category || ''}
              onChange={(e) => onFilterChange({ role_category: e.target.value, company_type: '' })}
              className={SELECT_CLASS}
            >
              {ROLE_CATEGORIES.map((cat) => (
                <option key={cat.value || 'all'} value={cat.value}>
                  {cat.label[lang] || cat.label.en}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Multi-Select Skills (AND Intersection) */}
        <div className="mt-3.5 pt-3 border-t border-[#E7E5E0]/80 dark:border-[#322F2B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-400 dark:text-stone-500 uppercase tracking-wider shrink-0 mr-1"
            title={t.skillsTitle}
          >
            <Code2 className="w-3.5 h-3.5 text-stone-400" />
            {selectedSkills.length > 1 ? `${t.skillsLabel} (${selectedSkills.length} ${t.skillsAndSuffix})` : t.skillsLabel}
          </span>
          {HOT_SKILLS.map((sk) => {
            const isSelected = selectedSkills.some((s) => s.toLowerCase() === sk.toLowerCase());
            return (
              <button
                key={sk}
                type="button"
                onClick={() => toggleSkill(sk)}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE] font-semibold'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {sk}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default QuickFilterNav;
