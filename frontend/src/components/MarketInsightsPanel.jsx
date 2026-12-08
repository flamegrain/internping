import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  DollarSign,
  GraduationCap,
  Landmark,
  Flame,
  Building2,
  Code2,
} from 'lucide-react';

const CATEGORY_LABELS = {
  software_engineering: 'Software Eng',
  ai_ml: 'AI / ML',
  data_analytics: 'Data Science',
  research: 'Research',
  other: 'Quant / PM / HW',
  unclassified: 'General / Other',
};

const DEGREE_LABELS = {
  bachelors: 'BS / Undergrad',
  bs_ms: 'BS / MS',
  masters: "Master's / MS",
  ms_phd: 'MS / PhD',
  phd: 'PhD Only',
  bs_ms_phd: 'BS / MS / PhD',
  underclassmen: 'Underclassmen',
  unspecified: 'Unstated',
};

const MarketInsightsPanel = ({ apiUrl, onSelectCompany, onSelectSkill }) => {
  const [expanded, setExpanded] = useState(false);
  const [insights, setInsights] = useState(null);
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    if (!expanded || insights) return;
    let cancelled = false;
    axios
      .get(`${apiUrl}/insights`)
      .then((res) => {
        if (!cancelled) {
          setInsights(res.data);
          setFetchError(false);
        }
      })
      .catch((err) => {
        console.error('Failed to fetch market insights:', err);
        if (!cancelled) setFetchError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, insights, apiUrl]);

  const loading = expanded && !insights && !fetchError;

  return (
    <div className="w-full max-w-7xl mx-auto mb-5">
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs overflow-hidden transition-colors">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/80 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Recruiting Season Market Insights</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                  Live DB Benchmarks
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Disclosed pay medians, degree breakdown, USCIS H-1B sponsor landscape & top hiring companies
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 shrink-0">
            <span>{expanded ? 'Hide' : 'Explore'}</span>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {expanded && (
          <div className="p-4 border-t border-slate-100 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/40">
            {loading || !insights ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 animate-pulse">
                {[...Array(4)].map((_, idx) => (
                  <div key={idx} className="h-36 rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Disclosed Hourly Pay Benchmarks */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <DollarSign className="w-4 h-4 text-emerald-500" />
                      <span>Disclosed Hourly Pay Benchmarks</span>
                    </div>
                    {insights.compensation_overall?.median_hourly && (
                      <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                        Median ${insights.compensation_overall.median_hourly}/hr (n={insights.compensation_overall.count})
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {Object.entries(insights.compensation_by_category || {})
                      .slice(0, 5)
                      .map(([cat, stats]) => (
                        <div key={cat} className="flex items-center justify-between text-xs gap-2">
                          <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
                            {CATEGORY_LABELS[cat] || cat}{' '}
                            <span className="text-slate-400 text-[10px]">(n={stats.count})</span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                            <span className="text-slate-400">
                              ${stats.p25_hourly}–${stats.p75_hourly}
                            </span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md">
                              ${stats.median_hourly}/hr
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 2. Visa & USCIS H-1B Sponsor Landscape */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <Landmark className="w-4 h-4 text-cyan-500" />
                      <span>Visa & Company H-1B Landscape</span>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-400">USCIS FY20–25 Ref</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-cyan-50/70 dark:bg-cyan-950/40 border border-cyan-200/70 dark:border-cyan-800/70">
                      <div className="text-lg font-black text-cyan-700 dark:text-cyan-300 font-mono">
                        {insights.visa_and_h1b_landscape?.total_active_h1b_company_postings ?? 0}
                      </div>
                      <div className="text-[11px] text-cyan-800/80 dark:text-cyan-200/80 font-medium">
                        At Active H-1B Sponsors
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/70">
                      <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 font-mono">
                        {insights.visa_and_h1b_landscape?.unstated_with_active_h1b_history ?? 0}
                      </div>
                      <div className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80 font-medium">
                        Unstated JD + H-1B Active
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/70">
                      <div className="text-lg font-black text-rose-700 dark:text-rose-300 font-mono">
                        {insights.visa_and_h1b_landscape?.explicitly_restricted ?? 0}
                      </div>
                      <div className="text-[11px] text-rose-800/80 dark:text-rose-200/80 font-medium">
                        U.S. Citizen / Restricted
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/70">
                      <div className="text-lg font-black text-amber-700 dark:text-amber-300 font-mono flex items-center gap-1">
                        <Flame className="w-4 h-4 text-amber-500" />
                        {insights.freshness?.last_7d ?? 0}
                      </div>
                      <div className="text-[11px] text-amber-800/80 dark:text-amber-200/80 font-medium">
                        New Drops (Last 7 Days)
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Degree Level Breakdown */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 mb-3">
                    <GraduationCap className="w-4 h-4 text-violet-500" />
                    <span>Extracted Degree Targets</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(insights.degree_distribution || {})
                      .sort((a, b) => b[1] - a[1])
                      .map(([deg, cnt]) => (
                        <div
                          key={deg}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-700/60 text-xs"
                        >
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {DEGREE_LABELS[deg] || deg}
                          </span>
                          <span className="font-mono font-bold text-violet-600 dark:text-violet-300">
                            {cnt}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 4. Top Hiring Companies Right Now */}
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <Building2 className="w-4 h-4 text-blue-500" />
                      <span>Top Active Hiring Companies</span>
                    </div>
                    <span className="text-[10px] text-slate-400">Click to filter</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(insights.top_companies || []).map((c) => (
                      <button
                        key={c.company}
                        type="button"
                        onClick={() => onSelectCompany && onSelectCompany(c.company)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-700/60 hover:bg-blue-50 dark:hover:bg-blue-950/60 border border-slate-200 dark:border-slate-600 hover:border-blue-300 text-xs transition-colors cursor-pointer"
                      >
                        <span className="font-semibold text-slate-700 dark:text-slate-200">{c.company}</span>
                        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{c.count}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Top Verified JD Skills (Full-width compact strip) */}
                {insights.top_skills && insights.top_skills.length > 0 && (
                  <div className="md:col-span-2 p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80">
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                        <Code2 className="w-4 h-4 text-indigo-500" />
                        <span>Most Requested Skills in Verified JDs</span>
                      </div>
                      <span className="text-[10px] text-slate-400">Click any skill to filter</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {insights.top_skills.map((item) => (
                        <button
                          key={item.skill}
                          type="button"
                          onClick={() => onSelectSkill && onSelectSkill(item.skill)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 border border-indigo-200/70 dark:border-indigo-800/70 text-xs transition-colors cursor-pointer"
                        >
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">{item.skill}</span>
                          <span className="font-mono font-bold text-indigo-500 dark:text-indigo-400">{item.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MarketInsightsPanel;
