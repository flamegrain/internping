import React, { useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  Share2,
  FileText,
  Clock,
  EyeOff,
  Flag,
} from 'lucide-react';
import {
  APPLICATION_STAGES,
  getJobKey,
  getDeadlineStatus,
  formatShareSnippet,
} from '../hooks/useJobTracker';
import {
  UI_TEXT,
  DEGREE_SHORT_LABELS,
  VISA_TEXT,
  STAGE_LABELS,
  formatCompanyName,
  getCompanyFullTitle,
  getJobRole,
  getJobLocation,
  formatSalaryLocalized,
  getLocalizedExtractionEvidence,
  getLocalizedEvidenceText,
  formatDateLocalized,
  getH1bMetaLocalized,
} from '../i18n';

const VISA_STYLE = {
  sponsorship_explicitly_supported: {
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    textClass: 'text-emerald-800 dark:text-emerald-400 font-medium',
  },
  explicitly_restricted: {
    dotClass: 'bg-red-600 dark:bg-red-400',
    textClass: 'text-red-700 dark:text-red-400 font-medium',
  },
  needs_review: {
    dotClass: 'bg-orange-600 dark:bg-orange-400',
    textClass: 'text-orange-800 dark:text-orange-400 font-medium',
  },
  not_specified: {
    dotClass: '',
    textClass: 'text-stone-400 dark:text-stone-500',
  },
};

function formatCompactLocation(rawLoc, fallback = 'United States') {
  const cleaned = String(rawLoc || fallback)
    .replace(/^\d+\s*locations?\s*[,;:-]?\s*/i, '')
    .trim();
  const parts = cleaned
    .split(/\s*[;；]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return { primary: cleaned || fallback, extra: 0, full: cleaned || fallback };
  return { primary: parts[0], extra: parts.length - 1, full: parts.join(' • ') };
}

const InternshipTable = ({
  internships,
  lang = 'en',
  isSaved,
  isApplied,
  isNew,
  getAppliedStage,
  getNote,
  getDeadline,
  onToggleSave,
  onToggleApplied,
  onStageChange,
  onSelectCompany,
  onMuteCompany,
  onReportClosed,
  onTrackEvent,
}) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const stageLabels = STAGE_LABELS[lang] || STAGE_LABELS.en;
  const degreeShort = DEGREE_SHORT_LABELS[lang] || DEGREE_SHORT_LABELS.en;
  const visaCopyMap = VISA_TEXT[lang] || VISA_TEXT.en;
  const [expandedKey, setExpandedKey] = useState(null);
  const [showOriginalKey, setShowOriginalKey] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  const handleCopy = async (internship) => {
    const key = getJobKey(internship);
    const snippet = formatShareSnippet(internship, lang);
    try {
      await navigator.clipboard.writeText(snippet);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = snippet;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
    if (onTrackEvent) {
      onTrackEvent('share_snippet', {
        internship_id: internship.id,
        company: internship.company,
        label: 'table',
      });
    }
  };

  return (
    <div className="w-full bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
      <table className="w-full table-fixed text-left border-collapse">
        <thead>
          <tr className="border-b border-[#E7E5E0] dark:border-[#322F2B] bg-[#FAF9F6] dark:bg-[#161514] text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            <th className="py-3 pl-3 sm:pl-4 pr-2 w-[30%] sm:w-[22%] md:w-[19%] lg:w-[17%]">{t.thCompany}</th>
            <th className="py-3 px-2 w-auto">{t.thRoleStack}</th>
            <th className="hidden md:table-cell py-3 px-2 md:w-[16%] lg:w-[14%]">{t.thLocation}</th>
            <th className="hidden sm:table-cell py-3 px-2 sm:w-[18%] md:w-[15%] lg:w-[13%]">{t.thPayAuth}</th>
            <th className="hidden lg:table-cell py-3 px-2 lg:w-[7%] whitespace-nowrap">{t.thDate}</th>
            <th className="py-3 pl-2 pr-3 sm:pr-4 text-right w-[160px] sm:w-[196px] md:w-[228px] xl:w-[294px]">{t.thActions}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E7E5E0]/80 dark:divide-[#322F2B] text-xs">
          {internships.map((internship) => {
            const key = getJobKey(internship);
            const saved = isSaved(internship);
            const applied = isApplied(internship);
            const fresh = isNew ? isNew(internship) : false;
            const stage = getAppliedStage(internship);
            const note = getNote ? getNote(internship) : '';
            const deadline = getDeadline ? getDeadline(internship) : '';
            const deadlineStatus = getDeadlineStatus(deadline, lang);
            const loc = formatCompactLocation(
              getJobLocation(internship, lang),
              lang === 'zh' ? '美国' : 'United States'
            );
            const visaKey = internship.visa_status || 'not_specified';
            const visa = {
              ...(VISA_STYLE[visaKey] || VISA_STYLE.not_specified),
              label: (visaCopyMap[visaKey] || visaCopyMap.not_specified).shortLabel,
            };
            const h1b = getH1bMetaLocalized(internship.company_h1b_history, lang);
            const deg = internship.degree_level ? degreeShort[internship.degree_level] : null;
            const ev = getLocalizedExtractionEvidence(internship, lang);
            const enEv = getLocalizedExtractionEvidence(internship, 'en');
            const displayDegreeEvidence = getLocalizedEvidenceText(internship, 'degree_evidence', lang);
            const displayVisaEvidence = getLocalizedEvidenceText(internship, 'visa_evidence', lang);
            const displayCompany = formatCompanyName(internship.company, lang, true);
            const fullCompanyTitle = getCompanyFullTitle(internship.company, lang);
            const displayRole = getJobRole(internship, lang);
            const displaySalary = formatSalaryLocalized(internship.salary, lang);
            const hasEvidence = Boolean(
              internship.visa_evidence ||
                internship.degree_evidence ||
                ev?.salary_quote ||
                ev?.required_skills_quote ||
                h1b
            );
            const canExpand = hasEvidence || Boolean(onMuteCompany || onReportClosed);
            const isExpanded = expandedKey === key;
            const showingOrig = showOriginalKey === key;

            return (
              <React.Fragment key={key}>
                <tr
                  className={`transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#282623]/60 ${
                    applied ? 'bg-[#FAF9F6]/70 dark:bg-[#1C1B19]' : ''
                  }`}
                >
                  {/* Company */}
                  <td className="py-3 pl-3 sm:pl-4 pr-2 align-middle">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-white border border-[#E7E5E0] dark:border-[#322F2B] p-1 flex items-center justify-center shrink-0">
                        <img
                          src={internship.logo_url}
                          alt={internship.company}
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src =
                              'https://ui-avatars.com/api/?name=' +
                              encodeURIComponent(internship.company) +
                              '&background=57534e&color=faf9f6';
                          }}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onSelectCompany && onSelectCompany(internship.company)}
                          className="font-semibold text-stone-900 dark:text-[#F5F3EE] hover:text-orange-700 dark:hover:text-orange-400 hover:underline truncate w-full block text-left cursor-pointer"
                          title={t.viewAllOpeningsAt(fullCompanyTitle)}
                        >
                          {displayCompany}
                        </button>
                        {h1b && internship.visa_status !== 'explicitly_restricted' && (
                          <span
                            className="text-[11px] text-stone-400 dark:text-stone-500 block truncate"
                            title={`${h1b.label} — ${h1b.disclaimer}`}
                          >
                            {h1b.short_label}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* Role & Stack */}
                  <td className="py-3 px-2 align-middle min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      {fresh && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-orange-700 dark:bg-orange-500 shrink-0"
                          title={t.newSinceLastVisit}
                        />
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-stone-900 dark:text-[#F5F3EE] hover:text-orange-700 dark:hover:text-orange-400 truncate block min-w-0"
                        title={lang === 'zh' && internship.role_zh ? `${internship.role_zh} (${internship.role})` : internship.role}
                      >
                        {displayRole}
                      </a>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px]">
                      <span className="md:hidden text-stone-500 dark:text-stone-400 truncate max-w-[130px]" title={loc.full}>
                        {loc.primary}
                        {loc.extra > 0 ? ` +${loc.extra}` : ''}
                      </span>
                      {deg && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#F5F3EE] dark:bg-[#282623] text-stone-600 dark:text-stone-300 font-medium border border-[#E7E5E0] dark:border-[#322F2B] text-[10px]">
                          {deg}
                        </span>
                      )}
                      {applied && onStageChange && (
                        <select
                          value={stage}
                          onChange={(e) => onStageChange(internship, e.target.value)}
                          aria-label={t.applicationStageAria}
                          className="text-[10px] font-semibold bg-[#F5F3EE] dark:bg-[#282623] text-emerald-800 dark:text-emerald-400 border border-[#E7E5E0] dark:border-[#322F2B] rounded-md px-1 py-0.5 cursor-pointer"
                        >
                          {APPLICATION_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {stageLabels[st] || st}
                            </option>
                          ))}
                        </select>
                      )}
                      {internship.required_skills && (
                        <span className="text-stone-500 dark:text-stone-400 truncate max-w-[240px]">
                          {internship.required_skills}
                        </span>
                      )}
                      {deadlineStatus && (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            deadlineStatus.urgency === 'overdue'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-orange-700 dark:text-orange-400'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {deadlineStatus.label}
                        </span>
                      )}
                      {note && (
                        <span className="text-stone-500 dark:text-stone-400 italic truncate max-w-[150px]" title={note}>
                          “{note}”
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Location */}
                  <td className="hidden md:table-cell py-3 px-2 align-middle text-stone-600 dark:text-stone-300" title={loc.full}>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate">{loc.primary}</span>
                      {loc.extra > 0 && (
                        <span className="text-[11px] font-semibold text-stone-800 dark:text-stone-200 shrink-0">
                          +{loc.extra}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Pay & Auth */}
                  <td className="hidden sm:table-cell py-3 px-2 align-middle">
                    <div className="flex flex-col gap-0.5 items-start min-w-0">
                      {displaySalary ? (
                        <span
                          className="font-semibold tabular-nums text-stone-900 dark:text-[#F5F3EE] bg-[#F5F3EE] dark:bg-[#282623] px-1.5 py-0.5 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] truncate max-w-full"
                          title={displaySalary}
                        >
                          {displaySalary}
                        </span>
                      ) : (
                        <span className="text-stone-400 text-[11px]">—</span>
                      )}
                      <span
                        className={`text-[11px] inline-flex items-center gap-1.5 truncate max-w-full ${visa.textClass}`}
                        title={displayVisaEvidence || visa.label}
                      >
                        {visa.dotClass && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${visa.dotClass}`} />}
                        <span className="truncate">{visa.label}</span>
                      </span>
                    </div>
                  </td>

                  {/* Date */}
                  <td className="hidden lg:table-cell py-3 px-2 align-middle whitespace-nowrap text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                    {internship.posted_at ? (
                      <span className="font-medium text-stone-700 dark:text-stone-300" title={t.employerPostedDate}>
                        {formatDateLocalized(internship.posted_at, lang) || '—'}
                      </span>
                    ) : (
                      <span title={t.firstSeenByRadar}>{formatDateLocalized(internship.first_seen_at, lang) || '—'}</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-3 pl-2 pr-3 sm:pr-4 align-middle whitespace-nowrap text-right">
                    <div className="flex w-full items-center gap-1 justify-end">
                      {canExpand && (
                        <button
                          type="button"
                          onClick={() => setExpandedKey(isExpanded ? null : key)}
                          title={hasEvidence ? t.viewEvidenceTooltip : t.moreRowOptionsTooltip}
                          className={`hidden sm:inline-flex w-7 h-7 items-center justify-center rounded-lg border cursor-pointer transition-colors shrink-0 ${
                            isExpanded
                              ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                              : hasEvidence
                              ? 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                              : 'xl:hidden bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleSave(internship)}
                        title={saved ? t.removeFromSaved : t.saveRole}
                        className={`w-7 h-7 inline-flex items-center justify-center rounded-lg border cursor-pointer transition-colors shrink-0 ${
                          saved
                            ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                            : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleApplied(internship)}
                        title={applied ? t.markedAsAppliedUndo : t.markAsApplied}
                        className={`w-7 h-7 inline-flex items-center justify-center rounded-lg border cursor-pointer transition-colors shrink-0 ${
                          applied
                            ? 'bg-[#F5F3EE] dark:bg-[#282623] text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800/80'
                            : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(internship)}
                        title={t.copySnippetTitle}
                        className={`hidden md:inline-flex w-7 h-7 items-center justify-center rounded-lg border cursor-pointer transition-colors shrink-0 ${
                          copiedKey === key
                            ? 'bg-[#F5F3EE] text-emerald-700 border-emerald-300 dark:bg-[#282623] dark:text-emerald-400'
                            : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                        }`}
                      >
                        {copiedKey === key ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      </button>
                      {onMuteCompany && (
                        <button
                          type="button"
                          onClick={() => onMuteCompany(internship.company)}
                          title={t.muteCompanyTitle(fullCompanyTitle)}
                          className="hidden xl:inline-flex w-7 h-7 items-center justify-center rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white cursor-pointer shrink-0"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onReportClosed && (
                        <button
                          type="button"
                          onClick={() => onReportClosed(internship)}
                          title={t.reportClosedTitle}
                          className="hidden xl:inline-flex w-7 h-7 items-center justify-center rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (onTrackEvent) {
                            onTrackEvent('apply_click', {
                              internship_id: internship.id,
                              company: internship.company,
                              label: internship.role_category || 'table',
                            });
                          }
                        }}
                        className="ml-0.5 inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-[11px] font-semibold transition-colors shrink-0"
                      >
                        <span>{t.applyBtn}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                </tr>

                {/* Expandable Verbatim Evidence & Row Options Drawer */}
                {isExpanded && canExpand && (
                  <tr className="bg-[#FAF9F6] dark:bg-[#161514]">
                    <td colSpan={6} className="px-4 py-3 text-[11px] text-stone-600 dark:text-stone-300 space-y-1.5">
                      {displayDegreeEvidence && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">{t.degreeEvidenceLabel}: </strong>
                          {showingOrig ? internship.degree_evidence : displayDegreeEvidence}
                        </div>
                      )}
                      {displayVisaEvidence && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">{t.workAuthJdLabel}: </strong>“
                          {showingOrig ? internship.visa_evidence : displayVisaEvidence}”
                        </div>
                      )}
                      {h1b && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">{t.companyH1bRefLabel}: </strong>
                          {h1b.label} — {h1b.disclaimer} ({h1b.source})
                        </div>
                      )}
                      {ev?.salary_quote && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">{t.payQuoteLabel}: </strong>“
                          {showingOrig ? enEv?.salary_quote : ev.salary_quote}”
                        </div>
                      )}
                      {ev?.required_skills_quote && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">{t.skillsQuoteLabel}: </strong>“
                          {showingOrig ? enEv?.required_skills_quote : ev.required_skills_quote}”
                        </div>
                      )}
                      {lang === 'zh' && hasEvidence && (
                        <div className="pt-0.5">
                          <button
                            type="button"
                            onClick={() => setShowOriginalKey(showingOrig ? null : key)}
                            className="text-[10px] text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 underline cursor-pointer"
                          >
                            {showingOrig ? t.hideOriginalToggle : t.originalQuoteToggle}
                          </button>
                        </div>
                      )}
                      {(onMuteCompany || onReportClosed) && (
                        <div className="pt-1 flex items-center gap-2 flex-wrap xl:hidden">
                          <button
                            type="button"
                            onClick={() => handleCopy(internship)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 hover:text-stone-900 cursor-pointer md:hidden"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>{copiedKey === key ? t.copiedShort : t.copySnippet}</span>
                          </button>
                          {onMuteCompany && (
                            <button
                              type="button"
                              onClick={() => onMuteCompany(internship.company)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>{t.muteCompanyBtn(fullCompanyTitle)}</span>
                            </button>
                          )}
                          {onReportClosed && (
                            <button
                              type="button"
                              onClick={() => onReportClosed(internship)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 hover:text-red-600 cursor-pointer"
                            >
                              <Flag className="w-3 h-3" />
                              <span>{t.reportClosedBtn}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default InternshipTable;
