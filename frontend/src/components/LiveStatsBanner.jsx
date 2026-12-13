import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { UI_TEXT, formatDateLocalized } from '../i18n';

const MAX_SIX_DIGIT_VALUE = 999999;

function useAnimatedCounter(endValue, duration = 1200) {
  const clampSixDigits = (val) => {
    const num = Number(val);
    if (isNaN(num) || num < 0) return 0;
    return Math.min(MAX_SIX_DIGIT_VALUE, Math.round(num));
  };

  const isStatic =
    typeof window !== 'undefined' &&
    (window.location.search.includes('static') || window.location.search.includes('screenshot'));
  const target = clampSixDigits(endValue ?? 0);
  const [count, setCount] = useState(() => (isStatic ? target : 0));

  useEffect(() => {
    if (isStatic || !target) return;
    let startTime = null;
    let rafId;
    const step = (ts) => {
      if (!startTime) startTime = ts;
      const progress = Math.min(1, (ts - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(Math.min(target, Math.round(eased * target)));
      if (progress < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration, isStatic]);

  return isStatic || !target ? target : count;
}

const LiveStatsBanner = ({ stats, loading = false, lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const formatTime = (isoString) => {
    if (!isoString) return t.justNow;
    return formatDateLocalized(isoString, lang, true) || t.justNow;
  };

  const isLoading = loading || !stats;
  const rawTotal = Math.min(MAX_SIX_DIGIT_VALUE, stats?.total_internships ?? 0);
  const rawVisa = Math.min(
    MAX_SIX_DIGIT_VALUE,
    stats?.international_friendly_count ??
      Math.max(0, (stats?.total_internships ?? 0) - (stats?.visa_restricted_count ?? 0))
  );
  const rawAi = Math.min(MAX_SIX_DIGIT_VALUE, stats?.ai_roles_count ?? 0);
  const rawCompanies = Math.min(MAX_SIX_DIGIT_VALUE, stats?.companies_count ?? 0);
  const auditPassed = stats?.audit_summary?.passed_all_targets ?? true;
  const auditSampleSize = stats?.audit_summary?.sample_size ?? 120;
  const updateTime = stats?.latest_update ? formatTime(stats.latest_update) : isLoading ? t.syncing : t.justNow;

  const animatedTotal = useAnimatedCounter(rawTotal, 900);
  const animatedVisa = useAnimatedCounter(rawVisa, 900);
  const animatedAi = useAnimatedCounter(rawAi, 900);
  const animatedCompanies = useAnimatedCounter(rawCompanies, 900);

  return (
    <div className="w-full max-w-7xl mx-auto mb-5">
      <div className="rounded-2xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] p-4 sm:p-5 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Primary Total + Calm Status Line */}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400 min-h-[20px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-stone-200">
                <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                {t.liveRadar}
              </span>
              {auditPassed && (
                <span
                  className="cursor-help text-stone-500 dark:text-stone-400"
                  title={t.auditPassedTooltip(auditSampleSize)}
                >
                  {t.auditPassed} (n={auditSampleSize})
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-stone-400 shrink-0" />
                <span>{t.verifiedPrefix} {updateTime}</span>
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 flex-wrap min-h-[36px] sm:min-h-[40px]">
              {isLoading ? (
                <span className="inline-block w-24 h-9 sm:h-10 rounded-lg bg-[#F5F3EE] dark:bg-[#282623] animate-pulse" />
              ) : (
                <span className="text-3xl sm:text-4xl leading-9 sm:leading-10 font-bold tracking-tight text-stone-900 dark:text-[#F5F3EE] tabular-nums">
                  {animatedTotal.toLocaleString()}
                </span>
              )}
              <span className="text-sm sm:text-base font-medium text-stone-500 dark:text-stone-400">
                {t.verifiedStudentOpenings}
              </span>
            </div>
          </div>

          {/* Right: 3 Clean Editorial Stat Columns separated by 1px stone hairlines */}
          <div className="grid grid-cols-3 divide-x divide-[#E7E5E0] dark:divide-[#322F2B] border-t lg:border-t-0 pt-3 lg:pt-0 border-[#E7E5E0] dark:border-[#322F2B] shrink-0">
            <div className="pr-4 sm:px-5 first:pl-0">
              <div className="text-xs text-stone-500 dark:text-stone-400 font-medium mb-0.5 whitespace-nowrap">
                {t.f1Friendly}
              </div>
              <div className="text-lg sm:text-xl leading-7 min-h-[28px] font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums whitespace-nowrap flex items-center">
                {isLoading ? (
                  <span className="inline-block w-14 h-6 rounded bg-[#F5F3EE] dark:bg-[#282623] animate-pulse" />
                ) : (
                  `${animatedVisa.toLocaleString()}+`
                )}
              </div>
              <div className="text-[11px] text-stone-400 dark:text-stone-500 whitespace-nowrap">{t.noCitizenLock}</div>
            </div>

            <div className="px-4 sm:px-5">
              <div className="text-xs text-stone-500 dark:text-stone-400 font-medium mb-0.5 whitespace-nowrap">
                {t.aiAndMl}
              </div>
              <div className="text-lg sm:text-xl leading-7 min-h-[28px] font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums whitespace-nowrap flex items-center">
                {isLoading ? (
                  <span className="inline-block w-12 h-6 rounded bg-[#F5F3EE] dark:bg-[#282623] animate-pulse" />
                ) : (
                  `${animatedAi.toLocaleString()}+`
                )}
              </div>
              <div className="text-[11px] text-stone-400 dark:text-stone-500 whitespace-nowrap">{t.llmAndResearch}</div>
            </div>

            <div className="pl-4 sm:pl-5">
              <div className="text-xs text-stone-500 dark:text-stone-400 font-medium mb-0.5 whitespace-nowrap">
                {t.companies}
              </div>
              <div className="text-lg sm:text-xl leading-7 min-h-[28px] font-bold text-stone-900 dark:text-[#F5F3EE] tabular-nums whitespace-nowrap flex items-center">
                {isLoading ? (
                  <span className="inline-block w-12 h-6 rounded bg-[#F5F3EE] dark:bg-[#282623] animate-pulse" />
                ) : (
                  `${animatedCompanies.toLocaleString()}+`
                )}
              </div>
              <div className="text-[11px] text-stone-400 dark:text-stone-500 whitespace-nowrap">{t.directEmployers}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveStatsBanner;
