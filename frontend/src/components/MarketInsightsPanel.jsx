import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  DollarSign,
  GraduationCap,
  Landmark,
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
      <div className="bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden transition-colors">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] dark:hover:bg-[#282623]/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-center text-stone-600 dark:text-stone-300 shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-[#F5F3EE] flex items-center gap-2 flex-wrap">
                <span>Recruiting Season Market Insights</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F5F3EE] dark:bg-[#282623] text-stone-500 dark:text-stone-400 border border-[#E7E5E0] dark:border-[#322F2B]">
                  Live DB Benchmarks
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                Disclosed pay medians, degree breakdown, USCIS H-1B sponsor landscape &amp; top hiring companies
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 dark:text-stone-300 shrink-0">
            <span>{expanded ? 'Hide' : 'Explore'}</span>
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </button>

        {expanded && (
          <div className="p-4 border-t border-[#E7E5E0] dark:border-[#322F2B] bg-[#FAF9F6] dark:bg-[#161514]">
            {loading || !insights ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 animate-pulse">
                {[...Array(4)].map((_, idx) => (
                  <div key={idx} className="h-36 rounded-xl bg-[#F5F3EE] dark:bg-[#1F1E1C]" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* 1. Disclosed Hourly Pay Benchmarks */}
                <div className="p-4 rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]">
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE]">
                      <DollarSign className="w-3.5 h-3.5 text-stone-400" />
                      <span>Disclosed Hourly Pay Benchmarks</span>
                    </div>
                    {insights.compensation_overall?.median_hourly && (
                      <span className="text-xs font-semibold tabular-nums text-stone-900 dark:text-[#F5F3EE]">
                        Median ${insights.compensation_overall.median_hourly}/hr{' '}
                        <span className="text-stone-400 font-normal">(n={insights.compensation_overall.count})</span>
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {Object.entries(insights.compensation_by_category || {})
                      .slice(0, 5)
                      .map(([cat, stats]) => (
                        <div key={cat} className="flex items-center justify-between text-xs gap-2">
                          <span className="text-stone-600 dark:text-stone-300 font-medium truncate">
                            {CATEGORY_LABELS[cat] || cat}{' '}
                            <span className="text-stone-400 text-[11px]">(n={stats.count})</span>
                          </span>
                          <div className="flex items-center gap-2 shrink-0 tabular-nums text-[11px]">
                            <span className="text-stone-400">
                              ${stats.p25_hourly}–${stats.p75_hourly}
                            </span>
                            <span className="font-semibold text-stone-900 dark:text-[#F5F3EE] bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] px-2 py-0.5 rounded-md">
                              ${stats.median_hourly}/hr
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 2. Visa & USCIS H-1B Sponsor Landscape */}
                <div className="p-4 rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE]">
                      <Landmark className="w-3.5 h-3.5 text-stone-400" />
                      <span>Visa &amp; Company H-1B Landscape</span>
                    </div>
                    <span className="text-[11px] text-stone-400">USCIS FY20–25 Ref</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
                      <div className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums">
                        {insights.visa_and_h1b_landscape?.total_active_h1b_company_postings ?? 0}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        At Active H-1B Sponsors
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
                      <div className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        {insights.visa_and_h1b_landscape?.unstated_with_active_h1b_history ?? 0}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        Unstated JD + H-1B Active
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
                      <div className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400" />
                        {insights.visa_and_h1b_landscape?.explicitly_restricted ?? 0}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        U.S. Citizen / Restricted
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
                      <div className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-700 dark:bg-orange-500" />
                        {insights.freshness?.last_7d ?? 0}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">
                        New Drops (Last 7 Days)
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Degree Level Breakdown */}
                <div className="p-4 rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] mb-3">
                    <GraduationCap className="w-3.5 h-3.5 text-stone-400" />
                    <span>Extracted Degree Targets</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(insights.degree_distribution || {})
                      .sort((a, b) => b[1] - a[1])
                      .map(([deg, cnt]) => (
                        <div
                          key={deg}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-xs"
                        >
                          <span className="font-medium text-stone-700 dark:text-stone-300">
                            {DEGREE_LABELS[deg] || deg}
                          </span>
                          <span className="tabular-nums font-semibold text-stone-900 dark:text-[#F5F3EE]">
                            {cnt}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* 4. Top Hiring Companies Right Now */}
                <div className="p-4 rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE]">
                      <Building2 className="w-3.5 h-3.5 text-stone-400" />
                      <span>Top Active Hiring Companies</span>
                    </div>
                    <span className="text-[11px] text-stone-400">Click to filter</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(insights.top_companies || []).map((c) => (
                      <button
                        key={c.company}
                        type="button"
                        onClick={() => onSelectCompany && onSelectCompany(c.company)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 dark:hover:border-stone-500 border border-[#E7E5E0] dark:border-[#322F2B] text-xs transition-colors cursor-pointer"
                      >
                        <span className="font-medium text-stone-700 dark:text-stone-200">{c.company}</span>
                        <span className="tabular-nums font-semibold text-stone-500 dark:text-stone-400">{c.count}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 5. Top Verified JD Skills */}
                {insights.top_skills && insights.top_skills.length > 0 && (
                  <div className="md:col-span-2 p-4 rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]">
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE]">
                        <Code2 className="w-3.5 h-3.5 text-stone-400" />
                        <span>Most Requested Skills in Verified JDs</span>
                      </div>
                      <span className="text-[11px] text-stone-400">Click any skill to filter</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {insights.top_skills.map((item) => (
                        <button
                          key={item.skill}
                          type="button"
                          onClick={() => onSelectSkill && onSelectSkill(item.skill)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 dark:hover:border-stone-500 border border-[#E7E5E0] dark:border-[#322F2B] text-xs transition-colors cursor-pointer"
                        >
                          <span className="font-medium text-stone-800 dark:text-stone-200">{item.skill}</span>
                          <span className="tabular-nums text-stone-400">{item.count}</span>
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
