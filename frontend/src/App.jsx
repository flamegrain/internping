import React, { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import InternshipCard from './components/InternshipCard';
import InternshipTable from './components/InternshipTable';
import SearchBar from './components/SearchBar';
import LiveStatsBanner from './components/LiveStatsBanner';
import QuickFilterNav from './components/QuickFilterNav';
import EmailSubscription from './components/EmailSubscription';
import RssFeedModal from './components/RssFeedModal';
import MarketInsightsPanel from './components/MarketInsightsPanel';
import { CompanyLogo } from './components/CompanyLogo';
import useDarkMode from './hooks/useDarkMode';
import { trackEvent, trackLandingOnce } from './utils/analytics';
import {
  useJobTracker,
  getJobKey,
  getDeadlineStatus,
  exportJobsToCsv,
  APPLICATION_STAGES,
} from './hooks/useJobTracker';
import {
  readStoredUserPrefs,
  writeStoredUserPrefs,
  useReportedClosed,
  useMutedCompanies,
  useLastVisitTracker,
} from './hooks/useUserPreferences';
import {
  useLanguage,
  UI_TEXT,
  DEGREE_CHIP_LABELS,
  CATEGORY_LABELS,
  TERM_CHIP_LABELS,
  REGION_LABELS,
  STAGE_LABELS,
  VISA_TEXT,
  JOB_TYPE_LABELS,
  LOCATION_FILTER_DISPLAY,
  formatCompanyName,
  getCompanyFullTitle,
} from './i18n';
import {
  LayoutGrid,
  Table2,
  AlertCircle,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Github,
  Bookmark,
  CheckCircle2,
  EyeOff,
  Download,
  Upload,
  ArrowUpDown,
  Rss,
  X,
  FileJson,
  ExternalLink,
  Search,
  Clock,
  ArrowUp,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const MAX_BACKFILL_PAGES = 3;

function buildPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);
  if (left > 2) pages.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis-right');
  pages.push(totalPages);
  return pages;
}

function getInitialUrlState() {
  const storedPrefs = readStoredUserPrefs();
  if (typeof window === 'undefined') {
    return {
      q: '',
      page: 1,
      source: null,
      sort: 'latest',
      viewMode: storedPrefs.view_mode,
      pageSize: storedPrefs.page_size,
      filters: {
        degree_level: storedPrefs.degree_level,
        exclude_restricted: storedPrefs.exclude_restricted,
        exclude_defense: storedPrefs.exclude_defense,
        region: storedPrefs.region,
      },
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const hasUrlDegree = sp.has('degree');
  const hasUrlExclude = sp.has('no_citizen');
  const hasUrlDefense = sp.has('no_defense');
  const hasUrlRegion = sp.has('region');

  return {
    q: sp.get('q') || '',
    page: Math.max(1, parseInt(sp.get('page') || '1', 10) || 1),
    source: sp.get('source') || null,
    sort: sp.get('sort') || 'latest',
    viewMode: sp.get('view') === 'table' ? 'table' : sp.get('view') === 'grid' ? 'grid' : storedPrefs.view_mode,
    pageSize: sp.get('per_page') === '48' ? 48 : storedPrefs.page_size,
    filters: {
      company: sp.get('company') || '',
      location: sp.get('location') || '',
      region: hasUrlRegion ? sp.get('region') || '' : storedPrefs.region,
      visa_status: sp.get('visa') || '',
      h1b_history: sp.get('h1b') || '',
      role_category: sp.get('cat') || '',
      degree_level: hasUrlDegree ? sp.get('degree') || '' : storedPrefs.degree_level,
      skill: sp.get('skill') || '',
      exclude_restricted: hasUrlExclude ? sp.get('no_citizen') === '1' : storedPrefs.exclude_restricted,
      exclude_defense: hasUrlDefense ? sp.get('no_defense') === '1' : storedPrefs.exclude_defense,
      job_type: sp.get('job_type') || '',
      min_score: null,
      ai_only: false,
      company_type: '',
      high_salary: sp.get('sal') === '1',
      min_hourly: sp.get('min_hr') ? Number(sp.get('min_hr')) : null,
      source_type: sp.get('src_type') || '',
      days: sp.get('days') ? parseInt(sp.get('days'), 10) : null,
      since: sp.get('since') || '',
      term: sp.get('term') || '',
    },
  };
}

function App() {
  const initial = getInitialUrlState();
  const [internships, setInternships] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(initial.page);
  const [pageSize, setPageSize] = useState(initial.pageSize);
  const [viewMode, setViewMode] = useState(initial.viewMode); // 'grid' | 'table'
  const [searchQuery, setSearchQuery] = useState(initial.q);
  const [selectedSource, setSelectedSource] = useState(initial.source);
  const [sortBy, setSortBy] = useState(initial.sort);
  const [featuredCompanies, setFeaturedCompanies] = useState([]);
  const [stats, setStats] = useState(null);
  const [theme, toggleTheme] = useDarkMode();
  const [lang, setLang] = useLanguage();
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const stageLabels = STAGE_LABELS[lang] || STAGE_LABELS.en;
  const degreeChipLabels = DEGREE_CHIP_LABELS[lang] || DEGREE_CHIP_LABELS.en;
  const categoryChipLabels = CATEGORY_LABELS[lang] || CATEGORY_LABELS.en;
  const termChipLabels = TERM_CHIP_LABELS[lang] || TERM_CHIP_LABELS.en;
  const regionChipLabels = REGION_LABELS[lang] || REGION_LABELS.en;
  const jobTypeLabels = JOB_TYPE_LABELS[lang] || JOB_TYPE_LABELS.en;
  const visaCopyMap = VISA_TEXT[lang] || VISA_TEXT.en;
  const locDisplayMap = LOCATION_FILTER_DISPLAY[lang] || LOCATION_FILTER_DISPLAY.en;
  const [trackerTab, setTrackerTab] = useState('all'); // 'all' | 'saved' | 'applied'
  const [appliedStageFilter, setAppliedStageFilter] = useState('all');
  const [trackerSearch, setTrackerSearch] = useState('');
  const [urgentDeadlinesOnly, setUrgentDeadlinesOnly] = useState(false);
  const [hideApplied, setHideApplied] = useState(false);
  const [backfilledCount, setBackfilledCount] = useState(0);
  const [rssModalOpen, setRssModalOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [toast, setToast] = useState(null);
  const importInputRef = useRef(null);

  const {
    appliedMap,
    notesMap,
    deadlinesMap,
    savedList,
    appliedList,
    savedCount,
    appliedCount,
    isSaved,
    isApplied,
    getAppliedStage,
    getNote,
    getDeadline,
    updateNote,
    updateDeadline,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
    exportBackupJson,
    importBackupJson,
  } = useJobTracker();

  const { reportedMap, markReportedClosed, isReportedClosed } = useReportedClosed();
  const { mutedCompanies, muteCompany, unmuteCompany, isCompanyMuted, clearMutedCompanies } = useMutedCompanies();
  const { previousVisitAt, isNewSinceLastVisit } = useLastVisitTracker();

  const appliedMapRef = useRef(appliedMap);
  const reportedMapRef = useRef(reportedMap);
  const mutedCompaniesRef = useRef(mutedCompanies);
  useEffect(() => {
    appliedMapRef.current = appliedMap;
  }, [appliedMap]);
  useEffect(() => {
    reportedMapRef.current = reportedMap;
  }, [reportedMap]);
  useEffect(() => {
    mutedCompaniesRef.current = mutedCompanies;
  }, [mutedCompanies]);

  const [filters, setFilters] = useState({
    company: '',
    location: '',
    region: '',
    visa_status: '',
    h1b_history: '',
    role_category: '',
    degree_level: '',
    skill: '',
    exclude_restricted: false,
    exclude_defense: false,
    job_type: '',
    min_score: null,
    ai_only: false,
    company_type: '',
    high_salary: false,
    min_hourly: null,
    source_type: '',
    days: null,
    since: '',
    term: '',
    ...initial.filters,
  });

  const showToast = useCallback((text, type = 'info') => {
    setToast({ text, type });
  }, []);

  const handleTrackEvent = useCallback(
    (eventName, payload = {}) => {
      trackEvent(API_URL, eventName, { lang, ...payload });
    },
    [lang]
  );

  useEffect(() => {
    trackLandingOnce(API_URL, lang);
    // Only run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Back-to-top floating button visibility
  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 550);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Persist user preferences to localStorage
  useEffect(() => {
    writeStoredUserPrefs({
      degree_level: filters.degree_level,
      exclude_restricted: filters.exclude_restricted,
      exclude_defense: filters.exclude_defense,
      region: filters.region,
      view_mode: viewMode,
      page_size: pageSize,
    });
  }, [filters.degree_level, filters.exclude_restricted, filters.exclude_defense, filters.region, viewMode, pageSize]);

  // Fetch internships with optional Hide-Applied backfill
  const fetchInternships = useCallback(
    async (query, pageNum, perPage, sourceId, currentFilters, currentSort, shouldHideApplied) => {
      setLoading(true);
      setError(null);
      try {
        const buildParams = (offsetVal) => {
          const params = {
            offset: offsetVal,
            limit: perPage,
            sort_by: currentSort || 'latest',
          };
          if (query) params.search = query;
          if (sourceId) params.source = sourceId;
          if (currentFilters.company) params.company = currentFilters.company;
          if (currentFilters.source_type) params.source_type = currentFilters.source_type;
          if (currentFilters.location) params.location = currentFilters.location;
          if (currentFilters.region) params.region = currentFilters.region;
          if (currentFilters.visa_status) params.visa_status = currentFilters.visa_status;
          if (currentFilters.h1b_history) params.h1b_history = currentFilters.h1b_history;
          if (currentFilters.exclude_restricted) params.exclude_restricted = true;
          if (currentFilters.exclude_defense) params.exclude_defense = true;
          if (currentFilters.role_category) params.role_category = currentFilters.role_category;
          if (currentFilters.degree_level) params.degree_level = currentFilters.degree_level;
          if (currentFilters.skill) params.skill = currentFilters.skill;
          if (currentFilters.job_type) params.job_type = currentFilters.job_type;
          if (currentFilters.min_score) params.min_score = currentFilters.min_score;
          if (currentFilters.ai_only) params.ai_only = true;
          if (currentFilters.company_type) params.company_type = currentFilters.company_type;
          if (currentFilters.min_hourly) params.min_hourly = currentFilters.min_hourly;
          else if (currentFilters.high_salary) params.high_salary = true;
          if (currentFilters.days) params.days = currentFilters.days;
          if (currentFilters.since) params.since = currentFilters.since;
          if (currentFilters.term) params.term = currentFilters.term;
          return params;
        };

        const baseOffset = (pageNum - 1) * perPage;
        const firstResp = await axios.get(`${API_URL}/internships`, { params: buildParams(baseOffset) });
        const totalCount = firstResp.data?.total || 0;
        let collected = firstResp.data?.items || [];
        let extraFetched = 0;

        if ((shouldHideApplied || mutedCompaniesRef.current.length > 0) && collected.length > 0) {
          const mutedSet = new Set(mutedCompaniesRef.current.map((c) => c.toLowerCase()));
          const countVisible = (arr) =>
            arr.filter((it) => {
              const k = getJobKey(it);
              if (reportedMapRef.current[k]) return false;
              if (shouldHideApplied && appliedMapRef.current[k]) return false;
              if (mutedSet.has(String(it.company || '').toLowerCase())) return false;
              return true;
            }).length;

          const seenKeys = new Set(collected.map((it) => getJobKey(it)));
          let nextOffset = baseOffset + perPage;
          let extraPages = 0;

          while (
            countVisible(collected) < perPage &&
            nextOffset < totalCount &&
            extraPages < MAX_BACKFILL_PAGES
          ) {
            const extraResp = await axios.get(`${API_URL}/internships`, { params: buildParams(nextOffset) });
            const extraItems = extraResp.data?.items || [];
            if (extraItems.length === 0) break;
            for (const item of extraItems) {
              const k = getJobKey(item);
              if (!seenKeys.has(k)) {
                seenKeys.add(k);
                collected.push(item);
                extraFetched += 1;
              }
            }
            nextOffset += perPage;
            extraPages += 1;
          }
        }

        setInternships(collected);
        setTotal(totalCount);
        setBackfilledCount(extraFetched);
      } catch (err) {
        console.error(err);
        setError('FETCH_ERROR');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Fetch live stats banner
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const response = await axios.get(`${API_URL}/stats`);
        setStats(response.data);
      } catch (err) {
        console.error('Failed to fetch stats', err);
      }
    };
    fetchStats();
  }, []);

  // Fetch live active featured employers (guaranteed count > 0)
  useEffect(() => {
    const fetchFeatured = async () => {
      try {
        const response = await axios.get(`${API_URL}/companies/featured`, { params: { limit: 18 } });
        setFeaturedCompanies(Array.isArray(response.data) ? response.data : []);
      } catch (err) {
        console.error('Failed to fetch featured companies', err);
      }
    };
    fetchFeatured();
  }, []);

  const hasInitialUrlSyncRef = useRef(false);

  // Sync filters, language and search to URL query parameters + fetch data
  useEffect(() => {
    if (!hasInitialUrlSyncRef.current) {
      hasInitialUrlSyncRef.current = true;
    } else {
      const sp = new URLSearchParams();
      if (searchQuery) sp.set('q', searchQuery);
      if (page > 1) sp.set('page', String(page));
      if (pageSize !== 24) sp.set('per_page', String(pageSize));
      if (viewMode === 'table') sp.set('view', 'table');
      if (selectedSource) sp.set('source', selectedSource);
      if (sortBy && sortBy !== 'latest') sp.set('sort', sortBy);
      if (filters.role_category) sp.set('cat', filters.role_category);
      if (filters.term) sp.set('term', filters.term);
      if (filters.visa_status) sp.set('visa', filters.visa_status);
      if (filters.h1b_history) sp.set('h1b', filters.h1b_history);
      if (filters.min_hourly) sp.set('min_hr', String(filters.min_hourly));
      else if (filters.high_salary) sp.set('sal', '1');
      if (filters.location) sp.set('location', filters.location);
      if (filters.region) sp.set('region', filters.region);
      if (filters.degree_level) sp.set('degree', filters.degree_level);
      if (filters.company) sp.set('company', filters.company);
      if (filters.skill) sp.set('skill', filters.skill);
      if (filters.exclude_restricted) sp.set('no_citizen', '1');
      if (filters.exclude_defense) sp.set('no_defense', '1');
      if (filters.source_type) sp.set('src_type', filters.source_type);
      if (filters.days) sp.set('days', String(filters.days));
      if (filters.since) sp.set('since', filters.since);
      if (filters.job_type) sp.set('job_type', filters.job_type);
      if (lang === 'zh') sp.set('lang', 'zh');
      const qs = sp.toString();
      const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
        window.history.replaceState(null, '', nextUrl);
      }
    }

    fetchInternships(searchQuery, page, pageSize, selectedSource, filters, sortBy, hideApplied);
  }, [lang, page, pageSize, viewMode, searchQuery, selectedSource, filters, sortBy, hideApplied, fetchInternships]);

  const handleSearch = (query) => {
    setSearchQuery(query);
    setPage(1);
  };

  const handleSelectCompany = (companyName) => {
    setTrackerTab('all');
    setFilters((prev) => ({
      ...prev,
      company: prev.company.toLowerCase() === companyName.toLowerCase() ? '' : companyName,
    }));
    setSelectedSource(null);
    setPage(1);
  };

  const handleFilterChange = (newFilters) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters({
      company: '',
      location: '',
      region: '',
      visa_status: '',
      h1b_history: '',
      role_category: '',
      degree_level: '',
      skill: '',
      exclude_restricted: false,
      exclude_defense: false,
      job_type: '',
      min_score: null,
      ai_only: false,
      company_type: '',
      high_salary: false,
      min_hourly: null,
      source_type: '',
      days: null,
      since: '',
      term: '',
    });
    setSelectedSource(null);
    setSearchQuery('');
    setSortBy('latest');
    setPage(1);
  };

  const totalPages = Math.ceil(total / pageSize) || 1;

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setPage(newPage);
      window.scrollTo({ top: 380, behavior: 'smooth' });
    }
  };

  const handleMuteCompany = (companyName) => {
    muteCompany(companyName);
    showToast(t.toastMuted(getCompanyFullTitle(companyName, lang)), 'info');
  };

  const handleReportClosed = async (internship) => {
    const key = getJobKey(internship);
    markReportedClosed(key, { company: internship.company, role: internship.role });
    try {
      const resp = await axios.post(`${API_URL}/internships/${internship.id}/report-closed`, {
        reason: 'no_longer_available',
        verify_live: true,
      });
      showToast(
        lang === 'zh' ? t.toastReportedFallback : resp.data?.message || t.toastReportedFallback,
        'success'
      );
    } catch {
      showToast(t.toastReportedLocal, 'info');
    }
  };

  const handleExportJsonBackup = () => {
    exportBackupJson({
      degree_level: filters.degree_level,
      exclude_restricted: filters.exclude_restricted,
      exclude_defense: filters.exclude_defense,
      region: filters.region,
      view_mode: viewMode,
      page_size: pageSize,
    });
    showToast(t.toastBackupExported(savedCount, appliedCount), 'success');
  };

  const handleImportJsonFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(String(e.target?.result || ''));
        const summary = importBackupJson(parsed);
        if (summary.preferences && typeof summary.preferences === 'object') {
          setFilters((prev) => ({
            ...prev,
            degree_level:
              typeof summary.preferences.degree_level === 'string'
                ? summary.preferences.degree_level
                : prev.degree_level,
            exclude_restricted:
              typeof summary.preferences.exclude_restricted === 'boolean'
                ? summary.preferences.exclude_restricted
                : prev.exclude_restricted,
            exclude_defense:
              typeof summary.preferences.exclude_defense === 'boolean'
                ? summary.preferences.exclude_defense
                : prev.exclude_defense,
            region:
              typeof summary.preferences.region === 'string'
                ? summary.preferences.region
                : prev.region,
          }));
        }
        showToast(
          t.toastBackupRestored(summary.importedSavedCount, summary.importedAppliedCount),
          'success'
        );
      } catch (err) {
        showToast(lang === 'zh' ? t.toastBackupParseError : err.message || t.toastBackupParseError, 'error');
      } finally {
        if (importInputRef.current) importInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const unappliedSavedList = savedList.filter((item) => !isApplied(item));
  const handleBatchOpenSaved = () => {
    const batch = unappliedSavedList.slice(0, 5);
    if (batch.length === 0) return;
    batch.forEach((job) => {
      if (job.url) window.open(job.url, '_blank', 'noopener,noreferrer');
    });
    showToast(t.toastBatchOpened(batch.length), 'success');
  };

  // Build Active Filter Chips (including individual removable multi-skill chips)
  const activeFilterChips = [];
  if (searchQuery) {
    activeFilterChips.push({
      id: 'q',
      label: `${t.chipSearch}: "${searchQuery}"`,
      onRemove: () => handleSearch(''),
    });
  }
  if (filters.company) {
    activeFilterChips.push({
      id: 'company',
      label: `${t.chipCompany}: ${formatCompanyName(filters.company, lang, false)}`,
      onRemove: () => handleFilterChange({ company: '' }),
    });
  }
  if (filters.region) {
    activeFilterChips.push({
      id: 'region',
      label: `${t.chipRegion}: ${regionChipLabels[filters.region] || filters.region}`,
      onRemove: () => handleFilterChange({ region: '' }),
    });
  }
  if (filters.degree_level) {
    activeFilterChips.push({
      id: 'degree',
      label: `${t.chipDegree}: ${degreeChipLabels[filters.degree_level] || filters.degree_level}`,
      onRemove: () => handleFilterChange({ degree_level: '' }),
    });
  }
  if (filters.location) {
    activeFilterChips.push({
      id: 'location',
      label: `${t.chipLocation}: ${locDisplayMap[filters.location] || filters.location}`,
      onRemove: () => handleFilterChange({ location: '' }),
    });
  }
  if (filters.role_category) {
    activeFilterChips.push({
      id: 'cat',
      label: `${t.chipCategory}: ${categoryChipLabels[filters.role_category] || filters.role_category}`,
      onRemove: () => handleFilterChange({ role_category: '' }),
    });
  }
  if (filters.skill) {
    const skillParts = filters.skill
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    skillParts.forEach((sk) => {
      activeFilterChips.push({
        id: `skill-${sk}`,
        label: `${t.chipSkill}: ${sk}`,
        onRemove: () => {
          const remaining = skillParts.filter((item) => item.toLowerCase() !== sk.toLowerCase());
          handleFilterChange({ skill: remaining.join(',') });
        },
      });
    });
  }
  if (filters.h1b_history) {
    activeFilterChips.push({
      id: 'h1b',
      label: t.chipH1bActive,
      onRemove: () => handleFilterChange({ h1b_history: '' }),
    });
  }
  if (filters.exclude_restricted) {
    activeFilterChips.push({
      id: 'no_citizen',
      label: t.chipHideCitizen,
      onRemove: () => handleFilterChange({ exclude_restricted: false }),
    });
  }
  if (filters.exclude_defense) {
    activeFilterChips.push({
      id: 'no_defense',
      label: t.chipHideDefense,
      onRemove: () => handleFilterChange({ exclude_defense: false }),
    });
  }
  if (filters.visa_status) {
    const visaLabel =
      filters.visa_status === 'open_to_international'
        ? t.f1Friendly
        : visaCopyMap[filters.visa_status]?.label || filters.visa_status.replaceAll('_', ' ');
    activeFilterChips.push({
      id: 'visa',
      label: `${t.chipVisa}: ${visaLabel}`,
      onRemove: () => handleFilterChange({ visa_status: '' }),
    });
  }
  if (filters.min_hourly) {
    activeFilterChips.push({
      id: 'min_hr',
      label: `${t.chipPay}: $${filters.min_hourly}+${t.hrUnit}`,
      onRemove: () => handleFilterChange({ min_hourly: null }),
    });
  } else if (filters.high_salary) {
    activeFilterChips.push({
      id: 'sal',
      label: t.chipVerifiedPay,
      onRemove: () => handleFilterChange({ high_salary: false }),
    });
  }
  if (filters.source_type) {
    activeFilterChips.push({
      id: 'src_type',
      label: t.chipOfficialAts,
      onRemove: () => handleFilterChange({ source_type: '' }),
    });
  }
  if (filters.term) {
    activeFilterChips.push({
      id: 'term',
      label: `${t.chipSeason}: ${termChipLabels[filters.term] || filters.term}`,
      onRemove: () => handleFilterChange({ term: '' }),
    });
  }
  if (filters.job_type) {
    activeFilterChips.push({
      id: 'job_type',
      label: `${t.chipType}: ${jobTypeLabels[filters.job_type] || filters.job_type}`,
      onRemove: () => handleFilterChange({ job_type: '' }),
    });
  }
  if (filters.since) {
    activeFilterChips.push({
      id: 'since',
      label: t.sinceLastVisit,
      onRemove: () => handleFilterChange({ since: '' }),
    });
  } else if (filters.days) {
    activeFilterChips.push({
      id: 'days',
      label: t.chipLastDays(filters.days),
      onRemove: () => handleFilterChange({ days: null }),
    });
  }
  if (selectedSource) {
    activeFilterChips.push({
      id: 'source',
      label: `${t.chipSource}: ${selectedSource}`,
      onRemove: () => setSelectedSource(null),
    });
  }

  // Visible All tab items
  const activeFilteredInternships = internships.filter(
    (item) => !isReportedClosed(getJobKey(item)) && !isCompanyMuted(item.company)
  );
  const hiddenAppliedOnView = hideApplied
    ? activeFilteredInternships.filter((item) => isApplied(item)).length
    : 0;
  const filteredAllTab = hideApplied
    ? activeFilteredInternships.filter((item) => !isApplied(item)).slice(0, pageSize)
    : activeFilteredInternships.slice(0, pageSize);

  // Tracker search & deadline filtering helper
  const filterTrackerItems = (list) => {
    const q = trackerSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (urgentDeadlinesOnly) {
        const ds = getDeadlineStatus(getDeadline(item), lang);
        if (!ds || (ds.urgency !== 'overdue' && ds.urgency !== 'soon')) return false;
      }
      if (!q) return true;
      const note = (getNote(item) || '').toLowerCase();
      return (
        (item.company || '').toLowerCase().includes(q) ||
        formatCompanyName(item.company, 'zh', false).toLowerCase().includes(q) ||
        (item.role || '').toLowerCase().includes(q) ||
        (item.role_zh || '').toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q) ||
        (item.location_zh || '').toLowerCase().includes(q) ||
        note.includes(q)
      );
    });
  };

  // Urgent deadline counts across current tracker tab
  const activeTrackerPool = trackerTab === 'saved' ? savedList : appliedList;
  const urgentDeadlineCount = activeTrackerPool.filter((item) => {
    const ds = getDeadlineStatus(getDeadline(item));
    return ds && (ds.urgency === 'overdue' || ds.urgency === 'soon');
  }).length;

  // Compute stage funnel counts & filtered applied list
  const appliedStageCounts = APPLICATION_STAGES.reduce((acc, st) => {
    acc[st] = appliedList.filter((item) => (item.stage || 'Applied') === st).length;
    return acc;
  }, {});
  const stageFilteredApplied =
    appliedStageFilter === 'all'
      ? appliedList
      : appliedList.filter((item) => (item.stage || 'Applied') === appliedStageFilter);

  const displayedInternships =
    trackerTab === 'saved'
      ? filterTrackerItems(savedList)
      : trackerTab === 'applied'
      ? filterTrackerItems(stageFilteredApplied)
      : filteredAllTab;

  const pageNumbers = buildPageNumbers(page, totalPages);

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#161514] text-stone-900 dark:text-[#F5F3EE] transition-colors duration-200 flex flex-col font-sans">
      {/* Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FAF9F6]/90 dark:bg-[#161514]/90 border-b border-[#E7E5E0] dark:border-[#322F2B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-orange-700 dark:bg-orange-600 flex items-center justify-center shrink-0">
              <svg className="w-6 h-6 text-[#FAF9F6]" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <path d="M 48 32 A 16 16 0 1 1 32 16" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" />
                <circle cx="32" cy="32" r="3.6" fill="currentColor" />
                <circle cx="45.5" cy="18.5" r="4.8" fill="currentColor" />
              </svg>
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-stone-900 dark:text-[#F5F3EE]">
                InternPing
              </h1>
              <span className="hidden sm:inline text-xs font-medium text-stone-400 dark:text-stone-500">
                实习雷达
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400 hidden md:inline-flex items-center gap-1.5 bg-[#F5F3EE] dark:bg-[#1F1E1C] px-2.5 py-1 rounded-lg border border-[#E7E5E0] dark:border-[#322F2B]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              {t.seasonBadge}
            </span>

            {/* EN / 中文 Segmented Language Toggle */}
            <div
              className="inline-flex items-center rounded-lg bg-[#F5F3EE] dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] p-0.5 text-[11px] font-semibold"
              role="group"
              aria-label="Language"
              title={t.switchLangTitle}
            >
              <button
                type="button"
                onClick={() => {
                  setLang('en');
                  handleTrackEvent('lang_switch', { label: 'en' });
                }}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => {
                  setLang('zh');
                  handleTrackEvent('lang_switch', { label: 'zh' });
                }}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  lang === 'zh'
                    ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                中文
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setRssModalOpen(true);
                handleTrackEvent('rss_open', { label: 'header_btn' });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
              title={t.rssButtonTitle}
            >
              <Rss className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">RSS</span>
            </button>

            <a
              href="https://github.com/flamegrain/internping"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white hover:bg-[#F5F3EE] dark:hover:bg-[#1F1E1C] transition-colors cursor-pointer"
              title={t.githubTitle}
            >
              <Github className="w-4.5 h-4.5" />
            </a>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white hover:bg-[#F5F3EE] dark:hover:bg-[#1F1E1C] transition-colors cursor-pointer"
              aria-label={t.toggleDarkMode}
              title={t.toggleDarkMode}
            >
              {theme === 'dark' ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container: Unified Warm Editorial max-w-7xl */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 py-6 w-full">
        {/* Global Feedback Toast Banner */}
        {toast && (
          <div
            className={`mb-4 px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-white dark:bg-[#1F1E1C] text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/70'
                : toast.type === 'error'
                ? 'bg-white dark:bg-[#1F1E1C] text-red-800 dark:text-red-300 border-red-200 dark:border-red-900/70'
                : 'bg-white dark:bg-[#1F1E1C] text-stone-800 dark:text-stone-200 border-[#E7E5E0] dark:border-[#322F2B]'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Editorial Hero Header */}
        <div className="mb-6 pt-1 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400 mb-2">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-700 dark:bg-orange-500" />
            <span>{t.heroEyebrow}</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-bold text-stone-900 dark:text-[#F5F3EE] tracking-tight leading-tight mb-2 [text-wrap:balance]">
            {t.heroTitle}
          </h2>
          <p className="text-sm sm:text-[15px] text-stone-600 dark:text-stone-400 leading-relaxed max-w-2xl">
            {t.heroSubtitle}
          </p>
        </div>

        {/* 1. Live Stats Banner */}
        <LiveStatsBanner stats={stats} loading={!stats} lang={lang} />

        {/* 1b. Collapsible Season Market Insights Panel */}
        <MarketInsightsPanel
          apiUrl={API_URL}
          lang={lang}
          onSelectCompany={(companyName) => handleSelectCompany(companyName)}
          onSelectSkill={(skillName) => {
            setTrackerTab('all');
            handleFilterChange({ skill: skillName });
          }}
        />

        {/* 2. Live Top Hiring Employers Row (Fixed-Height Container Prevents CLS on Async Load) */}
        <div className="mb-5">
          <div className="text-[11px] leading-4 h-4 font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mb-2 px-0.5">
            {t.topEmployersHeading}
          </div>
          <div className="employer-marquee-viewport relative overflow-hidden h-[92px] sm:h-[96px]">
            <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-[#FAF9F6] dark:from-[#161514] to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-[#FAF9F6] dark:from-[#161514] to-transparent" />

            {featuredCompanies.length > 0 ? (
              <div className="employer-marquee-track py-2">
                {[0, 1].map((dupIdx) => (
                  <div
                    key={dupIdx}
                    aria-hidden={dupIdx === 1}
                    className="flex items-center gap-3 pr-3 shrink-0"
                  >
                    {featuredCompanies.map((emp, empIdx) => {
                      const isSelected = filters.company.toLowerCase() === emp.company.toLowerCase();
                      const shortEmpName =
                        lang === 'zh'
                          ? formatCompanyName(emp.company, 'zh', true)
                          : emp.company.split(' ')[0];
                      return (
                        <button
                          key={`${dupIdx}-${emp.company}`}
                          type="button"
                          tabIndex={dupIdx === 1 ? -1 : 0}
                          onClick={() => handleSelectCompany(emp.company)}
                          className={`flex flex-col items-center gap-1.5 group transition-all duration-200 cursor-pointer shrink-0 relative ${
                            isSelected ? 'opacity-100' : 'opacity-85 hover:opacity-100'
                          }`}
                          title={`${getCompanyFullTitle(emp.company, lang)} — ${emp.count} ${t.activeOpeningsSuffix}`}
                        >
                          <CompanyLogo
                            company={emp.company}
                            logoUrl={emp.logo_url}
                            size="lg"
                            eager={dupIdx === 0 && empIdx < 8}
                            className={`transition-all ${
                              isSelected
                                ? '!border-orange-700 ring-2 ring-orange-700/20'
                                : 'group-hover:border-stone-400 dark:group-hover:border-stone-500'
                            }`}
                            imgClassName="transition-transform group-hover:scale-105"
                          >
                            <span
                              className={`absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold font-mono tabular-nums leading-none ${
                                isSelected
                                  ? 'bg-orange-700 text-white'
                                  : 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                              }`}
                            >
                              {emp.count}
                            </span>
                          </CompanyLogo>
                          <span
                            className={`text-[11px] leading-4 font-medium whitespace-nowrap max-w-[72px] truncate transition-colors ${
                              isSelected ? 'text-orange-700 dark:text-orange-400 font-semibold' : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            {shortEmpName}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-3 py-2 animate-pulse" aria-hidden="true">
                {[...Array(14)].map((_, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5 shrink-0">
                    <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-xl bg-[#F5F3EE] dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B]" />
                    <div className="w-11 h-3 rounded bg-[#F5F3EE] dark:bg-[#1F1E1C]" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 3. Search Bar */}
        <SearchBar
          onSearch={handleSearch}
          onFilterChange={handleFilterChange}
          filters={filters}
          value={searchQuery}
          lang={lang}
        />

        {/* 4. Quick Filter Navigation Bar */}
        <QuickFilterNav
          filters={filters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
          previousVisitAt={previousVisitAt}
          lang={lang}
        />

        {/* Active Filter Chips & Muted Companies Strip */}
        {trackerTab === 'all' && (activeFilterChips.length > 0 || mutedCompanies.length > 0) && (
          <div className="mb-4 px-0.5 flex flex-wrap items-center gap-1.5">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#F5F3EE] dark:bg-[#282623] text-stone-800 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B]"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  className="p-0.5 rounded hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                  aria-label={`Remove ${chip.label}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {mutedCompanies.map((comp) => (
              <span
                key={`muted-${comp}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#F5F3EE] dark:bg-[#1F1E1C] text-stone-500 dark:text-stone-400 border border-[#E7E5E0] dark:border-[#322F2B]"
              >
                <EyeOff className="w-3 h-3 text-stone-400" />
                <span>{t.mutedPrefix}: {formatCompanyName(comp, lang, false)}</span>
                <button
                  type="button"
                  onClick={() => unmuteCompany(comp)}
                  className="p-0.5 rounded hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                  aria-label={`Unmute ${comp}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {(activeFilterChips.length > 1 || mutedCompanies.length > 1) && (
              <button
                type="button"
                onClick={() => {
                  handleResetFilters();
                  clearMutedCompanies();
                }}
                className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline px-1.5 cursor-pointer"
              >
                {t.clearAll}
              </button>
            )}
          </div>
        )}

        {/* Local Job Tracker & View Controls Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setTrackerTab('all');
                setUrgentDeadlinesOnly(false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                trackerTab === 'all'
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                  : 'bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              {t.allVerifiedTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackerTab('saved');
                setUrgentDeadlinesOnly(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                trackerTab === 'saved'
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                  : 'bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span className="tabular-nums">{t.savedTab} ({savedCount})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackerTab('applied');
                setUrgentDeadlinesOnly(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                trackerTab === 'applied'
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                  : 'bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="tabular-nums">{t.appliedTab} ({appliedCount})</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {trackerTab === 'saved' && unappliedSavedList.length > 0 && (
              <button
                type="button"
                onClick={handleBatchOpenSaved}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white transition-colors cursor-pointer"
                title={t.openNextTitle}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t.openNextPrefix} {Math.min(5, unappliedSavedList.length)}</span>
              </button>
            )}

            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
            {(savedCount > 0 || appliedCount > 0) && (
              <button
                type="button"
                onClick={handleExportJsonBackup}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
                title={t.backupTitle}
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>{t.backupBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white transition-colors cursor-pointer"
              title={t.restoreTitle}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.restoreBtn}</span>
            </button>

            {trackerTab !== 'all' && displayedInternships.length > 0 && (
              <button
                type="button"
                onClick={() => exportJobsToCsv(displayedInternships, `internships-${trackerTab}.csv`, notesMap, deadlinesMap, lang)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border bg-white dark:bg-[#1F1E1C] text-stone-800 dark:text-stone-200 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 transition-colors cursor-pointer"
                title={t.csvTitle}
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            )}

            {trackerTab === 'all' && appliedCount > 0 && (
              <button
                type="button"
                onClick={() => setHideApplied((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  hideApplied
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                    : 'bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-400 border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{hideApplied ? t.unappliedOnly : t.hideApplied}</span>
              </button>
            )}

            {/* Grid | Table View Toggle */}
            <div
              className="inline-flex items-center rounded-xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] p-0.5"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title={t.cardGridView}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title={t.compactTableView}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {trackerTab === 'all' && (
              <div className="inline-flex items-center gap-1.5 bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] rounded-xl px-2.5 py-1.5 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort postings"
                  className="bg-transparent text-stone-700 dark:text-stone-200 font-medium focus:outline-none cursor-pointer"
                >
                  <option value="latest">{t.sortNewest}</option>
                  <option value="posted_at">{t.sortPostedAt}</option>
                  <option value="highest_salary">{t.sortHighestSalary}</option>
                  <option value="official_first">{t.sortOfficialFirst}</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Saved / Applied Tracker Search, Urgent Deadline Alert & Applied Funnel Bar */}
        {trackerTab !== 'all' && activeTrackerPool.length > 0 && (
          <div className="mb-5 p-3.5 rounded-2xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackerSearch}
                  onChange={(e) => setTrackerSearch(e.target.value)}
                  placeholder={t.trackerSearchPlaceholder(trackerTab)}
                  className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-stone-400"
                />
                {trackerSearch && (
                  <button
                    type="button"
                    onClick={() => setTrackerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {urgentDeadlineCount > 0 && (
                <button
                  type="button"
                  onClick={() => setUrgentDeadlinesOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    urgentDeadlinesOnly
                      ? 'bg-red-700 text-white border-red-700'
                      : 'bg-[#FAF9F6] dark:bg-[#161514] text-red-700 dark:text-red-400 border-red-200 dark:border-red-900/60 hover:border-red-400'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{urgentDeadlineCount} {t.dueSoonSuffix}</span>
                </button>
              )}
            </div>

            {trackerTab === 'applied' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[#E7E5E0]/80 dark:border-[#322F2B]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500 mr-1">
                  {t.pipelineLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setAppliedStageFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer tabular-nums ${
                    appliedStageFilter === 'all'
                      ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                      : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400'
                  }`}
                >
                  {t.allLabel} ({appliedCount})
                </button>
                {APPLICATION_STAGES.map((st) => {
                  const cnt = appliedStageCounts[st] || 0;
                  const isSelected = appliedStageFilter === st;
                  const dotColor =
                    st === 'Offer'
                      ? 'bg-emerald-600 dark:bg-emerald-400'
                      : st === 'Rejected'
                      ? 'bg-red-600 dark:bg-red-400'
                      : st === 'Interview' || st === 'OA'
                      ? 'bg-orange-600 dark:bg-orange-400'
                      : 'bg-stone-400';
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAppliedStageFilter(isSelected ? 'all' : st)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer tabular-nums ${
                        isSelected
                          ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE] font-semibold'
                          : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-current' : dotColor}`} />
                      <span>
                        {stageLabels[st] || st} ({cnt})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Results Section (Reserved min-height & matching skeleton prevent CLS) */}
        <div className="min-h-[680px]">
        {error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="bg-white dark:bg-[#1F1E1C] p-3 rounded-full mb-4 border border-[#E7E5E0] dark:border-[#322F2B]">
              <AlertCircle className="w-7 h-7 text-red-600 dark:text-red-400" />
            </div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE]">{t.unableToLoad}</h3>
            <p className="text-stone-500 dark:text-stone-400 mt-1 max-w-md text-sm">
              {error === 'FETCH_ERROR' ? t.fetchErrorMsg : error}
            </p>
            <button
              onClick={() => fetchInternships(searchQuery, page, pageSize, selectedSource, filters, sortBy, hideApplied)}
              className="mt-4 px-4 py-2 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
            >
              {t.retryBtn}
            </button>
          </div>
        ) : (
          <>
            {loading && trackerTab === 'all' ? (
              <div className="animate-pulse">
                <div className="mb-3.5 h-5 w-56 rounded bg-[#F5F3EE] dark:bg-[#1F1E1C]" />
                {viewMode === 'table' ? (
                  <div className="bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
                    <div className="h-10 bg-[#FAF9F6] dark:bg-[#1A1917] border-b border-[#E7E5E0] dark:border-[#322F2B]" />
                    <div className="divide-y divide-[#E7E5E0]/80 dark:divide-[#322F2B]">
                      {[...Array(10)].map((_, i) => (
                        <div key={i} className="h-[60px] px-4 flex items-center gap-4">
                          <div className="w-7 h-7 rounded-lg bg-[#F5F3EE] dark:bg-[#282623] shrink-0" />
                          <div className="w-28 h-4 rounded bg-[#F5F3EE] dark:bg-[#282623] shrink-0" />
                          <div className="flex-1 h-4 rounded bg-[#F5F3EE] dark:bg-[#282623]" />
                          <div className="hidden sm:block w-24 h-4 rounded bg-[#F5F3EE] dark:bg-[#282623] shrink-0" />
                          <div className="w-20 h-7 rounded-lg bg-[#F5F3EE] dark:bg-[#282623] shrink-0" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[...Array(6)].map((_, i) => (
                      <div
                        key={i}
                        className="bg-white dark:bg-[#1F1E1C] rounded-2xl h-56 border border-[#E7E5E0] dark:border-[#322F2B]"
                      />
                    ))}
                  </div>
                )}
              </div>
            ) : displayedInternships.length === 0 ? (
              <div className="text-center py-20 bg-white dark:bg-[#1F1E1C] rounded-2xl border border-[#E7E5E0] dark:border-[#322F2B] p-8">
                <Briefcase className="w-10 h-10 text-stone-300 dark:text-stone-600 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-stone-900 dark:text-[#F5F3EE]">
                  {trackerTab === 'saved'
                    ? trackerSearch
                      ? t.noSavedMatch
                      : t.noSavedYet
                    : trackerTab === 'applied'
                    ? t.noAppliedMatch
                    : hideApplied && hiddenAppliedOnView > 0
                    ? t.allAppliedOnPage(hiddenAppliedOnView)
                    : t.noMatchingRoles}
                </h3>
                <p className="text-stone-500 dark:text-stone-400 text-sm mt-1 mb-4">
                  {trackerTab === 'all'
                    ? hideApplied && hiddenAppliedOnView > 0
                      ? t.allAppliedHint
                      : t.noMatchingHint
                    : trackerSearch || urgentDeadlinesOnly
                    ? t.clearTrackerHint
                    : t.emptyTrackerHint}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {trackerTab !== 'all' && (trackerSearch || urgentDeadlinesOnly) ? (
                    <button
                      onClick={() => {
                        setTrackerSearch('');
                        setUrgentDeadlinesOnly(false);
                      }}
                      className="px-4 py-2 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {t.clearTrackerFilterBtn}
                    </button>
                  ) : trackerTab === 'all' && hideApplied && hiddenAppliedOnView > 0 ? (
                    <button
                      onClick={() => setHideApplied(false)}
                      className="px-4 py-2 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {t.showAppliedRolesBtn}
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        if (trackerTab !== 'all') {
                          setTrackerTab('all');
                        } else {
                          handleResetFilters();
                        }
                      }}
                      className="px-4 py-2 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {trackerTab !== 'all' ? t.backToAllVerifiedBtn : t.resetAllFiltersBtn}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {trackerTab === 'all' && (
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400 px-0.5">
                    <div className="flex items-center gap-2 flex-wrap tabular-nums">
                      <span>
                        {lang === 'zh' ? (
                          <>
                            当前显示第{' '}
                            <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">
                              {(page - 1) * pageSize + 1}–{Math.min((page - 1) * pageSize + displayedInternships.length, total)}
                            </span>{' '}
                            条，共 <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{total.toLocaleString()}</span> 个核验在招岗位
                          </>
                        ) : (
                          <>
                            Showing{' '}
                            <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">
                              {(page - 1) * pageSize + 1}–{Math.min((page - 1) * pageSize + displayedInternships.length, total)}
                            </span>{' '}
                            of <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">{total.toLocaleString()}</span> verified openings
                          </>
                        )}
                      </span>
                      {hideApplied && hiddenAppliedOnView > 0 && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F5F3EE] dark:bg-[#282623] text-stone-600 dark:text-stone-300 border border-[#E7E5E0] dark:border-[#322F2B]">
                          {t.hiddenAppliedBadge(hiddenAppliedOnView, backfilledCount > 0)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-stone-400 dark:text-stone-500">{t.perPage}</span>
                      {[24, 48].map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => {
                            setPageSize(sz);
                            setPage(1);
                          }}
                          className={`px-2 py-0.5 rounded-md font-semibold tabular-nums cursor-pointer transition-colors ${
                            pageSize === sz
                              ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                              : 'bg-white dark:bg-[#1F1E1C] text-stone-600 dark:text-stone-400 border border-[#E7E5E0] dark:border-[#322F2B] hover:text-stone-900 dark:hover:text-white'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Job Results: Card Grid OR Compact Table */}
                {viewMode === 'table' ? (
                  <InternshipTable
                    internships={displayedInternships}
                    lang={lang}
                    isSaved={isSaved}
                    isApplied={isApplied}
                    isNew={trackerTab === 'all' ? isNewSinceLastVisit : null}
                    getAppliedStage={getAppliedStage}
                    getNote={getNote}
                    getDeadline={getDeadline}
                    onToggleSave={toggleSave}
                    onToggleApplied={toggleApplied}
                    onStageChange={updateAppliedStage}
                    onSelectCompany={handleSelectCompany}
                    onMuteCompany={trackerTab === 'all' ? handleMuteCompany : undefined}
                    onReportClosed={trackerTab === 'all' ? handleReportClosed : undefined}
                    onTrackEvent={handleTrackEvent}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {displayedInternships.map((internship) => (
                      <InternshipCard
                        key={getJobKey(internship)}
                        internship={internship}
                        lang={lang}
                        isSaved={isSaved(internship)}
                        isApplied={isApplied(internship)}
                        isNew={trackerTab === 'all' && isNewSinceLastVisit(internship)}
                        appliedStage={getAppliedStage(internship)}
                        note={getNote(internship)}
                        deadline={getDeadline(internship)}
                        onToggleSave={toggleSave}
                        onToggleApplied={toggleApplied}
                        onStageChange={updateAppliedStage}
                        onUpdateNote={updateNote}
                        onUpdateDeadline={updateDeadline}
                        onSelectCompany={handleSelectCompany}
                        onMuteCompany={trackerTab === 'all' ? handleMuteCompany : undefined}
                        onReportClosed={trackerTab === 'all' ? handleReportClosed : undefined}
                        onTrackEvent={handleTrackEvent}
                      />
                    ))}
                  </div>
                )}

                {/* Numbered Pagination Controls */}
                {trackerTab === 'all' && totalPages > 1 && (
                  <div className="mt-10 flex flex-col items-center gap-2">
                    <div className="flex items-center justify-center gap-1.5 flex-wrap">
                      <button
                        onClick={() => handlePageChange(page - 1)}
                        disabled={page === 1}
                        className="p-2 rounded-xl border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-700 dark:text-stone-300 hover:border-stone-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title={t.prevPage}
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      {pageNumbers.map((item) =>
                        typeof item === 'string' ? (
                          <span key={item} className="px-2 text-xs font-semibold text-stone-400">
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => handlePageChange(item)}
                            className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                              item === page
                                ? 'bg-orange-700 dark:bg-orange-600 text-white border-orange-700 dark:border-orange-600'
                                : 'bg-white dark:bg-[#1F1E1C] text-stone-700 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}

                      <button
                        onClick={() => handlePageChange(page + 1)}
                        disabled={page >= totalPages}
                        className="p-2 rounded-xl border border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] text-stone-700 dark:text-stone-300 hover:border-stone-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title={t.nextPage}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                    {hideApplied && hiddenAppliedOnView > 0 && (
                      <div className="text-xs text-stone-400 dark:text-stone-500">
                        {t.hiddenAppliedFooter(hiddenAppliedOnView)}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
        </div>

        {/* 5. Email Subscription & RSS Real-Time Digest Section */}
        <EmailSubscription
          apiUrl={API_URL}
          onOpenRss={() => {
            setRssModalOpen(true);
            handleTrackEvent('rss_open', { label: 'digest_card_btn' });
          }}
          onTrackEvent={handleTrackEvent}
          lang={lang}
        />
      </main>

      {/* Floating Back-to-Top Button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label={t.backToTop}
          title={t.backToTop}
          className="fixed bottom-6 right-6 z-40 p-3 rounded-xl bg-stone-900 dark:bg-[#F5F3EE] text-[#FAF9F6] dark:text-[#161514] shadow-md hover:opacity-90 transition-opacity cursor-pointer"
        >
          <ArrowUp className="w-4.5 h-4.5" />
        </button>
      )}

      {/* RSS 2.0 Feed Modal */}
      <RssFeedModal
        isOpen={rssModalOpen}
        onClose={() => setRssModalOpen(false)}
        apiUrl={API_URL}
        filters={filters}
        searchQuery={searchQuery}
        onTrackEvent={handleTrackEvent}
        lang={lang}
      />

      {/* Footer */}
      <footer className="mt-auto border-t border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] py-7 text-xs text-stone-500 dark:text-stone-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path d="M 48 32 A 16 16 0 1 1 32 16" className="stroke-stone-800 dark:stroke-stone-200" strokeWidth="7.5" strokeLinecap="round" />
              <circle cx="32" cy="32" r="4" className="fill-stone-800 dark:fill-stone-200" />
              <circle cx="45.5" cy="18.5" r="5.5" className="fill-orange-700 dark:fill-orange-500" />
            </svg>
            <span className="font-semibold text-stone-900 dark:text-[#F5F3EE]">InternPing</span>
            <span className="text-stone-400">实习雷达</span>
            <span>{t.footerTagline}</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap justify-center sm:justify-end">
            <a
              href={lang === 'zh' ? '/categories/swe-intern?lang=zh' : '/categories/swe-intern'}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors"
            >
              {lang === 'zh' ? 'SWE 实习' : 'SWE Intern'}
            </a>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <a
              href={lang === 'zh' ? '/categories/ai-intern?lang=zh' : '/categories/ai-intern'}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors"
            >
              {lang === 'zh' ? 'AI 实习' : 'AI Intern'}
            </a>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <a
              href={lang === 'zh' ? '/categories/quant-intern?lang=zh' : '/categories/quant-intern'}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors"
            >
              {lang === 'zh' ? 'Quant 量化' : 'Quant Intern'}
            </a>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <a
              href={lang === 'zh' ? '/companies?lang=zh' : '/companies'}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors"
            >
              {lang === 'zh' ? '核心名企' : 'Top Companies'}
            </a>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <a
              href={lang === 'zh' ? '/digest/latest?lang=zh' : '/digest/latest'}
              onClick={() => handleTrackEvent('digest_open', { label: 'footer_link' })}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors"
            >
              {t.footerDigestLink}
            </a>
            <span className="text-stone-300 dark:text-stone-600">·</span>
            <button
              type="button"
              onClick={() => {
                setRssModalOpen(true);
                handleTrackEvent('rss_open', { label: 'footer_link' });
              }}
              className="font-medium text-stone-700 dark:text-stone-300 hover:text-orange-700 dark:hover:text-orange-400 transition-colors cursor-pointer"
            >
              {t.footerRssLink}
            </button>
            <span className="text-stone-300 dark:text-stone-600 hidden md:inline">·</span>
            <span className="hidden md:inline">{t.footerRight}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
