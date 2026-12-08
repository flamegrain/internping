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
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  explicitly_restricted: {
    label: 'Citizen/No Sp.',
    className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  needs_review: {
    label: 'Visa Review',
    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  not_specified: {
    label: 'Unstated',
    className: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-700/60 dark:text-slate-400 dark:border-slate-600',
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
    <div className="w-full bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/90 dark:border-slate-700/90 shadow-xs overflow-hidden">
      <table className="w-full table-fixed text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/60 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <th className="py-3 pl-3 sm:pl-4 pr-2 w-[30%] sm:w-[22%] md:w-[19%] lg:w-[17%]">Company</th>
            <th className="py-3 px-2 w-auto">Role & Signals</th>
            <th className="hidden md:table-cell py-3 px-2 md:w-[16%] lg:w-[14%]">Location</th>
            <th className="hidden sm:table-cell py-3 px-2 sm:w-[18%] md:w-[14%] lg:w-[12%]">Pay & Auth</th>
            <th className="hidden lg:table-cell py-3 px-2 lg:w-[7%] whitespace-nowrap">Date</th>
            <th className="py-3 pl-2 pr-3 sm:pr-4 text-right w-[132px] sm:w-[176px] md:w-[196px] xl:w-[258px]">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70 text-xs">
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
                  className={`transition-colors hover:bg-blue-50/40 dark:hover:bg-slate-700/40 ${
                    applied ? 'bg-emerald-50/25 dark:bg-emerald-950/15' : ''
                  }`}
                >
                  {/* Company */}
                  <td className="py-2.5 pl-3 sm:pl-4 pr-2 align-middle">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 dark:border-slate-600 p-1 flex items-center justify-center shrink-0">
                        <img
                          src={internship.logo_url}
                          alt={internship.company}
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src =
                              'https://ui-avatars.com/api/?name=' +
                              encodeURIComponent(internship.company) +
                              '&background=6366f1&color=fff';
                          }}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => onSelectCompany && onSelectCompany(internship.company)}
                          className="font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 hover:underline truncate w-full block text-left cursor-pointer"
                          title={`Filter all openings at ${internship.company}`}
                        >
                          {internship.company}
                        </button>
                        {h1b && internship.visa_status !== 'explicitly_restricted' && (
                          <span
                            className={`text-[10px] font-semibold block truncate ${
                              h1b.tier === 'rare_or_restricted'
                                ? 'text-orange-600 dark:text-orange-400'
                                : 'text-cyan-600 dark:text-cyan-400'
                            }`}
                            title={`${h1b.label} — ${h1b.disclaimer}`}
                          >
                            {h1b.short_label}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* Role & Signals */}
                  <td className="py-2.5 px-2 align-middle min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {fresh && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-white text-[9px] font-black uppercase shrink-0">
                          NEW
                        </span>
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 truncate block min-w-0"
                        title={internship.role}
                      >
                        {internship.role}
                      </a>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[10px]">
                      <span className="md:hidden text-slate-500 dark:text-slate-400 truncate max-w-[130px]" title={loc.full}>
                        {loc.primary}
                        {loc.extra > 0 ? ` +${loc.extra}` : ''}
                      </span>
                      {deg && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-bold border border-violet-200/70 dark:border-violet-800">
                          {deg}
                        </span>
                      )}
                      {applied && onStageChange && (
                        <select
                          value={stage}
                          onChange={(e) => onStageChange(internship, e.target.value)}
                          aria-label="Application Stage"
                          className="text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded px-1 py-0.5 cursor-pointer"
                        >
                          {APPLICATION_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}
                      {internship.required_skills && (
                        <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                          {internship.required_skills}
                        </span>
                      )}
                      {deadlineStatus && (
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-bold ${
                            deadlineStatus.urgency === 'overdue'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {deadlineStatus.label}
                        </span>
                      )}
                      {note && (
                        <span className="text-amber-700 dark:text-amber-300 italic truncate max-w-[150px]" title={note}>
                          “{note}”
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Location */}
                  <td className="hidden md:table-cell py-2.5 px-2 align-middle text-slate-600 dark:text-slate-300" title={loc.full}>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate">{loc.primary}</span>
                      {loc.extra > 0 && (
                        <span className="px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 text-[10px] font-bold shrink-0">
                          +{loc.extra}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Pay & Auth */}
                  <td className="hidden sm:table-cell py-2.5 px-2 align-middle">
                    <div className="flex flex-col gap-1 items-start min-w-0">
                      {internship.salary ? (
                        <span
                          className="font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded border border-emerald-200/80 dark:border-emerald-800/70 truncate max-w-full"
                          title={internship.salary}
                        >
                          {internship.salary}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold truncate max-w-full ${visa.className}`}
                        title={internship.visa_evidence || visa.label}
                      >
                        {visa.label}
                      </span>
                    </div>
                  </td>

                  {/* Date */}
                  <td className="hidden lg:table-cell py-2.5 px-2 align-middle whitespace-nowrap text-[11px] text-slate-500 dark:text-slate-400">
                    {internship.posted_at ? (
                      <span className="font-semibold text-slate-700 dark:text-slate-200" title="Employer posted date">
                        {formatShortDate(internship.posted_at)}
                      </span>
                    ) : (
                      <span title="First seen by radar">{formatShortDate(internship.first_seen_at)}</span>
                    )}
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 pl-2 pr-3 sm:pr-4 align-middle whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1 justify-end">
                      {canExpand && (
                        <button
                          type="button"
                          onClick={() => setExpandedKey(isExpanded ? null : key)}
                          title={hasEvidence ? 'View verbatim JD evidence & options' : 'More row options'}
                          className={`hidden sm:inline-flex p-1.5 rounded-lg border cursor-pointer transition-colors shrink-0 ${
                            isExpanded
                              ? 'bg-blue-50 text-blue-600 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300'
                              : hasEvidence
                              ? 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-blue-600'
                              : 'xl:hidden bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-blue-600'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleSave(internship)}
                        title={saved ? 'Remove from Saved' : 'Save role'}
                        className={`p-1.5 rounded-lg border cursor-pointer transition-colors shrink-0 ${
                          saved
                            ? 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                            : 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-amber-500'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleApplied(internship)}
                        title={applied ? 'Marked as Applied (click to undo)' : 'Mark as Applied'}
                        className={`p-1.5 rounded-lg border cursor-pointer inline-flex items-center justify-center transition-colors shrink-0 ${
                          applied
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700'
                            : 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600 hover:text-emerald-600 hover:border-emerald-300'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(internship)}
                        title="Copy shareable role snippet"
                        className={`hidden md:inline-flex p-1.5 rounded-lg border cursor-pointer transition-colors shrink-0 ${
                          copiedKey === key
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/60'
                            : 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-blue-600'
                        }`}
                      >
                        {copiedKey === key ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      </button>
                      {onMuteCompany && (
                        <button
                          type="button"
                          onClick={() => onMuteCompany(internship.company)}
                          title={`Mute ${internship.company}`}
                          className="hidden xl:inline-flex p-1.5 rounded-lg border bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onReportClosed && (
                        <button
                          type="button"
                          onClick={() => onReportClosed(internship)}
                          title="Report closed link"
                          className="hidden xl:inline-flex p-1.5 rounded-lg border bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-700/50 dark:border-slate-600 hover:text-rose-500 cursor-pointer shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <a
                        href={internship.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-0.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold transition-colors shrink-0"
                      >
                        <span>Apply</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                </tr>

                {/* Expandable Verbatim Evidence & Row Options Drawer */}
                {isExpanded && canExpand && (
                  <tr className="bg-slate-50/80 dark:bg-slate-900/60">
                    <td colSpan={6} className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5">
                      {internship.degree_evidence && (
                        <div>
                          <strong className="text-violet-700 dark:text-violet-400">Degree: </strong>
                          {internship.degree_evidence}
                        </div>
                      )}
                      {internship.visa_evidence && (
                        <div>
                          <strong className="text-slate-800 dark:text-slate-200">Work Auth (JD): </strong>“
                          {internship.visa_evidence}”
                        </div>
                      )}
                      {h1b && (
                        <div>
                          <strong className="text-cyan-700 dark:text-cyan-400">Company H-1B Ref: </strong>
                          {h1b.label} — {h1b.disclaimer} ({h1b.source})
                        </div>
                      )}
                      {ev?.salary_quote && (
                        <div>
                          <strong className="text-emerald-700 dark:text-emerald-400">Pay Quote: </strong>“
                          {ev.salary_quote}”
                        </div>
                      )}
                      {ev?.required_skills_quote && (
                        <div>
                          <strong className="text-indigo-700 dark:text-indigo-400">Skills Quote: </strong>“
                          {ev.required_skills_quote}”
                        </div>
                      )}
                      {(onMuteCompany || onReportClosed) && (
                        <div className="pt-1 flex items-center gap-2 flex-wrap xl:hidden">
                          <button
                            type="button"
                            onClick={() => handleCopy(internship)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer md:hidden"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>{copiedKey === key ? 'Copied' : 'Copy Snippet'}</span>
                          </button>
                          {onMuteCompany && (
                            <button
                              type="button"
                              onClick={() => onMuteCompany(internship.company)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              <EyeOff className="w-3 h-3" />
                              <span>Mute {internship.company}</span>
                            </button>
                          )}
                          {onReportClosed && (
                            <button
                              type="button"
                              onClick={() => onReportClosed(internship)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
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
