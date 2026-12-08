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

const DEGREE_SHORT = {
  underclassmen: 'Fr/So',
  bachelors: 'BS',
  bs_ms: 'BS/MS',
  masters: 'MS',
  ms_phd: 'MS/PhD',
  phd: 'PhD',
  bs_ms_phd: 'BS/MS/PhD',
};

const VISA_SHORT = {
  sponsorship_explicitly_supported: {
    label: 'Sponsor OK',
    dotClass: 'bg-emerald-600 dark:bg-emerald-400',
    textClass: 'text-emerald-800 dark:text-emerald-400 font-medium',
  },
  explicitly_restricted: {
    label: 'Citizen / No Sp.',
    dotClass: 'bg-red-600 dark:bg-red-400',
    textClass: 'text-red-700 dark:text-red-400 font-medium',
  },
  needs_review: {
    label: 'Visa Review',
    dotClass: 'bg-orange-600 dark:bg-orange-400',
    textClass: 'text-orange-800 dark:text-orange-400 font-medium',
  },
  not_specified: {
    label: 'Unstated',
    dotClass: '',
    textClass: 'text-stone-400 dark:text-stone-500',
  },
};

function formatCompactLocation(rawLoc) {
  const cleaned = String(rawLoc || 'United States')
    .replace(/^\d+\s*locations?\s*[,;:-]?\s*/i, '')
    .trim();
  const parts = cleaned
    .split(/\s*;\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return { primary: cleaned || 'United States', extra: 0, full: cleaned };
  return { primary: parts[0], extra: parts.length - 1, full: parts.join(' • ') };
}

function formatShortDate(dateString) {
  if (!dateString) return '—';
  try {
    return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '—';
  }
}

const InternshipTable = ({
  internships,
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
}) => {
  const [expandedKey, setExpandedKey] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);

  const handleCopy = async (internship) => {
    const key = getJobKey(internship);
    const snippet = formatShareSnippet(internship);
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
  };

  return (
    <div className="w-full bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
      <table className="w-full table-fixed text-left border-collapse">
        <thead>
          <tr className="border-b border-[#E7E5E0] dark:border-[#322F2B] bg-[#FAF9F6] dark:bg-[#161514] text-[11px] font-semibold text-stone-500 dark:text-stone-400">
            <th className="py-3 pl-3 sm:pl-4 pr-2 w-[30%] sm:w-[22%] md:w-[19%] lg:w-[17%]">Company</th>
            <th className="py-3 px-2 w-auto">Role &amp; Stack</th>
            <th className="hidden md:table-cell py-3 px-2 md:w-[16%] lg:w-[14%]">Location</th>
            <th className="hidden sm:table-cell py-3 px-2 sm:w-[18%] md:w-[15%] lg:w-[13%]">Pay &amp; Auth</th>
            <th className="hidden lg:table-cell py-3 px-2 lg:w-[7%] whitespace-nowrap">Date</th>
            <th className="py-3 pl-2 pr-3 sm:pr-4 text-right w-[160px] sm:w-[196px] md:w-[228px] xl:w-[294px]">Actions</th>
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
            const deadlineStatus = getDeadlineStatus(deadline);
            const loc = formatCompactLocation(internship.location);
            const visa = VISA_SHORT[internship.visa_status || 'not_specified'] || VISA_SHORT.not_specified;
            const h1b = internship.company_h1b_history;
            const deg = internship.degree_level ? DEGREE_SHORT[internship.degree_level] : null;
            let ev = null;
            if (internship.extraction_evidence) {
              try {
                ev = JSON.parse(internship.extraction_evidence);
              } catch {
                ev = null;
              }
            }
            const hasEvidence = Boolean(
              internship.visa_evidence ||
                internship.degree_evidence ||
                ev?.salary_quote ||
                ev?.required_skills_quote ||
                h1b
            );
            const canExpand = hasEvidence || Boolean(onMuteCompany || onReportClosed);
            const isExpanded = expandedKey === key;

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
                          title={`Filter all openings at ${internship.company}`}
                        >
                          {internship.company}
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
                          title="New since last visit"
                        />
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-stone-900 dark:text-[#F5F3EE] hover:text-orange-700 dark:hover:text-orange-400 truncate block min-w-0"
                        title={internship.role}
                      >
                        {internship.role}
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
                          aria-label="Application Stage"
                          className="text-[10px] font-semibold bg-[#F5F3EE] dark:bg-[#282623] text-emerald-800 dark:text-emerald-400 border border-[#E7E5E0] dark:border-[#322F2B] rounded-md px-1 py-0.5 cursor-pointer"
                        >
                          {APPLICATION_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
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
                      {internship.salary ? (
                        <span
                          className="font-semibold tabular-nums text-stone-900 dark:text-[#F5F3EE] bg-[#F5F3EE] dark:bg-[#282623] px-1.5 py-0.5 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] truncate max-w-full"
                          title={internship.salary}
                        >
                          {internship.salary}
                        </span>
                      ) : (
                        <span className="text-stone-400 text-[11px]">—</span>
                      )}
                      <span
                        className={`text-[11px] inline-flex items-center gap-1.5 truncate max-w-full ${visa.textClass}`}
                        title={internship.visa_evidence || visa.label}
                      >
                        {visa.dotClass && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${visa.dotClass}`} />}
                        <span className="truncate">{visa.label}</span>
                      </span>
                    </div>
                  </td>

                  {/* Date */}
                  <td className="hidden lg:table-cell py-3 px-2 align-middle whitespace-nowrap text-[11px] tabular-nums text-stone-500 dark:text-stone-400">
                    {internship.posted_at ? (
                      <span className="font-medium text-stone-700 dark:text-stone-300" title="Employer posted date">
                        {formatShortDate(internship.posted_at)}
                      </span>
                    ) : (
                      <span title="First seen by radar">{formatShortDate(internship.first_seen_at)}</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-3 pl-2 pr-3 sm:pr-4 align-middle whitespace-nowrap text-right">
                    <div className="flex w-full items-center gap-1 justify-end">
                      {canExpand && (
                        <button
                          type="button"
                          onClick={() => setExpandedKey(isExpanded ? null : key)}
                          title={hasEvidence ? 'View verbatim JD evidence & options' : 'More row options'}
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
                        title={saved ? 'Remove from Saved' : 'Save role'}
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
                        title={applied ? 'Marked as Applied (click to undo)' : 'Mark as Applied'}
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
                        title="Copy shareable role snippet"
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
                          title={`Mute ${internship.company}`}
                          className="hidden xl:inline-flex w-7 h-7 items-center justify-center rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white cursor-pointer shrink-0"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onReportClosed && (
                        <button
                          type="button"
                          onClick={() => onReportClosed(internship)}
                          title="Report closed link"
                          className="hidden xl:inline-flex w-7 h-7 items-center justify-center rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-0.5 inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-lg bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-[11px] font-semibold transition-colors shrink-0"
                      >
                        <span>Apply</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                </tr>

                {/* Expandable Verbatim Evidence & Row Options Drawer */}
                {isExpanded && canExpand && (
                  <tr className="bg-[#FAF9F6] dark:bg-[#161514]">
                    <td colSpan={6} className="px-4 py-3 text-[11px] text-stone-600 dark:text-stone-300 space-y-1.5">
                      {internship.degree_evidence && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">Degree: </strong>
                          {internship.degree_evidence}
                        </div>
                      )}
                      {internship.visa_evidence && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">Work Auth (JD): </strong>“
                          {internship.visa_evidence}”
                        </div>
                      )}
                      {h1b && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">Company H-1B Ref: </strong>
                          {h1b.label} — {h1b.disclaimer} ({h1b.source})
                        </div>
                      )}
                      {ev?.salary_quote && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">Pay Quote: </strong>“
                          {ev.salary_quote}”
                        </div>
                      )}
                      {ev?.required_skills_quote && (
                        <div>
                          <strong className="text-stone-900 dark:text-[#F5F3EE]">Skills Quote: </strong>“
                          {ev.required_skills_quote}”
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
                            <span>{copiedKey === key ? 'Copied' : 'Copy Snippet'}</span>
                          </button>
                          {onMuteCompany && (
                            <button
                              type="button"
                              onClick={() => onMuteCompany(internship.company)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white cursor-pointer"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Mute {internship.company}</span>
                            </button>
                          )}
                          {onReportClosed && (
                            <button
                              type="button"
                              onClick={() => onReportClosed(internship)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 hover:text-red-600 cursor-pointer"
                            >
                              <Flag className="w-3 h-3" />
                              <span>Report Closed</span>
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
