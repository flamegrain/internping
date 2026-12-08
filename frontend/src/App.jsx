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
import useDarkMode from './hooks/useDarkMode';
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
  LayoutGrid,
  Table2,
  Sparkles,
  AlertCircle,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  Github,
  Flame,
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

const DEGREE_CHIP_LABELS = {
  bachelors: 'BS / Undergrad',
  masters: "MS / Master's",
  phd: 'PhD',
  underclassmen: 'Underclassmen',
  phd_only: 'PhD Only',
  masters_only: "Master's Only",
};

const CATEGORY_CHIP_LABELS = {
  software_engineering: 'Software Eng',
  ai_ml: 'AI / ML',
  data_analytics: 'Data Science',
  research: 'Research',
  other: 'Quant / PM / HW',
};

const TERM_CHIP_LABELS = {
  summer_2027: 'Summer 2027',
  winter_spring_2027: 'Winter / Spring 2027',
  summer_2026: 'Summer 2026',
  fall_2026: 'Fall 2026',
};

const REGION_CHIP_LABELS = {
  north_america: 'US & Canada',
  us: 'U.S. Only',
  canada: 'Canada Only',
  international: 'International',
};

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
        setError('Unable to fetch internship data. Please check your connection and try again.');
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

  // Sync filters and search to URL query parameters + fetch data
  useEffect(() => {
    const sp = new URLSearchParams();
    if (searchQuery) sp.set('q', searchQuery);
    if (page > 1) sp.set('page', String(page));
    if (pageSize !== 24) sp.set('per_page', String(pageSize));
    if (viewMode === 'table') sp.set('view', 'table');
    if (selectedSource) sp.set('source', selectedSource);
    if (sortBy && sortBy !== 'latest') sp.set('sort', sortBy);
    if (filters.company) sp.set('company', filters.company);
    if (filters.location) sp.set('location', filters.location);
    if (filters.region) sp.set('region', filters.region);
    if (filters.visa_status) sp.set('visa', filters.visa_status);
    if (filters.h1b_history) sp.set('h1b', filters.h1b_history);
    if (filters.exclude_restricted) sp.set('no_citizen', '1');
    if (filters.exclude_defense) sp.set('no_defense', '1');
    if (filters.role_category) sp.set('cat', filters.role_category);
    if (filters.degree_level) sp.set('degree', filters.degree_level);
    if (filters.skill) sp.set('skill', filters.skill);
    if (filters.min_hourly) sp.set('min_hr', String(filters.min_hourly));
    else if (filters.high_salary) sp.set('sal', '1');
    if (filters.source_type) sp.set('src_type', filters.source_type);
    if (filters.days) sp.set('days', String(filters.days));
    if (filters.since) sp.set('since', filters.since);
    if (filters.term) sp.set('term', filters.term);
    if (filters.job_type) sp.set('job_type', filters.job_type);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);

    fetchInternships(searchQuery, page, pageSize, selectedSource, filters, sortBy, hideApplied);
  }, [page, pageSize, viewMode, searchQuery, selectedSource, filters, sortBy, hideApplied, fetchInternships]);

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
    showToast(`Muted "${companyName}". Click its chip above the list anytime to restore.`, 'info');
  };

  const handleReportClosed = async (internship) => {
    const key = getJobKey(internship);
    markReportedClosed(key, { company: internship.company, role: internship.role });
    try {
      const resp = await axios.post(`${API_URL}/internships/${internship.id}/report-closed`, {
        reason: 'no_longer_available',
        verify_live: true,
      });
      showToast(resp.data?.message || 'Reported closed and hidden from your view.', 'success');
    } catch {
      showToast('Hidden from your view locally. Thank you for reporting this expired posting!', 'info');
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
    showToast(`Exported backup (${savedCount} saved, ${appliedCount} applied, notes & deadlines).`, 'success');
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
          `Restored backup: ${summary.importedSavedCount} saved & ${summary.importedAppliedCount} applied roles synced.`,
          'success'
        );
      } catch (err) {
        showToast(err.message || 'Could not parse backup JSON file.', 'error');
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
    showToast(
      `Opened ${batch.length} saved application ${batch.length === 1 ? 'tab' : 'tabs'} — mark each as Applied once submitted!`,
      'success'
    );
  };

  // Build Active Filter Chips (including individual removable multi-skill chips)
  const activeFilterChips = [];
  if (searchQuery) {
    activeFilterChips.push({
      id: 'q',
      label: `Search: "${searchQuery}"`,
      onRemove: () => handleSearch(''),
    });
  }
  if (filters.company) {
    activeFilterChips.push({
      id: 'company',
      label: `Company: ${filters.company}`,
      onRemove: () => handleFilterChange({ company: '' }),
    });
  }
  if (filters.region) {
    activeFilterChips.push({
      id: 'region',
      label: `Region: ${REGION_CHIP_LABELS[filters.region] || filters.region}`,
      onRemove: () => handleFilterChange({ region: '' }),
    });
  }
  if (filters.degree_level) {
    activeFilterChips.push({
      id: 'degree',
      label: `Degree: ${DEGREE_CHIP_LABELS[filters.degree_level] || filters.degree_level}`,
      onRemove: () => handleFilterChange({ degree_level: '' }),
    });
  }
  if (filters.location) {
    activeFilterChips.push({
      id: 'location',
      label: `Location: ${filters.location === 'San Francisco' ? 'SF Bay Area' : filters.location}`,
      onRemove: () => handleFilterChange({ location: '' }),
    });
  }
  if (filters.role_category) {
    activeFilterChips.push({
      id: 'cat',
      label: `Category: ${CATEGORY_CHIP_LABELS[filters.role_category] || filters.role_category}`,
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
        label: `Skill: ${sk}`,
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
      label: 'H-1B Active Sponsors',
      onRemove: () => handleFilterChange({ h1b_history: '' }),
    });
  }
  if (filters.exclude_restricted) {
    activeFilterChips.push({
      id: 'no_citizen',
      label: 'Hide U.S. Citizen / Clearance',
      onRemove: () => handleFilterChange({ exclude_restricted: false }),
    });
  }
  if (filters.exclude_defense) {
    activeFilterChips.push({
      id: 'no_defense',
      label: 'Hide Defense / ITAR',
      onRemove: () => handleFilterChange({ exclude_defense: false }),
    });
  }
  if (filters.visa_status) {
    activeFilterChips.push({
      id: 'visa',
      label: `Visa: ${filters.visa_status.replaceAll('_', ' ')}`,
      onRemove: () => handleFilterChange({ visa_status: '' }),
    });
  }
  if (filters.min_hourly) {
    activeFilterChips.push({
      id: 'min_hr',
      label: `Pay: $${filters.min_hourly}+/hr`,
      onRemove: () => handleFilterChange({ min_hourly: null }),
    });
  } else if (filters.high_salary) {
    activeFilterChips.push({
      id: 'sal',
      label: 'Verified Pay Only',
      onRemove: () => handleFilterChange({ high_salary: false }),
    });
  }
  if (filters.source_type) {
    activeFilterChips.push({
      id: 'src_type',
      label: 'Official API & ATS',
      onRemove: () => handleFilterChange({ source_type: '' }),
    });
  }
  if (filters.term) {
    activeFilterChips.push({
      id: 'term',
      label: `Season: ${TERM_CHIP_LABELS[filters.term] || filters.term}`,
      onRemove: () => handleFilterChange({ term: '' }),
    });
  }
  if (filters.job_type) {
    activeFilterChips.push({
      id: 'job_type',
      label: `Type: ${filters.job_type}`,
      onRemove: () => handleFilterChange({ job_type: '' }),
    });
  }
  if (filters.since) {
    activeFilterChips.push({
      id: 'since',
      label: 'Since Last Visit',
      onRemove: () => handleFilterChange({ since: '' }),
    });
  } else if (filters.days) {
    activeFilterChips.push({
      id: 'days',
      label: `Last ${filters.days} Days`,
      onRemove: () => handleFilterChange({ days: null }),
    });
  }
  if (selectedSource) {
    activeFilterChips.push({
      id: 'source',
      label: `Source: ${selectedSource}`,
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
        const ds = getDeadlineStatus(getDeadline(item));
        if (!ds || (ds.urgency !== 'overdue' && ds.urgency !== 'soon')) return false;
      }
      if (!q) return true;
      const note = (getNote(item) || '').toLowerCase();
      return (
        (item.company || '').toLowerCase().includes(q) ||
        (item.role || '').toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q) ||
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 transition-colors duration-300 flex flex-col font-sans">
      {/* Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="bg-blue-600 p-2 rounded-xl shadow-xs">
              <LayoutGrid className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-1">
                Internship<span className="text-blue-600 dark:text-blue-400">Aggregator</span>
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hidden md:flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 shadow-xs">
              <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
              2027 Internship Season
            </div>

            <button
              type="button"
              onClick={() => setRssModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/50 border border-orange-200/80 dark:border-orange-800/70 hover:bg-orange-100 dark:hover:bg-orange-900/60 transition-colors cursor-pointer"
              title="Real-Time RSS 2.0 Feed for Discord, Slack, or RSS Readers"
            >
              <Rss className="w-4 h-4" />
              <span className="hidden sm:inline">RSS</span>
            </button>

            <a
              href="https://github.com/flamegrain/internship-aggregator"
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="GitHub Repository"
            >
              <Github className="w-5 h-5" />
            </a>

            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Toggle Dark Mode"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-slate-600" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container: Strictly aligned to unified max-w-7xl */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 py-5 w-full">
        {/* Global Feedback Toast Banner */}
        {toast && (
          <div
            className={`mb-4 px-4 py-3 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-sm ${
              toast.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : toast.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Hero Title & Value Proposition */}
        <div className="text-center mb-5 pt-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/90 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold mb-2 shadow-xs">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Zero Ghosting • Direct Company Applications • Verbatim JD Evidence
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight mb-2">
            Lock In Your Dream Internship
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Real-time aggregator tracking verified Tech, Quant, and AI roles. Evidence-backed compensation, degree targeting, and F-1 / H-1B context.
          </p>
        </div>

        {/* 1. Live Stats Banner */}
        <LiveStatsBanner stats={stats} loading={!stats} />

        {/* 1b. Collapsible Season Market Insights Panel */}
        <MarketInsightsPanel
          apiUrl={API_URL}
          onSelectCompany={(companyName) => handleSelectCompany(companyName)}
          onSelectSkill={(skillName) => {
            setTrackerTab('all');
            handleFilterChange({ skill: skillName });
          }}
        />

        {/* 2. Live Top Hiring Employers Row (Smooth Infinite Marquee, Pauses on Hover) */}
        {featuredCompanies.length > 0 && (
          <div className="mb-4">
            <div className="text-center text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2.5">
              Top Active Hiring Employers • Click to view all openings
            </div>
            <div className="employer-marquee-viewport relative overflow-hidden">
              <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-14 z-10 bg-gradient-to-r from-slate-50 dark:from-slate-900 to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-14 z-10 bg-gradient-to-l from-slate-50 dark:from-slate-900 to-transparent" />

              <div className="employer-marquee-track py-2.5">
                {[0, 1].map((dupIdx) => (
                  <div
                    key={dupIdx}
                    aria-hidden={dupIdx === 1}
                    className="flex items-center gap-3.5 pr-3.5 shrink-0"
                  >
                    {featuredCompanies.map((emp) => {
                      const isSelected = filters.company.toLowerCase() === emp.company.toLowerCase();
                      return (
                        <button
                          key={`${dupIdx}-${emp.company}`}
                          type="button"
                          tabIndex={dupIdx === 1 ? -1 : 0}
                          onClick={() => handleSelectCompany(emp.company)}
                          className={`flex flex-col items-center gap-1.5 group transition-all duration-200 cursor-pointer shrink-0 relative ${
                            isSelected ? 'scale-105 opacity-100' : 'opacity-85 hover:opacity-100'
                          }`}
                          title={`${emp.company} — ${emp.count} active openings`}
                        >
                          <div
                            className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border-2 flex items-center justify-center p-2.5 shadow-xs transition-all relative ${
                              isSelected
                                ? 'border-blue-600 ring-4 ring-blue-500/20 shadow-md'
                                : 'border-slate-200 dark:border-slate-700 group-hover:border-blue-400 dark:group-hover:border-slate-500'
                            }`}
                          >
                            <img
                              src={emp.logo_url}
                              alt={emp.company}
                              className="max-w-full max-h-full object-contain transition-transform group-hover:scale-105"
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src =
                                  'https://ui-avatars.com/api/?name=' +
                                  encodeURIComponent(emp.company) +
                                  '&background=6366f1&color=fff';
                              }}
                            />
                            <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black font-mono leading-none shadow-xs">
                              {emp.count}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-semibold whitespace-nowrap max-w-[74px] truncate transition-colors ${
                              isSelected ? 'text-blue-600 dark:text-blue-400 font-bold' : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {emp.company.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. Search Bar with Debounce, "/" Shortcut & Guaranteed-Recall Trending Shortcuts */}
        <SearchBar
          onSearch={handleSearch}
          onFilterChange={handleFilterChange}
          filters={filters}
          value={searchQuery}
        />

        {/* 4. Quick Filter Navigation Bar */}
        <QuickFilterNav
          filters={filters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
          previousVisitAt={previousVisitAt}
        />

        {/* Active Filter Chips & Muted Companies Strip */}
        {trackerTab === 'all' && (activeFilterChips.length > 0 || mutedCompanies.length > 0) && (
          <div className="mb-4 px-1 flex flex-wrap items-center gap-1.5">
            {activeFilterChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              >
                <span>{chip.label}</span>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  className="p-0.5 rounded-full hover:bg-blue-200/70 dark:hover:bg-blue-800/70 cursor-pointer"
                  aria-label={`Remove ${chip.label}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {mutedCompanies.map((comp) => (
              <span
                key={`muted-${comp}`}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700"
              >
                <EyeOff className="w-3 h-3 text-slate-400" />
                <span>Muted: {comp}</span>
                <button
                  type="button"
                  onClick={() => unmuteCompany(comp)}
                  className="p-0.5 rounded-full hover:bg-slate-300 dark:hover:bg-slate-700 cursor-pointer"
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
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline px-1.5 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
        )}

        {/* Local Job Tracker & View Controls Bar */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setTrackerTab('all');
                setUrgentDeadlinesOnly(false);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                trackerTab === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
              }`}
            >
              All Verified
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackerTab('saved');
                setUrgentDeadlinesOnly(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                trackerTab === 'saved'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved ({savedCount})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTrackerTab('applied');
                setUrgentDeadlinesOnly(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                trackerTab === 'applied'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Applied ({appliedCount})</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {trackerTab === 'saved' && unappliedSavedList.length > 0 && (
              <button
                type="button"
                onClick={handleBatchOpenSaved}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border bg-blue-600 hover:bg-blue-500 text-white border-blue-600 transition-colors cursor-pointer shadow-xs"
                title="Open up to 5 unapplied saved postings in new tabs for a focused apply sprint"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Next {Math.min(5, unappliedSavedList.length)}</span>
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                title="Download JSON backup of Saved, Applied stages, notes, deadlines & preferences"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>Backup</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
              title="Restore Saved & Applied tracker progress from a JSON backup file"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restore</span>
            </button>

            {trackerTab !== 'all' && displayedInternships.length > 0 && (
              <button
                type="button"
                onClick={() => exportJobsToCsv(displayedInternships, `internships-${trackerTab}.csv`, notesMap, deadlinesMap)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
                title="Export tracked roles, notes & deadlines to CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            )}

            {trackerTab === 'all' && appliedCount > 0 && (
              <button
                type="button"
                onClick={() => setHideApplied((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  hideApplied
                    ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-700'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{hideApplied ? 'Unapplied' : 'Hide Applied'}</span>
              </button>
            )}

            {/* Grid | Table High-Density View Toggle */}
            <div
              className="inline-flex items-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5"
              role="group"
              aria-label="View mode"
            >
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                title="Card Grid View"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Compact Table View (Scan 15-20 roles per screen)"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {trackerTab === 'all' && (
              <div className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1 text-xs">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Sort postings"
                  className="bg-transparent text-slate-700 dark:text-slate-200 font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="latest">Sort: Newest Discovered</option>
                  <option value="posted_at">Sort: Employer Posted Date</option>
                  <option value="highest_salary">Sort: Highest Disclosed Pay</option>
                  <option value="official_first">Sort: Official API / ATS First</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Saved / Applied Tracker Search, Urgent Deadline Alert & Applied Funnel Bar */}
        {trackerTab !== 'all' && activeTrackerPool.length > 0 && (
          <div className="mb-5 p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={trackerSearch}
                  onChange={(e) => setTrackerSearch(e.target.value)}
                  placeholder={`Search your ${trackerTab} roles by company, title, city, or personal note...`}
                  className="w-full pl-8 pr-8 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                {trackerSearch && (
                  <button
                    type="button"
                    onClick={() => setTrackerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {urgentDeadlineCount > 0 && (
                <button
                  type="button"
                  onClick={() => setUrgentDeadlinesOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    urgentDeadlinesOnly
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{urgentDeadlineCount} OA / Interview Due Soon</span>
                </button>
              )}
            </div>

            {trackerTab === 'applied' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/80">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">
                  Pipeline Funnel:
                </span>
                <button
                  type="button"
                  onClick={() => setAppliedStageFilter('all')}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    appliedStageFilter === 'all'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900'
                      : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                  }`}
                >
                  All ({appliedCount})
                </button>
                {APPLICATION_STAGES.map((st) => {
                  const cnt = appliedStageCounts[st] || 0;
                  const isSelected = appliedStageFilter === st;
                  const stageStyles = {
                    Applied: isSelected
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
                    OA: isSelected
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-amber-50/70 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
                    Interview: isSelected
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-violet-50/70 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
                    Offer: isSelected
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
                    Rejected: isSelected
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
                  };
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setAppliedStageFilter(isSelected ? 'all' : st)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${stageStyles[st]}`}
                    >
                      {st} ({cnt})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Results Section */}
        {error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="bg-rose-50 dark:bg-rose-950/40 p-3 rounded-full mb-4 border border-rose-200 dark:border-rose-900">
              <AlertCircle className="w-8 h-8 text-rose-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Unable to Load Postings</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-1 max-w-md text-sm">{error}</p>
            <button
              onClick={() => fetchInternships(searchQuery, page, pageSize, selectedSource, filters, sortBy, hideApplied)}
              className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer shadow-sm"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {loading && trackerTab === 'all' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
                {[...Array(6)].map((_, i) => (
                  <div
                    key={i}
                    className="bg-white dark:bg-slate-800 rounded-2xl h-56 border border-slate-200 dark:border-slate-700"
                  ></div>
                ))}
              </div>
            ) : displayedInternships.length === 0 ? (
              <div className="text-center py-20 bg-white dark:bg-slate-800 rounded-3xl border border-slate-200 dark:border-slate-700 p-8 shadow-xs">
                <Briefcase className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  {trackerTab === 'saved'
                    ? trackerSearch
                      ? 'No Saved Roles Match Your Search'
                      : 'No Saved Roles Yet'
                    : trackerTab === 'applied'
                    ? 'No Matching Applied Roles'
                    : hideApplied && hiddenAppliedOnView > 0
                    ? `All ${hiddenAppliedOnView} Roles on This Page Are Applied`
                    : 'No Matching Roles Found'}
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1 mb-4">
                  {trackerTab === 'all'
                    ? hideApplied && hiddenAppliedOnView > 0
                      ? 'Great grind! Turn off Hide Applied or jump to the next page to see more roles.'
                      : 'Try removing a filter chip above, adjusting your degree level, or clearing filters.'
                    : trackerSearch || urgentDeadlinesOnly
                    ? 'Clear the tracker search or deadline filter to view all tracked roles.'
                    : 'Use the bookmark or Mark Applied buttons on any card to track your applications locally — or click Restore to import a JSON backup.'}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {trackerTab !== 'all' && (trackerSearch || urgentDeadlinesOnly) ? (
                    <button
                      onClick={() => {
                        setTrackerSearch('');
                        setUrgentDeadlinesOnly(false);
                      }}
                      className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
                    >
                      Clear Tracker Filter
                    </button>
                  ) : trackerTab === 'all' && hideApplied && hiddenAppliedOnView > 0 ? (
                    <button
                      onClick={() => setHideApplied(false)}
                      className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
                    >
                      Show Applied Roles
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
                      className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
                    >
                      {trackerTab !== 'all' ? 'Back to All Verified' : 'Reset All Filters'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {trackerTab === 'all' && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 px-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span>
                        Showing{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {(page - 1) * pageSize + 1}
                        </span>{' '}
                        -{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {Math.min((page - 1) * pageSize + displayedInternships.length, total)}
                        </span>{' '}
                        of <span className="font-extrabold text-blue-600 dark:text-blue-400">{total}</span> verified openings
                      </span>
                      {hideApplied && hiddenAppliedOnView > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          Hidden {hiddenAppliedOnView} applied{backfilledCount > 0 ? ' • auto-filled' : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="text-slate-400 dark:text-slate-500">Per page:</span>
                      {[24, 48].map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => {
                            setPageSize(sz);
                            setPage(1);
                          }}
                          className={`px-2 py-0.5 rounded-lg font-bold cursor-pointer transition-colors ${
                            pageSize === sz
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Job Results: Card Grid OR High-Density Compact Table */}
                {viewMode === 'table' ? (
                  <InternshipTable
                    internships={displayedInternships}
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
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {displayedInternships.map((internship) => (
                      <InternshipCard
                        key={getJobKey(internship)}
                        internship={internship}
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
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                        title="Previous Page"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      {pageNumbers.map((item) =>
                        typeof item === 'string' ? (
                          <span key={item} className="px-2 text-xs font-bold text-slate-400">
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => handlePageChange(item)}
                            className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer shadow-xs ${
                              item === page
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}

                      <button
                        onClick={() => handlePageChange(page + 1)}
                        disabled={page >= totalPages}
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                        title="Next Page"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                    {hideApplied && hiddenAppliedOnView > 0 && (
                      <div className="text-xs text-slate-400 dark:text-slate-500">
                        {hiddenAppliedOnView} already-applied {hiddenAppliedOnView === 1 ? 'role' : 'roles'} hidden in this view
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* 5. Email Subscription & RSS / Discord Real-Time Digest Section */}
        <EmailSubscription apiUrl={API_URL} onOpenRss={() => setRssModalOpen(true)} />
      </main>

      {/* Floating Back-to-Top Button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-6 right-6 z-40 p-3 rounded-2xl bg-slate-900/90 dark:bg-blue-600 text-white shadow-lg hover:scale-105 transition-transform cursor-pointer border border-white/10"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      {/* RSS 2.0 Feed Modal */}
      <RssFeedModal
        isOpen={rssModalOpen}
        onClose={() => setRssModalOpen(false)}
        apiUrl={API_URL}
        filters={filters}
        searchQuery={searchQuery}
      />

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="font-bold text-slate-900 dark:text-white">Internship Aggregator</span>
            <span>• Built by students, for students. Zero fluff, real compensation.</span>
          </div>
          <div>
            <span>Scraped daily across Tech, Quant & AI • Powered by FastAPI & React</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
