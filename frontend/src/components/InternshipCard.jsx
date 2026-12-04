import React, { useState } from 'react';
import {
  MapPin,
  Building,
  Calendar,
  ExternalLink,
  Zap,
  Globe,
  ShieldCheck,
  CheckCircle2,
  Code2,
  Sparkles,
  AlertTriangle,
  Bookmark,
  Check,
  FileText,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Flag,
  Landmark,
  StickyNote,
  EyeOff,
  Share2,
  Clock,
} from 'lucide-react';
import { APPLICATION_STAGES, getDeadlineStatus, formatShareSnippet } from '../hooks/useJobTracker';

const SOURCE_TIER_BADGES = {
  official_api: {
    label: 'Official API',
    className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    Icon: ShieldCheck,
  },
  public_ats: {
    label: 'Public ATS',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    Icon: ShieldCheck,
  },
  official_portal: {
    label: 'Official Portal',
    className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    Icon: ShieldCheck,
  },
  community_verified: {
    label: 'Verified',
    className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/70 dark:text-slate-300 dark:border-slate-600',
    Icon: CheckCircle2,
  },
};

const ROLE_CATEGORY_BADGES = {
  ai_ml: {
    label: 'AI / ML',
    className: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white border-transparent',
  },
  software_engineering: {
    label: 'SWE',
    className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  },
  data_analytics: {
    label: 'Data',
    className: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
  },
  research: {
    label: 'Research',
    className: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
  },
  other: {
    label: 'Quant / PM',
    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
};

const DEGREE_LEVEL_BADGES = {
  underclassmen: {
    label: 'Underclassmen',
    className: 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-950/60 dark:text-lime-300 dark:border-lime-800',
  },
  bachelors: {
    label: 'BS / Undergrad',
    className: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  bs_ms: {
    label: 'BS / MS',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  },
  masters: {
    label: "Master's / MS",
    className: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  },
  ms_phd: {
    label: 'MS / PhD',
    className: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800',
  },
  phd: {
    label: 'PhD Only',
    className: 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/80 dark:text-purple-200 dark:border-purple-700',
  },
  bs_ms_phd: {
    label: 'BS / MS / PhD',
    className: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-700/70 dark:text-slate-300 dark:border-slate-600',
  },
};

const H1B_HISTORY_STYLES = {
  high_volume: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/80',
  active: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/80',
  rare_or_restricted: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/80',
};

const JOB_TYPE_LABELS = {
  internship: 'Internship',
  'co-op': 'Co-op',
  fellowship: 'Fellowship',
  new_grad_full_time: 'New Grad FT',
  other_student_program: 'Student Program',
};

const SEASON_TERM_LABELS = {
  summer_2027: 'Summer 2027',
  winter_spring_2027: 'W/S 2027',
  fall_2027: 'Fall 2027',
  fall_2026: 'Fall 2026',
  summer_2026: 'Summer 2026',
};

function formatLocationDisplay(rawLoc) {
  const cleaned = String(rawLoc || 'United States')
    .replace(/^\d+\s*locations?\s*[,;:-]?\s*/i, '')
    .trim();
  const parts = cleaned
    .split(/\s*;\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return { primary: cleaned || 'United States', extraCount: 0, fullTitle: cleaned || 'United States' };
  }
  return {
    primary: parts[0],
    extraCount: parts.length - 1,
    fullTitle: parts.join(' • '),
  };
}

const VISA_STATUS_BADGES = {
  sponsorship_explicitly_supported: {
    label: 'Sponsor OK',
    fullLabel: 'Sponsorship Explicitly Supported',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    defaultNote: 'Current posting explicitly supports visa sponsorship or F-1/CPT/OPT work authorization.',
  },
  explicitly_restricted: {
    label: 'No Sponsor / U.S. Citizen',
    fullLabel: 'Explicitly Restricted',
    className: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    defaultNote: 'Posting explicitly requires U.S. citizenship/clearance or states no visa sponsorship.',
  },
  needs_review: {
    label: 'Visa Review',
    fullLabel: 'Needs Review',
    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    defaultNote: 'Posting contains conditional or conflicting work authorization statements.',
  },
  not_specified: {
    label: 'Visa Unstated',
    fullLabel: 'Not Specified in JD',
    className: 'bg-slate-100/90 text-slate-500 border-slate-200/80 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600/70',
    defaultNote: 'No explicit visa sponsorship or citizenship restriction stated in this posting.',
  },
};

const InternshipCard = ({
  internship,
  isSaved = false,
  isApplied = false,
  isNew = false,
  appliedStage = 'Applied',
  note = '',
  deadline = '',
  onToggleSave,
  onToggleApplied,
  onStageChange,
  onUpdateNote,
  onUpdateDeadline,
  onSelectCompany,
  onMuteCompany,
  onReportClosed,
}) => {
  const [showEvidence, setShowEvidence] = useState(false);
  const [justClickedApply, setJustClickedApply] = useState(false);
  const [confirmingClosed, setConfirmingClosed] = useState(false);
  const [reportingClosed, setReportingClosed] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(note);
  const [deadlineDraft, setDeadlineDraft] = useState(deadline);
  const [copiedShare, setCopiedShare] = useState(false);

  const deadlineStatus = getDeadlineStatus(deadline);

  const handleCopyShare = async () => {
    const text = formatShareSnippet(internship);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
  };

  const formatDate = (dateString) => {
    if (!dateString) return null;
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return null;
    }
  };

  const tierKey = internship.source_type || 'community_verified';
  const tierBadge = SOURCE_TIER_BADGES[tierKey] || SOURCE_TIER_BADGES.community_verified;
  const TierIcon = tierBadge.Icon;

  const visaStatusKey = internship.visa_status || 'not_specified';
  const visaBadge = VISA_STATUS_BADGES[visaStatusKey] || VISA_STATUS_BADGES.not_specified;

  const roleCatKey = internship.role_category || (internship.ai_label ? 'ai_ml' : 'unclassified');
  const roleCatBadge = ROLE_CATEGORY_BADGES[roleCatKey] || null;
  const degreeBadge = internship.degree_level ? DEGREE_LEVEL_BADGES[internship.degree_level] || null : null;
  const h1bHistory = internship.company_h1b_history || null;
  const jobTypeLabel = JOB_TYPE_LABELS[internship.job_type] || 'Internship';
  const seasonLabel = internship.season_term ? SEASON_TERM_LABELS[internship.season_term] || null : null;
  const locationInfo = formatLocationDisplay(internship.location);

  let sourcesCount = 1;
  if (internship.sources_list) {
    try {
      const parsed = JSON.parse(internship.sources_list);
      if (Array.isArray(parsed) && parsed.length > 0) {
        sourcesCount = parsed.length;
      }
    } catch {
      sourcesCount = 1;
    }
  }

  let evidenceObj = null;
  if (internship.extraction_evidence) {
    try {
      evidenceObj = JSON.parse(internship.extraction_evidence);
    } catch {
      evidenceObj = null;
    }
  }

  const postedAtDate = formatDate(internship.posted_at);
  const firstSeenDate = formatDate(internship.first_seen_at || internship.posted_date) || 'Recently';
  const verifiedDate = formatDate(internship.last_verified_at || internship.posted_date) || 'Recently';

  const requiredSkills = internship.required_skills || internship.requirements;
  const preferredSkills = internship.preferred_skills;
  const hasEvidenceDetails = Boolean(
    internship.visa_evidence ||
      internship.degree_evidence ||
      h1bHistory ||
      evidenceObj?.salary_quote ||
      evidenceObj?.required_skills_quote ||
      evidenceObj?.preferred_skills_quote ||
      internship.category_evidence
  );

  const handleConfirmReportClosed = async () => {
    if (!onReportClosed || reportingClosed) return;
    setReportingClosed(true);
    try {
      await onReportClosed(internship);
    } finally {
      setReportingClosed(false);
      setConfirmingClosed(false);
    }
  };

  return (
    <div
      className={`bg-white dark:bg-slate-800 rounded-2xl shadow-xs hover:shadow-md transition-all duration-200 border group h-full flex flex-col relative ${
        isApplied
          ? 'border-emerald-300/80 dark:border-emerald-800/80 opacity-90'
          : 'border-slate-200/80 dark:border-slate-700/80 hover:border-blue-300 dark:hover:border-slate-600'
      }`}
    >
      <div className="p-5 flex-1 flex flex-col">
        {/* Header Row: Full-width for Logo + Job Title + Company so long role titles never get squeezed */}
        <div className="flex items-start gap-3 mb-3">
          {internship.logo_url ? (
            <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/90 dark:border-slate-600 p-1.5 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={internship.logo_url}
                alt={`${internship.company} logo`}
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
          ) : (
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-slate-700 border border-blue-100 dark:border-slate-600 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <Building className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-snug break-words">
              {isNew && (
                <span
                  className="inline-block align-middle mr-1.5 px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-black tracking-wider uppercase shadow-2xs"
                  title="New posting discovered since your last visit (or within last 48h)"
                >
                  NEW
                </span>
              )}
              <a
                href={internship.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {internship.role}
              </a>
            </h3>
            <div className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5 flex-wrap">
              {onSelectCompany ? (
                <button
                  type="button"
                  onClick={() => onSelectCompany(internship.company)}
                  className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition-colors cursor-pointer text-left"
                  title={`View all active openings at ${internship.company}`}
                >
                  {internship.company}
                </button>
              ) : (
                <span className="text-slate-700 dark:text-slate-300">{internship.company}</span>
              )}
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{jobTypeLabel}</span>
              {roleCatBadge && (
                <span
                  className={`ml-auto text-[11px] px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 border shadow-2xs whitespace-nowrap ${roleCatBadge.className}`}
                  title={internship.category_evidence || `Classified as ${roleCatBadge.label}`}
                >
                  {roleCatKey === 'ai_ml' && <Zap className="w-2.5 h-2.5 fill-current shrink-0" />}
                  <span>{roleCatBadge.label}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Metadata Pills: Location, Season, Degree, Provenance, Posting Visa Status, Company H-1B History, Pay & Skills */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 my-2">
          <div
            className="flex items-center gap-1 bg-slate-100/90 dark:bg-slate-700/60 px-2.5 py-1 rounded-lg max-w-full cursor-default"
            title={locationInfo.fullTitle}
          >
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-medium truncate max-w-[175px]">{locationInfo.primary}</span>
            {locationInfo.extraCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold shrink-0">
                +{locationInfo.extraCount}
              </span>
            )}
          </div>

          {/* Recruiting Cycle / Season Term Pill */}
          {seasonLabel && (
            <span className="text-[11px] px-2 py-1 rounded-lg font-semibold bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 whitespace-nowrap">
              {seasonLabel}
            </span>
          )}

          {/* Extracted Degree Level Pill */}
          {degreeBadge && (
            <div
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold whitespace-nowrap cursor-help text-[11px] ${degreeBadge.className}`}
              title={internship.degree_evidence || `Target Degree: ${degreeBadge.label}`}
            >
              <GraduationCap className="w-3 h-3 shrink-0" />
              <span>{degreeBadge.label}</span>
            </div>
          )}

          {/* Provenance Tier Badge */}
          <div
            className={`flex items-center gap-1 px-2 py-1 rounded-lg border font-semibold whitespace-nowrap ${tierBadge.className}`}
            title={`Primary Source: ${internship.source || 'verified'}${
              sourcesCount > 1 ? ` • Cross-verified across ${sourcesCount} sources` : ''
            }`}
          >
            <TierIcon className="w-3 h-3 shrink-0" />
            <span>{tierBadge.label}</span>
            {sourcesCount > 1 && (
              <span className="ml-0.5 px-1 bg-white/80 dark:bg-slate-900/60 rounded text-[10px] font-bold">
                +{sourcesCount - 1}
              </span>
            )}
          </div>

          {/* Layer 1: Posting-Level Auditable Visa Status Pill with Verbatim Evidence Tooltip */}
          <div className="relative group/tooltip">
            <span
              className={`cursor-help text-[11px] px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1 border whitespace-nowrap ${visaBadge.className}`}
            >
              {visaStatusKey === 'needs_review' ? (
                <AlertTriangle className="w-3 h-3 shrink-0" />
              ) : (
                <Globe className="w-3 h-3 shrink-0" />
              )}
              <span>{visaBadge.label}</span>
            </span>
            <div className="absolute bottom-full left-0 mb-2 w-64 p-2.5 bg-slate-900 dark:bg-slate-950 text-white text-xs rounded-xl opacity-0 group-hover/tooltip:opacity-100 transition-opacity pointer-events-none z-30 text-left shadow-xl border border-slate-700 leading-relaxed">
              <div className="font-bold text-slate-200 mb-0.5">Work Auth (Posting JD): {visaBadge.fullLabel}</div>
              <div className="text-slate-300 text-[11px]">
                {internship.visa_evidence ? `Evidence: "${internship.visa_evidence}"` : visaBadge.defaultNote}
              </div>
            </div>
          </div>

          {/* Layer 2: Company-Level Historical USCIS H-1B Reference (Strictly Separate from Posting Visa) */}
          {h1bHistory && visaStatusKey !== 'explicitly_restricted' && (
            <div className="relative group/h1b">
              <span
                className={`cursor-help text-[11px] px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1 border border-dashed whitespace-nowrap ${
                  H1B_HISTORY_STYLES[h1bHistory.tier] || H1B_HISTORY_STYLES.active
                }`}
              >
                <Landmark className="w-3 h-3 shrink-0" />
                <span>{h1bHistory.short_label}</span>
              </span>
              <div className="absolute bottom-full left-0 mb-2 w-64 p-2.5 bg-slate-900 dark:bg-slate-950 text-white text-xs rounded-xl opacity-0 group-hover/h1b:opacity-100 transition-opacity pointer-events-none z-30 text-left shadow-xl border border-slate-700 leading-relaxed">
                <div className="font-bold text-cyan-300 mb-0.5">{h1bHistory.label}</div>
                <div className="text-slate-300 text-[11px] mb-1">{h1bHistory.disclaimer}</div>
                <div className="text-[10px] text-slate-400">Source: {h1bHistory.source}</div>
              </div>
            </div>
          )}

          {/* Disclosed Structured Salary Pill with Verbatim Quote Tooltip */}
          {internship.salary && (
            <div
              className="flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/80 px-2.5 py-1 rounded-lg text-emerald-700 dark:text-emerald-300 font-bold cursor-help whitespace-nowrap"
              title={
                evidenceObj?.salary_quote
                  ? `Verbatim JD Salary Quote: "${evidenceObj.salary_quote}"`
                  : `Structured Compensation: ${internship.salary}`
              }
            >
              <span>💰</span>
              <span>{internship.salary}</span>
            </div>
          )}

          {/* Required Skills Pill */}
          {requiredSkills && (
            <div
              className="flex items-center gap-1 bg-slate-100/80 dark:bg-slate-700/50 border border-slate-200/70 dark:border-slate-600/60 px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-200 font-medium cursor-help max-w-full"
              title={
                evidenceObj?.required_skills_quote
                  ? `Required Skills Evidence: "${evidenceObj.required_skills_quote}"`
                  : `Required Skills: ${requiredSkills}`
              }
            >
              <Code2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="truncate max-w-[210px]">Req: {requiredSkills}</span>
            </div>
          )}

          {/* Preferred Skills Pill */}
          {preferredSkills && (
            <div
              className="flex items-center gap-1 bg-violet-50/70 dark:bg-violet-950/40 border border-violet-200/60 dark:border-violet-800/60 px-2.5 py-1 rounded-lg text-violet-700 dark:text-violet-300 font-medium cursor-help max-w-full"
              title={
                evidenceObj?.preferred_skills_quote
                  ? `Preferred Skills Evidence: "${evidenceObj.preferred_skills_quote}"`
                  : `Preferred Skills: ${preferredSkills}`
              }
            >
              <Sparkles className="w-3 h-3 text-violet-500 shrink-0" />
              <span className="truncate max-w-[190px]">Pref: {preferredSkills}</span>
            </div>
          )}
        </div>

        {/* Separated Timestamps Row & Mobile-Friendly Evidence Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500 mt-1.5 mb-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            {postedAtDate && (
              <span
                className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-semibold"
                title="Authentic publication date provided by employer / ATS"
              >
                <Calendar className="w-3 h-3 text-blue-500 shrink-0" />
                Posted {postedAtDate}
              </span>
            )}
            <span className="flex items-center gap-1" title="Timestamp when our system first discovered this posting">
              {!postedAtDate && <Calendar className="w-3 h-3 shrink-0" />}
              First seen {firstSeenDate}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {hasEvidenceDetails && (
              <button
                type="button"
                onClick={() => setShowEvidence((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <FileText className="w-3 h-3" />
                <span>{showEvidence ? 'Hide Evidence' : 'Evidence'}</span>
                {showEvidence ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
            <span
              className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium"
              title="Timestamp when our system most recently confirmed this posting is active"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
              Verified {verifiedDate}
            </span>
          </div>
        </div>

        {/* Expandable Verbatim Evidence Drawer (Works on Mobile Touch & Desktop) */}
        {showEvidence && hasEvidenceDetails && (
          <div className="mb-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
            {internship.degree_evidence && (
              <div>
                <span className="font-bold text-violet-700 dark:text-violet-400">Degree Target: </span>
                <span>{internship.degree_evidence}</span>
              </div>
            )}
            {internship.visa_evidence && (
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Work Auth (JD): </span>
                <span>"{internship.visa_evidence}"</span>
              </div>
            )}
            {h1bHistory && (
              <div>
                <span className="font-bold text-cyan-700 dark:text-cyan-400">Company H-1B Ref: </span>
                <span>
                  {h1bHistory.label} — {h1bHistory.disclaimer} ({h1bHistory.source})
                </span>
              </div>
            )}
            {evidenceObj?.salary_quote && (
              <div>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">Pay Quote: </span>
                <span>"{evidenceObj.salary_quote}"</span>
              </div>
            )}
            {evidenceObj?.required_skills_quote && (
              <div>
                <span className="font-bold text-indigo-700 dark:text-indigo-400">Req Skills: </span>
                <span>"{evidenceObj.required_skills_quote}"</span>
              </div>
            )}
            {evidenceObj?.preferred_skills_quote && (
              <div>
                <span className="font-bold text-violet-700 dark:text-violet-400">Pref Skills: </span>
                <span>"{evidenceObj.preferred_skills_quote}"</span>
              </div>
            )}
            {internship.category_evidence && (
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Category: </span>
                <span>{internship.category_evidence}</span>
              </div>
            )}
          </div>
        )}

        {/* Local Personal Note & OA/Interview Deadline Editor / Preview */}
        {editingNote && onUpdateNote ? (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Add personal note (e.g. Referred by Alex, OA due Friday, system design round)..."
              className="w-full text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400/40 resize-none"
            />
            {onUpdateDeadline && (
              <div className="flex items-center gap-2 text-[11px]">
                <label className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>OA / Interview Due:</span>
                </label>
                <input
                  type="date"
                  value={deadlineDraft}
                  onChange={(e) => setDeadlineDraft(e.target.value)}
                  className="flex-1 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-slate-700 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-200 focus:outline-none"
                />
                {deadlineDraft && (
                  <button
                    type="button"
                    onClick={() => setDeadlineDraft('')}
                    className="text-[10px] text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(note);
                  setDeadlineDraft(deadline);
                  setEditingNote(false);
                }}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateNote(internship, noteDraft);
                  if (onUpdateDeadline) onUpdateDeadline(internship, deadlineDraft);
                  setEditingNote(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          (note || deadlineStatus) && (
            <button
              type="button"
              onClick={() => {
                setNoteDraft(note);
                setDeadlineDraft(deadline);
                setEditingNote(true);
              }}
              className="mb-3 w-full text-left px-2.5 py-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 flex flex-col gap-1 hover:border-amber-400 transition-colors cursor-pointer"
              title="Click to edit personal note or OA/interview deadline"
            >
              {deadlineStatus && (
                <span
                  className={`inline-flex items-center gap-1 self-start px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    deadlineStatus.urgency === 'overdue'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                      : deadlineStatus.urgency === 'soon'
                      ? 'bg-amber-200/80 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200'
                      : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                  }`}
                >
                  <Clock className="w-2.5 h-2.5" />
                  <span>{deadlineStatus.label}</span>
                </span>
              )}
              {note && (
                <div className="flex items-start gap-1.5">
                  <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{note}</span>
                </div>
              )}
            </button>
          )
        )}

        {/* Card Footer: Industry, Tracker Actions, Personal Note, Report Closed & Direct Dedicated Apply Link */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-700/80 pt-3 mt-auto">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate max-w-[70px]">
              {internship.industry || 'Tech'}
            </span>
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(internship)}
                title={isSaved ? 'Remove from Saved' : 'Save role'}
                className={`p-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                    : 'bg-slate-50 text-slate-400 border-slate-200/80 hover:text-amber-600 hover:border-amber-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
              </button>
            )}
            {onToggleApplied && (
              <button
                type="button"
                onClick={() => {
                  setJustClickedApply(false);
                  onToggleApplied(internship);
                }}
                title={isApplied ? 'Marked as Applied' : 'Mark as Applied'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                  isApplied
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : justClickedApply
                    ? 'bg-blue-50 text-blue-700 border-blue-400 ring-2 ring-blue-400/40 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'bg-slate-50 text-slate-500 border-slate-200/80 hover:text-emerald-600 hover:border-emerald-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600'
                }`}
              >
                <Check className="w-3 h-3" />
                <span>{isApplied ? 'Applied' : justClickedApply ? 'Log Applied?' : 'Mark Applied'}</span>
              </button>
            )}
            {isApplied && onStageChange && (
              <select
                value={appliedStage}
                onChange={(e) => onStageChange(internship, e.target.value)}
                aria-label="Application Stage"
                className="text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg px-1.5 py-0.5 cursor-pointer focus:outline-none"
              >
                {APPLICATION_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
            {onUpdateNote && (
              <button
                type="button"
                onClick={() => {
                  setNoteDraft(note);
                  setDeadlineDraft(deadline);
                  setEditingNote((prev) => !prev);
                }}
                title={note || deadline ? 'Edit note / OA deadline' : 'Add personal note or OA/interview deadline'}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  note || deadline
                    ? 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/60 dark:text-amber-400 dark:border-amber-800'
                    : 'bg-slate-50 text-slate-400 border-slate-200/80 hover:text-amber-600 hover:border-amber-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600'
                }`}
              >
                <StickyNote className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyShare}
              title={copiedShare ? 'Copied formatted role link!' : 'Copy formatted role snippet to share in Discord / WeChat / Slack'}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                copiedShare
                  ? 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800'
                  : 'bg-slate-50 text-slate-400 border-slate-200/80 hover:text-blue-600 hover:border-blue-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600'
              }`}
            >
              {copiedShare ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
            </button>
            {onMuteCompany && !confirmingClosed && (
              <button
                type="button"
                onClick={() => onMuteCompany(internship.company)}
                title={`Mute ${internship.company} (hide all roles from this company)`}
                className="p-1.5 rounded-lg border bg-slate-50 text-slate-400 border-slate-200/80 hover:text-slate-700 hover:border-slate-400 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <EyeOff className="w-3 h-3" />
              </button>
            )}
            {onReportClosed && !confirmingClosed && (
              <button
                type="button"
                onClick={() => setConfirmingClosed(true)}
                title="Report closed or dead link"
                className="p-1.5 rounded-lg border bg-slate-50 text-slate-400 border-slate-200/80 hover:text-rose-600 hover:border-rose-200 dark:bg-slate-700/50 dark:text-slate-400 dark:border-slate-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                <Flag className="w-3 h-3" />
              </button>
            )}
            {onReportClosed && confirmingClosed && (
              <div className="inline-flex items-center gap-1 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-1.5 py-0.5 text-[10px]">
                <span className="font-bold text-rose-700 dark:text-rose-300">Closed?</span>
                <button
                  type="button"
                  disabled={reportingClosed}
                  onClick={handleConfirmReportClosed}
                  className="font-extrabold text-rose-700 dark:text-rose-200 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {reportingClosed ? '...' : 'Yes'}
                </button>
                <span className="text-rose-300">|</span>
                <button
                  type="button"
                  onClick={() => setConfirmingClosed(false)}
                  className="text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  No
                </button>
              </div>
            )}
          </div>
          <a
            href={internship.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!isApplied) setJustClickedApply(true);
            }}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline shrink-0"
          >
            Apply Direct
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};

export default InternshipCard;
