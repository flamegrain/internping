import React, { useState } from 'react';
import {
  MapPin,
  Building,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Bookmark,
  Check,
  FileText,
  ChevronDown,
  ChevronUp,
  Flag,
  StickyNote,
  EyeOff,
  Share2,
  Clock,
} from 'lucide-react';
import { APPLICATION_STAGES, getDeadlineStatus, formatShareSnippet } from '../hooks/useJobTracker';
import {
  UI_TEXT,
  CARD_CATEGORY_LABELS,
  DEGREE_SHORT_LABELS,
  JOB_TYPE_LABELS,
  SEASON_TERM_LABELS,
  SOURCE_TIER_TEXT,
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

const SOURCE_TIER_ICONS = {
  official_api: ShieldCheck,
  public_ats: ShieldCheck,
  official_portal: ShieldCheck,
  community_verified: CheckCircle2,
};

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

function formatLocationDisplay(rawLoc, fallback = 'United States') {
  const cleaned = String(rawLoc || fallback)
    .replace(/^\d+\s*locations?\s*[,;:-]?\s*/i, '')
    .trim();
  const parts = cleaned
    .split(/\s*[;；]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return { primary: cleaned || fallback, extraCount: 0, fullTitle: cleaned || fallback };
  }
  return {
    primary: parts[0],
    extraCount: parts.length - 1,
    fullTitle: parts.join(' • '),
  };
}

const NEUTRAL_PILL =
  'px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#F5F3EE] dark:bg-[#282623] text-stone-600 dark:text-stone-300 border border-[#E7E5E0] dark:border-[#322F2B] whitespace-nowrap';

const InternshipCard = ({
  internship,
  lang = 'en',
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
  onTrackEvent,
}) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const stageLabels = STAGE_LABELS[lang] || STAGE_LABELS.en;
  const [showEvidence, setShowEvidence] = useState(false);
  const [showOriginalEn, setShowOriginalEn] = useState(false);
  const [justClickedApply, setJustClickedApply] = useState(false);
  const [confirmingClosed, setConfirmingClosed] = useState(false);
  const [reportingClosed, setReportingClosed] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(note);
  const [deadlineDraft, setDeadlineDraft] = useState(deadline);
  const [copiedShare, setCopiedShare] = useState(false);

  const deadlineStatus = getDeadlineStatus(deadline, lang);

  const handleCopyShare = async () => {
    const text = formatShareSnippet(internship, lang);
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
    if (onTrackEvent) {
      onTrackEvent('share_snippet', {
        internship_id: internship.id,
        company: internship.company,
        label: 'card',
      });
    }
  };

  const tierKey = internship.source_type || 'community_verified';
  const TierIcon = SOURCE_TIER_ICONS[tierKey] || CheckCircle2;
  const tierLabel = (SOURCE_TIER_TEXT[lang] || SOURCE_TIER_TEXT.en)[tierKey] || (SOURCE_TIER_TEXT[lang] || SOURCE_TIER_TEXT.en).community_verified;

  const visaStatusKey = internship.visa_status || 'not_specified';
  const visaStyle = VISA_STYLE[visaStatusKey] || VISA_STYLE.not_specified;
  const visaCopy = (VISA_TEXT[lang] || VISA_TEXT.en)[visaStatusKey] || (VISA_TEXT[lang] || VISA_TEXT.en).not_specified;
  const visaMeta = { ...visaStyle, ...visaCopy };

  const roleCatKey = internship.role_category || (internship.ai_label ? 'ai_ml' : 'unclassified');
  const roleCatLabel = (CARD_CATEGORY_LABELS[lang] || CARD_CATEGORY_LABELS.en)[roleCatKey] || null;
  const degreeLabel = internship.degree_level ? (DEGREE_SHORT_LABELS[lang] || DEGREE_SHORT_LABELS.en)[internship.degree_level] || null : null;
  const h1bHistory = getH1bMetaLocalized(internship.company_h1b_history || null, lang);
  const jobTypeLabel = (JOB_TYPE_LABELS[lang] || JOB_TYPE_LABELS.en)[internship.job_type] || (JOB_TYPE_LABELS[lang] || JOB_TYPE_LABELS.en).internship;
  const seasonLabel = internship.season_term ? (SEASON_TERM_LABELS[lang] || SEASON_TERM_LABELS.en)[internship.season_term] || null : null;

  const displayCompany = formatCompanyName(internship.company, lang, false);
  const fullCompanyTitle = getCompanyFullTitle(internship.company, lang);
  const displayRole = getJobRole(internship, lang);
  const displaySalary = formatSalaryLocalized(internship.salary, lang);
  const locationInfo = formatLocationDisplay(
    getJobLocation(internship, lang),
    lang === 'zh' ? '美国' : 'United States'
  );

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

  const evidenceObj = getLocalizedExtractionEvidence(internship, lang);
  const enEvidenceObj = getLocalizedExtractionEvidence(internship, 'en');
  const displayVisaEvidence = getLocalizedEvidenceText(internship, 'visa_evidence', lang);
  const displayDegreeEvidence = getLocalizedEvidenceText(internship, 'degree_evidence', lang);
  const displayCategoryEvidence = getLocalizedEvidenceText(internship, 'category_evidence', lang);

  const postedAtDate = formatDateLocalized(internship.posted_at, lang);
  const firstSeenDate = formatDateLocalized(internship.first_seen_at || internship.posted_date, lang) || t.recently;
  const verifiedDate = formatDateLocalized(internship.last_verified_at || internship.posted_date, lang) || t.recently;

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
    <article
      className={`bg-white dark:bg-[#1F1E1C] rounded-2xl transition-colors duration-200 border h-full flex flex-col relative ${
        isApplied
          ? 'border-stone-300 dark:border-stone-600 bg-[#FAF9F6]/60 dark:bg-[#1C1B19]'
          : 'border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
      }`}
    >
      <div className="p-5 flex-1 flex flex-col">
        {/* Top Row: Company Logo + Company/Meta + Bold Tabular Salary */}
        <div className="flex items-start justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {internship.logo_url ? (
              <div className="w-9 h-9 rounded-xl bg-white border border-[#E7E5E0] dark:border-[#322F2B] p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={internship.logo_url}
                  alt={`${internship.company} logo`}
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
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-center text-stone-500 shrink-0">
                <Building className="w-4 h-4" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {onSelectCompany ? (
                  <button
                    type="button"
                    onClick={() => onSelectCompany(internship.company)}
                    className="text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] hover:text-orange-700 dark:hover:text-orange-400 hover:underline transition-colors cursor-pointer truncate max-w-[175px] text-left"
                    title={t.viewAllOpeningsAt(fullCompanyTitle)}
                  >
                    {displayCompany}
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] truncate max-w-[175px]">
                    {displayCompany}
                  </span>
                )}
                {h1bHistory && visaStatusKey !== 'explicitly_restricted' && (
                  <span
                    className="text-[11px] text-stone-400 dark:text-stone-500 cursor-help truncate"
                    title={`${h1bHistory.label} — ${h1bHistory.disclaimer} (${h1bHistory.source})`}
                  >
                    · {h1bHistory.short_label}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1 mt-0.5 truncate" title={locationInfo.fullTitle}>
                <MapPin className="w-3 h-3 text-stone-400 shrink-0" />
                <span className="truncate">{locationInfo.primary}</span>
                {locationInfo.extraCount > 0 && (
                  <span className="font-semibold text-stone-700 dark:text-stone-300 shrink-0">
                    +{locationInfo.extraCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Salary stands out via crisp tabular typography instead of neon green fill */}
          {displaySalary && (
            <span
              className="px-2 py-1 rounded-lg bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] text-xs font-semibold tabular-nums text-stone-900 dark:text-[#F5F3EE] whitespace-nowrap shrink-0 cursor-help"
              title={
                evidenceObj?.salary_quote
                  ? `${t.payQuoteLabel}: "${evidenceObj.salary_quote}"`
                  : displaySalary
              }
            >
              {displaySalary}
            </span>
          )}
        </div>

        {/* Role Title (Clear visual anchor) */}
        <h3 className="text-[15px] font-semibold text-stone-900 dark:text-[#F5F3EE] leading-snug mb-2.5 flex items-start gap-2">
          {isNew && (
            <span
              className="w-2 h-2 rounded-full bg-orange-700 dark:bg-orange-500 mt-1.5 shrink-0"
              title={t.newSinceLastVisit}
            />
          )}
          <a
            href={internship.url}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-orange-700 dark:hover:text-orange-400 transition-colors break-words"
            title={lang === 'zh' && internship.role_zh ? `${internship.role_zh} (${internship.role})` : internship.role}
          >
            {displayRole}
          </a>
        </h3>

        {/* Restrained Neutral Metadata Pills */}
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {roleCatLabel && (
            <span className={NEUTRAL_PILL} title={displayCategoryEvidence || roleCatLabel}>
              {roleCatLabel}
            </span>
          )}
          {degreeLabel && (
            <span className={`${NEUTRAL_PILL} cursor-help`} title={displayDegreeEvidence || degreeLabel}>
              {degreeLabel}
            </span>
          )}
          {seasonLabel && <span className={NEUTRAL_PILL}>{seasonLabel}</span>}
          {internship.job_type && internship.job_type !== 'internship' && (
            <span className={NEUTRAL_PILL}>{jobTypeLabel}</span>
          )}
          <span
            className={`${NEUTRAL_PILL} inline-flex items-center gap-1`}
            title={
              lang === 'zh'
                ? `主数据源: ${internship.source || 'verified'}${sourcesCount > 1 ? ` · 共 ${sourcesCount} 个渠道交叉核验` : ''}`
                : `Primary Source: ${internship.source || 'verified'}${sourcesCount > 1 ? ` · Cross-verified across ${sourcesCount} sources` : ''}`
            }
          >
            <TierIcon className="w-3 h-3 text-stone-400 shrink-0" />
            <span>{tierLabel}</span>
            {sourcesCount > 1 && <span className="text-stone-400">+{sourcesCount - 1}</span>}
          </span>
        </div>

        {/* Skills (Clean understated text line instead of stacked colored boxes) */}
        {(requiredSkills || preferredSkills) && (
          <div className="text-xs text-stone-500 dark:text-stone-400 mb-3 space-y-0.5 leading-relaxed">
            {requiredSkills && (
              <div
                className="truncate cursor-help"
                title={
                  evidenceObj?.required_skills_quote
                    ? `${t.reqSkillsLabel}: "${evidenceObj.required_skills_quote}"`
                    : `${t.stackLabel}: ${requiredSkills}`
                }
              >
                <span className="font-medium text-stone-700 dark:text-stone-300">{t.stackLabel}: </span>
                {requiredSkills}
              </div>
            )}
            {preferredSkills && (
              <div
                className="truncate cursor-help text-[11px]"
                title={
                  evidenceObj?.preferred_skills_quote
                    ? `${t.prefSkillsLabel}: "${evidenceObj.preferred_skills_quote}"`
                    : `${t.plusLabel}: ${preferredSkills}`
                }
              >
                <span className="font-medium text-stone-600 dark:text-stone-400">{t.plusLabel}: </span>
                {preferredSkills}
              </div>
            )}
          </div>
        )}

        {/* Visa Status + Dates + Evidence Trigger Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] mb-2.5">
          <div className="relative group/tooltip">
            <span className={`cursor-help inline-flex items-center gap-1.5 ${visaMeta.textClass}`}>
              {visaMeta.dotClass && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${visaMeta.dotClass}`} />}
              <span>{visaMeta.label}</span>
            </span>
            <div className="absolute bottom-full left-0 mb-2 w-64 p-2.5 bg-stone-900 dark:bg-[#161514] text-[#FAF9F6] text-xs rounded-xl opacity-0 group-hover/tooltip:opacity-100 transition-opacity pointer-events-none z-30 text-left shadow-lg border border-stone-700 leading-relaxed">
              <div className="font-semibold mb-0.5">{t.workAuthJdLabel}: {visaMeta.fullLabel}</div>
              <div className="text-stone-300 text-[11px]">
                {displayVisaEvidence ? `"${displayVisaEvidence}"` : visaMeta.defaultNote}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-stone-400 dark:text-stone-500 tabular-nums">
            <span title={postedAtDate ? t.employerPostedDate : t.firstSeenByRadar}>
              {postedAtDate ? `${t.postedPrefix} ${postedAtDate}` : `${t.seenPrefix} ${firstSeenDate}`}
            </span>
            {hasEvidenceDetails && (
              <button
                type="button"
                onClick={() => setShowEvidence((prev) => !prev)}
                className="inline-flex items-center gap-0.5 font-medium text-stone-600 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 cursor-pointer"
              >
                <FileText className="w-3 h-3" />
                <span>{showEvidence ? t.hide : t.evidenceBtn}</span>
                {showEvidence ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>

        {/* Expandable Verbatim Evidence Drawer */}
        {showEvidence && hasEvidenceDetails && (
          <div className="mb-3 p-3 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-[11px] text-stone-600 dark:text-stone-300 space-y-1.5 leading-relaxed">
            {displayDegreeEvidence && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.degreeEvidenceLabel}: </span>
                <span>{showOriginalEn ? internship.degree_evidence : displayDegreeEvidence}</span>
              </div>
            )}
            {displayVisaEvidence && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.workAuthJdLabel}: </span>
                <span>“{showOriginalEn ? internship.visa_evidence : displayVisaEvidence}”</span>
              </div>
            )}
            {h1bHistory && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.companyH1bRefLabel}: </span>
                <span>
                  {h1bHistory.label} — {h1bHistory.disclaimer} ({h1bHistory.source})
                </span>
              </div>
            )}
            {evidenceObj?.salary_quote && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.payQuoteLabel}: </span>
                <span>“{showOriginalEn ? enEvidenceObj?.salary_quote : evidenceObj.salary_quote}”</span>
              </div>
            )}
            {evidenceObj?.required_skills_quote && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.reqSkillsLabel}: </span>
                <span>“{showOriginalEn ? enEvidenceObj?.required_skills_quote : evidenceObj.required_skills_quote}”</span>
              </div>
            )}
            {evidenceObj?.preferred_skills_quote && (
              <div>
                <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{t.prefSkillsLabel}: </span>
                <span>“{showOriginalEn ? enEvidenceObj?.preferred_skills_quote : evidenceObj.preferred_skills_quote}”</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-[10px] text-stone-400 pt-0.5">
              <span>{t.lastVerifiedActive}: {verifiedDate}</span>
              {lang === 'zh' && (
                <button
                  type="button"
                  onClick={() => setShowOriginalEn((prev) => !prev)}
                  className="text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 underline cursor-pointer"
                >
                  {showOriginalEn ? t.hideOriginalToggle : t.originalQuoteToggle}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Personal Note & OA/Interview Deadline Editor / Preview */}
        {editingNote && onUpdateNote ? (
          <div className="mb-3 p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] space-y-2">
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder={t.notePlaceholder}
              className="w-full text-xs bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] rounded-lg px-2.5 py-1.5 text-stone-800 dark:text-stone-200 focus:outline-none focus:border-stone-400 resize-none"
            />
            {onUpdateDeadline && (
              <div className="flex items-center gap-2 text-[11px]">
                <label className="font-medium text-stone-600 dark:text-stone-300 flex items-center gap-1 shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{t.oaInterviewDue}</span>
                </label>
                <input
                  type="date"
                  value={deadlineDraft}
                  onChange={(e) => setDeadlineDraft(e.target.value)}
                  className="flex-1 text-xs bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] rounded-lg px-2 py-1 text-stone-800 dark:text-stone-200 focus:outline-none"
                />
                {deadlineDraft && (
                  <button
                    type="button"
                    onClick={() => setDeadlineDraft('')}
                    className="text-[11px] text-stone-400 hover:text-red-600 cursor-pointer"
                  >
                    {t.clear}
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
                className="text-[11px] font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateNote(internship, noteDraft);
                  if (onUpdateDeadline) onUpdateDeadline(internship, deadlineDraft);
                  setEditingNote(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-stone-900 dark:bg-[#F5F3EE] text-[#FAF9F6] dark:text-[#161514] text-[11px] font-semibold cursor-pointer"
              >
                {t.save}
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
              className="mb-3 w-full text-left px-2.5 py-2 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-[11px] text-stone-700 dark:text-stone-300 flex flex-col gap-1 hover:border-stone-400 transition-colors cursor-pointer"
              title={t.editNoteTitle}
            >
              {deadlineStatus && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                    deadlineStatus.urgency === 'overdue'
                      ? 'text-red-700 dark:text-red-400'
                      : deadlineStatus.urgency === 'soon'
                      ? 'text-orange-700 dark:text-orange-400'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <Clock className="w-3 h-3" />
                  <span>{deadlineStatus.label}</span>
                </span>
              )}
              {note && (
                <div className="flex items-start gap-1.5">
                  <StickyNote className="w-3 h-3 text-stone-400 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{note}</span>
                </div>
              )}
            </button>
          )
        )}

        {/* Card Footer: Quiet Secondary Actions + Single Terracotta Apply CTA */}
        <div className="flex items-center justify-between gap-2 border-t border-[#E7E5E0]/80 dark:border-[#322F2B] pt-3 mt-auto">
          <div className="flex items-center gap-1 min-w-0 flex-wrap">
            {onToggleSave && (
              <button
                type="button"
                onClick={() => onToggleSave(internship)}
                title={isSaved ? t.removeFromSaved : t.saveRole}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isSaved
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white hover:border-stone-400'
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
                title={isApplied ? t.markedAsApplied : t.markAsApplied}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  isApplied
                    ? 'bg-[#F5F3EE] dark:bg-[#282623] text-emerald-800 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800/80 font-semibold'
                    : justClickedApply
                    ? 'bg-[#FFF7ED] dark:bg-orange-950/40 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-700 font-semibold'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-500 dark:text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white hover:border-stone-400'
                }`}
              >
                <Check className="w-3 h-3" />
                <span>{isApplied ? t.appliedLabel : justClickedApply ? t.logAppliedPrompt : t.appliedLabel}</span>
              </button>
            )}
            {isApplied && onStageChange && (
              <select
                value={appliedStage}
                onChange={(e) => onStageChange(internship, e.target.value)}
                aria-label={t.applicationStageAria}
                className="text-[11px] font-medium bg-[#FAF9F6] dark:bg-[#161514] text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] rounded-lg px-1.5 py-0.5 cursor-pointer focus:outline-none"
              >
                {APPLICATION_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {stageLabels[st] || st}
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
                title={note || deadline ? t.editNoteBtnTitle : t.addNoteTitle}
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  note || deadline
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <StickyNote className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyShare}
              title={copiedShare ? t.copied : t.copySnippetTitle}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                copiedShare
                  ? 'bg-[#F5F3EE] text-emerald-700 border-emerald-300 dark:bg-[#282623] dark:text-emerald-400'
                  : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {copiedShare ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
            </button>
            {onMuteCompany && !confirmingClosed && (
              <button
                type="button"
                onClick={() => onMuteCompany(internship.company)}
                title={t.muteCompanyTitle(fullCompanyTitle)}
                className="p-1.5 rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <EyeOff className="w-3 h-3" />
              </button>
            )}
            {onReportClosed && !confirmingClosed && (
              <button
                type="button"
                onClick={() => setConfirmingClosed(true)}
                title={t.reportClosedTitle}
                className="p-1.5 rounded-lg border bg-[#FAF9F6] dark:bg-[#161514] text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
              >
                <Flag className="w-3 h-3" />
              </button>
            )}
            {onReportClosed && confirmingClosed && (
              <div className="inline-flex items-center gap-1 bg-[#FAF9F6] dark:bg-[#161514] border border-red-200 dark:border-red-900/60 rounded-lg px-1.5 py-0.5 text-[10px]">
                <span className="font-semibold text-red-700 dark:text-red-400">{t.closedQuestion}</span>
                <button
                  type="button"
                  disabled={reportingClosed}
                  onClick={handleConfirmReportClosed}
                  className="font-bold text-red-700 dark:text-red-300 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {reportingClosed ? '...' : t.yes}
                </button>
                <span className="text-stone-300">|</span>
                <button
                  type="button"
                  onClick={() => setConfirmingClosed(false)}
                  className="text-stone-500 hover:underline cursor-pointer"
                >
                  {t.no}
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
              if (onTrackEvent) {
                onTrackEvent('apply_click', {
                  internship_id: internship.id,
                  company: internship.company,
                  label: internship.role_category || 'card',
                });
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <span>{t.applyBtn}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </article>
  );
};

export default InternshipCard;
