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

const CITIES = [
  { label: 'All Locations', value: '' },
  { label: '🏠 Fully Remote (WFH)', value: 'Remote' },
  { label: '🌉 SF Bay Area (SF / MV / SJ / PA / SC)', value: 'San Francisco' },
  { label: '🗽 NYC Metro (NYC / Brooklyn / JC)', value: 'New York' },
  { label: '🌲 Seattle Metro (Seattle / Bellevue / Redmond)', value: 'Seattle' },
  { label: '🤠 Austin & Texas (Austin / Dallas / Houston)', value: 'Austin' },
  { label: '🎓 Boston Metro (Boston / Cambridge)', value: 'Boston' },
  { label: '🌬️ Chicago Metro (IL)', value: 'Chicago' },
  { label: '🍁 Canada (Toronto / Waterloo / Vancouver)', value: 'Canada' },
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
  { label: 'All Degree Levels', value: '' },
  { label: '🎓 My Level: BS / Undergrad (Hides MS/PhD)', value: 'bachelors' },
  { label: "📚 My Level: MS / Master's (Hides UG/PhD-only)", value: 'masters' },
  { label: '🔬 My Level: PhD / Doctoral (Hides UG-only)', value: 'phd' },
  { label: '🌱 My Level: Underclassmen (Fr/So)', value: 'underclassmen' },
  { label: '🎯 PhD & MS/PhD Roles Only (Exact)', value: 'phd_only' },
  { label: "🎯 Master's Roles Only (Exact)", value: 'masters_only' },
];

const VISA_OPTIONS = [
  { label: 'All Work Authorization Statuses', value: '' },
  { label: '🌍 Open to F-1 / No Restriction Stated', value: 'open_to_international' },
  { label: '✅ Sponsorship Explicitly Supported', value: 'sponsorship_explicitly_supported' },
  { label: '📄 Not Specified in JD', value: 'not_specified' },
  { label: '🇺🇸 Explicitly Restricted (Citizen / No Sponsor)', value: 'explicitly_restricted' },
];

const SALARY_OPTIONS = [
  { label: 'Any Compensation', value: '' },
  { label: '💰 Verified Disclosed Pay Only', value: 'disclosed' },
  { label: '💵 $35+ / hr Disclosed', value: '35' },
  { label: '🔥 $50+ / hr Disclosed', value: '50' },
  { label: '💎 $65+ / hr Disclosed', value: '65' },
];

const REGION_OPTIONS = [
  { label: 'All Regions', value: '' },
  { label: '🇺🇸🇨🇦 US & Canada', value: 'north_america' },
  { label: '🇺🇸 U.S. Only', value: 'us' },
];

const ROLE_CATEGORIES = [
  { label: 'All Role Categories', value: '' },
  { label: '💻 Software Engineering', value: 'software_engineering' },
  { label: '🤖 AI & Machine Learning', value: 'ai_ml' },
  { label: '📊 Data Science & Analytics', value: 'data_analytics' },
  { label: '🔬 Research Scientist / Intern', value: 'research' },
  { label: '📈 Quant / Product / Hardware', value: 'other' },
];

const PRESETS = [
  { id: 'since_visit', label: '✨ New Drops', apply: { days: 2, since: '', source_type: '', visa_status: '', h1b_history: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'fresh7', label: '🔥 Last 7 Days', apply: { days: 7, since: '', source_type: '', visa_status: '', h1b_history: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'h1b_active', label: '🏛️ H-1B Active Sponsors', apply: { h1b_history: 'active', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'official', label: '🛡️ Official API & ATS', apply: { source_type: 'official_verified', h1b_history: '', days: null, since: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'visa_open', label: '🌍 No Citizenship Restriction', apply: { visa_status: 'open_to_international', h1b_history: '', days: null, since: '', source_type: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'swe', label: '💻 Software Engineering', apply: { role_category: 'software_engineering', h1b_history: '', days: null, since: '', ai_only: false, company_type: '', source_type: '', visa_status: '', location: '', high_salary: false, job_type: '', term: '', skill: '' } },
  { id: 'ai', label: '🤖 AI & Machine Learning', apply: { role_category: 'ai_ml', h1b_history: '', days: null, since: '', ai_only: false, company_type: '', source_type: '', visa_status: '', location: '', high_salary: false, job_type: '', term: '', skill: '' } },
  { id: 'salary', label: '💰 Verified Pay Disclosed', apply: { high_salary: true, h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', ai_only: false, job_type: '', term: '', skill: '' } },
  { id: 'summer2027', label: '🚀 Summer 2027', apply: { term: 'summer_2027', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', skill: '' } },
  { id: 'ws2027', label: '❄️ Winter / Spring 2027', apply: { term: 'winter_spring_2027', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, job_type: '', skill: '' } },
  { id: 'coop', label: '🎓 Co-op Only', apply: { job_type: 'co-op', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', location: '', company_type: '', high_salary: false, ai_only: false, term: '', skill: '' } },
  { id: 'remote', label: '🏠 Fully Remote (WFH)', apply: { location: 'Remote', h1b_history: '', days: null, since: '', source_type: '', visa_status: '', role_category: '', company_type: '', high_salary: false, ai_only: false, job_type: '', term: '', skill: '' } },
];

const QuickFilterNav = ({ filters, onFilterChange, onReset, previousVisitAt = null }) => {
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
    <div className="w-full max-w-5xl mx-auto mb-5">
      <div className="bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm p-3.5 sm:p-4 transition-colors">
        {/* Top Header, Persistent International Mode Toggle & Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-slate-100 dark:border-slate-700/80">
          <div className="flex items-center gap-2 flex-wrap">
            <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Auditable Student Filters
            </h3>
            {activeCount > 0 && (
              <span className="bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-bold px-2 py-0.5 rounded-full">
                {activeCount} active
              </span>
            )}
            {(isDegreeLocked || isInternationalLocked || isDefenseExcluded || isRegionLocked) && (
              <span
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 px-2 py-0.5 rounded-full"
                title="Saved in this browser so returning visits keep your degree, region & international preferences automatically"
              >
                Prefs Saved
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Persistent Region Segmented Pill (All | US & CA | U.S. Only) */}
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-[11px] font-bold">
              {REGION_OPTIONS.map((opt) => {
                const active = (filters.region || '') === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onFilterChange({ region: opt.value })}
                    className={`px-2 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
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
              title="Remembered across visits: automatically hides postings requiring U.S. Citizenship, Security Clearance, or ITAR"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                isInternationalLocked
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Hide U.S. Citizen / Clearance</span>
              <span
                className={`ml-0.5 w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                  isInternationalLocked ? 'bg-white/30 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            {/* Persistent Defense / ITAR Exclusion Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={isDefenseExcluded}
              onClick={() => onFilterChange({ exclude_defense: !isDefenseExcluded })}
              title="Remembered across visits: hides defense/federal/ITAR employers (e.g. SpaceX, Shield AI, Lockheed, Booz Allen) even if JD omits citizenship text"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                isDefenseExcluded
                  ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-orange-400 hover:text-orange-600 dark:hover:text-orange-300'
              }`}
            >
              <ShieldOff className="w-3.5 h-3.5 shrink-0" />
              <span>Hide Defense / ITAR</span>
            </button>

            {activeCount > 0 && (
              <button
                onClick={onReset}
                className="text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset all
              </button>
            )}
          </div>
        </div>

        {/* 1-Click Fast Presets */}
        <div className="mb-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider shrink-0 mr-1">
              Quick Picks:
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
                    ? '✨ Since Last Visit'
                    : '✨ Last 48h Drops'
                  : p.label;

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
                      // Preserve persistent user profile prefs (degree_level, exclude_restricted, exclude_defense)
                      onFilterChange(p.apply);
                    }
                  }}
                  className={`text-xs px-3 py-1.5 rounded-full whitespace-nowrap font-medium transition-all cursor-pointer border ${
                    isMatch
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs font-semibold'
                      : 'bg-slate-50 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-300'
                  }`}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Core Dropdowns (Responsive 1 -> 2 -> 5 grid) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Degree Level (Persisted in localStorage) */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <GraduationCap className="w-3.5 h-3.5 text-violet-500" />
              Degree Level
            </label>
            <select
              value={filters.degree_level || ''}
              onChange={(e) => onFilterChange({ degree_level: e.target.value })}
              className={`w-full text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 cursor-pointer ${
                isDegreeLocked
                  ? 'border-violet-400 dark:border-violet-600 font-semibold'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              {DEGREE_OPTIONS.map((d) => (
                <option key={d.label} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-blue-500" />
              Location & Metro
            </label>
            <select
              value={filters.location || ''}
              onChange={(e) => onFilterChange({ location: e.target.value })}
              className="w-full text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              {CITIES.map((c) => (
                <option key={c.label} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {/* Auditable Visa Status */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <Globe className="w-3.5 h-3.5 text-emerald-500" />
              Work Auth / Visa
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
              className="w-full text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              {VISA_OPTIONS.map((v) => (
                <option key={v.label} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {/* Disclosed Compensation & Hourly Pay Floor */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-amber-500" />
              Compensation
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
              className="w-full text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              {SALARY_OPTIONS.map((s) => (
                <option key={s.label} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {/* Role Category */}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-indigo-500" />
              Role Category
            </label>
            <select
              value={filters.role_category || ''}
              onChange={(e) => onFilterChange({ role_category: e.target.value, company_type: '' })}
              className="w-full text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer"
            >
              {ROLE_CATEGORIES.map((t) => (
                <option key={t.label} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tech Stack / Verified JD Skills Multi-Select (AND Intersection) Chips */}
        <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-700/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider shrink-0 mr-1"
            title="Select one or multiple skills to find postings requiring all selected skills"
          >
            <Code2 className="w-3.5 h-3.5 text-indigo-500" />
            {selectedSkills.length > 1 ? `Skills (${selectedSkills.length} AND):` : 'Skills:'}
          </span>
          {HOT_SKILLS.map((sk) => {
            const isSelected = selectedSkills.some((s) => s.toLowerCase() === sk.toLowerCase());
            return (
              <button
                key={sk}
                type="button"
                onClick={() => toggleSkill(sk)}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300'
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
