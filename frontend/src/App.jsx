import React, { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import InternshipCard from './components/InternshipCard';
import SearchBar from './components/SearchBar';
import LiveStatsBanner from './components/LiveStatsBanner';
import QuickFilterNav from './components/QuickFilterNav';
import EmailSubscription from './components/EmailSubscription';
import RssFeedModal from './components/RssFeedModal';
import MarketInsightsPanel from './components/MarketInsightsPanel';
import useDarkMode from './hooks/useDarkMode';
import { useJobTracker, getJobKey, exportJobsToCsv, APPLICATION_STAGES } from './hooks/useJobTracker';
import {
  readStoredUserPrefs,
  writeStoredUserPrefs,
  useReportedClosed,
} from './hooks/useUserPreferences';
import {
  LayoutGrid,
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
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const ITEMS_PER_PAGE = 24;
const MAX_BACKFILL_PAGES = 3;

function getInitialUrlState() {
  const storedPrefs = readStoredUserPrefs();
  if (typeof window === 'undefined') {
    return {
      q: '',
      page: 1,
      source: null,
      sort: 'latest',
      filters: {
        degree_level: storedPrefs.degree_level,
        exclude_restricted: storedPrefs.exclude_restricted,
      },
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const hasUrlDegree = sp.has('degree');
  const hasUrlExclude = sp.has('no_citizen');

  return {
    q: sp.get('q') || '',
    page: Math.max(1, parseInt(sp.get('page') || '1', 10) || 1),
    source: sp.get('source') || null,
    sort: sp.get('sort') || 'latest',
    filters: {
      location: sp.get('location') || '',
      visa_status: sp.get('visa') || '',
      role_category: sp.get('cat') || '',
      degree_level: hasUrlDegree ? sp.get('degree') || '' : storedPrefs.degree_level,
      skill: sp.get('skill') || '',
      exclude_restricted: hasUrlExclude ? sp.get('no_citizen') === '1' : storedPrefs.exclude_restricted,
      job_type: sp.get('job_type') || '',
      min_score: null,
      ai_only: false,
      company_type: '',
      high_salary: sp.get('sal') === '1',
      source_type: sp.get('src_type') || '',
      days: sp.get('days') ? parseInt(sp.get('days'), 10) : null,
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
  const [searchQuery, setSearchQuery] = useState(initial.q);
  const [selectedSource, setSelectedSource] = useState(initial.source);
  const [sortBy, setSortBy] = useState(initial.sort);
  const [sources, setSources] = useState([]);
  const [stats, setStats] = useState(null);
  const [theme, toggleTheme] = useDarkMode();
  const [trackerTab, setTrackerTab] = useState('all'); // 'all' | 'saved' | 'applied'
  const [appliedStageFilter, setAppliedStageFilter] = useState('all');
  const [hideApplied, setHideApplied] = useState(false);
  const [backfilledCount, setBackfilledCount] = useState(0);
  const [rssModalOpen, setRssModalOpen] = useState(false);
  const [toast, setToast] = useState(null); // { type: 'success' | 'info' | 'error', text: string }
  const importInputRef = useRef(null);

  const {
    appliedMap,
    notesMap,
    savedList,
    appliedList,
    savedCount,
    appliedCount,
    isSaved,
    isApplied,
    getAppliedStage,
    getNote,
    updateNote,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
    exportBackupJson,
    importBackupJson,
  } = useJobTracker();

  const { reportedMap, markReportedClosed, isReportedClosed } = useReportedClosed();

  const appliedMapRef = useRef(appliedMap);
  const reportedMapRef = useRef(reportedMap);
  useEffect(() => {
    appliedMapRef.current = appliedMap;
  }, [appliedMap]);
  useEffect(() => {
    reportedMapRef.current = reportedMap;
  }, [reportedMap]);

  const [filters, setFilters] = useState({
    location: '',
    visa_status: '',
    role_category: '',
    degree_level: '',
    skill: '',
    exclude_restricted: false,
    job_type: '',
    min_score: null,
    ai_only: false,
    company_type: '',
    high_salary: false,
    source_type: '',
    days: null,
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

  // Persist user profile preferences (My Degree Level & International Mode) to localStorage
  useEffect(() => {
    writeStoredUserPrefs({
      degree_level: filters.degree_level,
      exclude_restricted: filters.exclude_restricted,
    });
  }, [filters.degree_level, filters.exclude_restricted]);

  // Fetch internships with optional Hide-Applied backfill so pages stay full
  const fetchInternships = useCallback(
    async (query, pageNum, sourceId, currentFilters, currentSort, shouldHideApplied) => {
      setLoading(true);
      setError(null);
      try {
        const buildParams = (offsetVal) => {
          const params = {
            offset: offsetVal,
            limit: ITEMS_PER_PAGE,
            sort_by: currentSort || 'latest',
          };
          if (query) params.search = query;
          if (sourceId) params.source = sourceId;
          if (currentFilters.source_type) params.source_type = currentFilters.source_type;
          if (currentFilters.location) params.location = currentFilters.location;
          if (currentFilters.visa_status) params.visa_status = currentFilters.visa_status;
          if (currentFilters.exclude_restricted) params.exclude_restricted = true;
          if (currentFilters.role_category) params.role_category = currentFilters.role_category;
          if (currentFilters.degree_level) params.degree_level = currentFilters.degree_level;
          if (currentFilters.skill) params.skill = currentFilters.skill;
          if (currentFilters.job_type) params.job_type = currentFilters.job_type;
          if (currentFilters.min_score) params.min_score = currentFilters.min_score;
          if (currentFilters.ai_only) params.ai_only = true;
          if (currentFilters.company_type) params.company_type = currentFilters.company_type;
          if (currentFilters.high_salary) params.high_salary = true;
          if (currentFilters.days) params.days = currentFilters.days;
          if (currentFilters.term) params.term = currentFilters.term;
          return params;
        };

        const baseOffset = (pageNum - 1) * ITEMS_PER_PAGE;
        const firstResp = await axios.get(`${API_URL}/internships`, { params: buildParams(baseOffset) });
        const totalCount = firstResp.data?.total || 0;
        let collected = firstResp.data?.items || [];
        let extraFetched = 0;

        // If Hide Applied is active and current page has holes, backfill from subsequent chunks
        if (shouldHideApplied && collected.length > 0) {
          const countVisible = (arr) =>
            arr.filter((it) => {
              const k = getJobKey(it);
              return !appliedMapRef.current[k] && !reportedMapRef.current[k];
            }).length;

          const seenKeys = new Set(collected.map((it) => getJobKey(it)));
          let nextOffset = baseOffset + ITEMS_PER_PAGE;
          let extraPages = 0;

          while (
            countVisible(collected) < ITEMS_PER_PAGE &&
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
            nextOffset += ITEMS_PER_PAGE;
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

  // Fetch stats for the live stats hero banner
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

  // Sync filters and search to URL query parameters + fetch data
  useEffect(() => {
    const sp = new URLSearchParams();
    if (searchQuery) sp.set('q', searchQuery);
    if (page > 1) sp.set('page', String(page));
    if (selectedSource) sp.set('source', selectedSource);
    if (sortBy && sortBy !== 'latest') sp.set('sort', sortBy);
    if (filters.location) sp.set('location', filters.location);
    if (filters.visa_status) sp.set('visa', filters.visa_status);
    if (filters.exclude_restricted) sp.set('no_citizen', '1');
    if (filters.role_category) sp.set('cat', filters.role_category);
    if (filters.degree_level) sp.set('degree', filters.degree_level);
    if (filters.skill) sp.set('skill', filters.skill);
    if (filters.high_salary) sp.set('sal', '1');
    if (filters.source_type) sp.set('src_type', filters.source_type);
    if (filters.days) sp.set('days', String(filters.days));
    if (filters.term) sp.set('term', filters.term);
    if (filters.job_type) sp.set('job_type', filters.job_type);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);

    fetchInternships(searchQuery, page, selectedSource, filters, sortBy, hideApplied);
  }, [page, searchQuery, selectedSource, filters, sortBy, hideApplied, fetchInternships]);

  // Load sources for company icons row
  useEffect(() => {
    const fetchSources = async () => {
      try {
        const response = await axios.get(`${API_URL}/sources`);
        setSources(response.data.filter((s) => s.enabled));
      } catch (err) {
        console.error('Failed to fetch sources', err);
      }
    };
    fetchSources();
  }, []);

  const handleSearch = (query) => {
    setSearchQuery(query);
    setPage(1);
  };

  const handleSourceSelect = (sourceId) => {
    setSelectedSource((prev) => (prev === sourceId ? null : sourceId));
    setPage(1);
  };

  const handleFilterChange = (newFilters) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters({
      location: '',
      visa_status: '',
      role_category: '',
      degree_level: '',
      skill: '',
      exclude_restricted: false,
      job_type: '',
      min_score: null,
      ai_only: false,
      company_type: '',
      high_salary: false,
      source_type: '',
      days: null,
      term: '',
    });
    setSelectedSource(null);
    setSearchQuery('');
    setSortBy('latest');
    setPage(1);
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= Math.ceil(total / ITEMS_PER_PAGE)) {
      setPage(newPage);
      window.scrollTo({ top: 380, behavior: 'smooth' });
    }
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
    });
    showToast(`Exported backup (${savedCount} saved, ${appliedCount} applied + preferences).`, 'success');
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

  const totalPages = Math.ceil(total / ITEMS_PER_PAGE) || 1;

  // Compute visible list & count of applied/closed roles hidden on the current view
  const nonClosedInternships = internships.filter((item) => !isReportedClosed(getJobKey(item)));
  const hiddenAppliedOnView = hideApplied
    ? nonClosedInternships.filter((item) => isApplied(item)).length
    : 0;
  const filteredAllTab = hideApplied
    ? nonClosedInternships.filter((item) => !isApplied(item)).slice(0, ITEMS_PER_PAGE)
    : nonClosedInternships;

  // Compute stage funnel counts & filtered applied list
  const appliedStageCounts = APPLICATION_STAGES.reduce((acc, st) => {
    acc[st] = appliedList.filter((item) => (item.stage || 'Applied') === st).length;
    return acc;
  }, {});
  const filteredAppliedList =
    appliedStageFilter === 'all'
      ? appliedList
      : appliedList.filter((item) => (item.stage || 'Applied') === appliedStageFilter);

  const displayedInternships =
    trackerTab === 'saved'
      ? savedList
      : trackerTab === 'applied'
      ? filteredAppliedList
      : filteredAllTab;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 transition-colors duration-300 flex flex-col font-sans">
      {/* Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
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

      {/* Main Container: Strictly aligned to unified max-w-5xl */}
      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-5 w-full">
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

        {/* Hero Title & Value Proposition (Compact) */}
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

        {/* 1. Live Stats Banner with Animated Numbers */}
        <LiveStatsBanner stats={stats} loading={!stats} />

        {/* 1b. Collapsible Season Market Insights Panel */}
        <MarketInsightsPanel
          apiUrl={API_URL}
          onSelectCompany={(companyName) => {
            setTrackerTab('all');
            handleSearch(companyName);
          }}
          onSelectSkill={(skillName) => {
            setTrackerTab('all');
            handleFilterChange({ skill: skillName });
          }}
        />

        {/* 2. Top Recruiting Companies Row (Compact) */}
        <div className="mb-4">
          <div className="text-center text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3">
            Top Recruiting Channels • Click to filter
          </div>
          <div className="flex items-center justify-start sm:justify-center gap-3 sm:gap-4 overflow-x-auto no-scrollbar py-2 px-1">
            {sources.map((source) => {
              const isSelected = selectedSource === source.id;
              return (
                <button
                  key={source.id}
                  onClick={() => handleSourceSelect(source.id)}
                  className={`flex flex-col items-center gap-1.5 group transition-all duration-200 cursor-pointer shrink-0 ${
                    isSelected ? 'scale-105 opacity-100' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <div
                    className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border-2 flex items-center justify-center p-2.5 shadow-xs transition-all ${
                      isSelected
                        ? 'border-blue-600 ring-4 ring-blue-500/20 shadow-md'
                        : 'border-slate-200 dark:border-slate-700 group-hover:border-blue-400 dark:group-hover:border-slate-500'
                    }`}
                  >
                    <img
                      src={source.logo_url}
                      alt={source.name}
                      className="max-w-full max-h-full object-contain transition-transform group-hover:scale-105"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src =
                          'https://ui-avatars.com/api/?name=' +
                          encodeURIComponent(source.name) +
                          '&background=6366f1&color=fff';
                      }}
                    />
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap transition-colors ${
                      isSelected ? 'text-blue-600 dark:text-blue-400 font-bold' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {source.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Search Bar with fully displayed hot keywords */}
        <SearchBar onSearch={handleSearch} value={searchQuery} />

        {/* 4. Quick Filter Navigation Bar (Degree Level + Persistent International Toggle) */}
        <QuickFilterNav
          filters={filters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
        />

        {/* Local Job Tracker Bar (Saved / Applied / Cross-Device JSON Backup / Hide Applied / Sort) */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setTrackerTab('all')}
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
              onClick={() => setTrackerTab('saved')}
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
              onClick={() => setTrackerTab('applied')}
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
            {/* Cross-Device JSON Backup & Restore (always accessible to restore on new device) */}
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
                title="Download JSON backup of Saved, Applied stages & preferences to transfer between devices"
              >
                <FileJson className="w-3.5 h-3.5" />
                <span>Backup JSON</span>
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
                onClick={() => exportJobsToCsv(displayedInternships, `internships-${trackerTab}.csv`, notesMap)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
                title="Export tracked roles & personal notes to CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}

            {trackerTab === 'all' && appliedCount > 0 && (
              <button
                type="button"
                onClick={() => setHideApplied((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  hideApplied
                    ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                    : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-700'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{hideApplied ? 'Unapplied Only' : 'Hide Applied'}</span>
              </button>
            )}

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

        {/* Applied Pipeline Funnel & Stage Filter Bar */}
        {trackerTab === 'applied' && appliedCount > 0 && (
          <div className="mb-5 p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs flex flex-wrap items-center gap-2">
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

        {/* Results Section */}
        {error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="bg-rose-50 dark:bg-rose-950/40 p-3 rounded-full mb-4 border border-rose-200 dark:border-rose-900">
              <AlertCircle className="w-8 h-8 text-rose-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Unable to Load Postings</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-1 max-w-md text-sm">{error}</p>
            <button
              onClick={() => fetchInternships(searchQuery, page, selectedSource, filters, sortBy, hideApplied)}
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
                    ? 'No Saved Roles Yet'
                    : trackerTab === 'applied'
                    ? 'No Applied Roles Yet'
                    : hideApplied && hiddenAppliedOnView > 0
                    ? `All ${hiddenAppliedOnView} Roles on This Page Are Applied`
                    : 'No Matching Roles Found'}
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1 mb-4">
                  {trackerTab === 'all'
                    ? hideApplied && hiddenAppliedOnView > 0
                      ? 'Great grind! Turn off Hide Applied or move to the next page to see more roles.'
                      : 'Try adjusting your degree level, keywords, or clearing filters.'
                    : 'Use the bookmark or Mark Applied buttons on any card to track your applications locally — or click Restore to import a JSON backup.'}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  {trackerTab === 'all' && hideApplied && hiddenAppliedOnView > 0 ? (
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
                          {(page - 1) * ITEMS_PER_PAGE + 1}
                        </span>{' '}
                        -{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {Math.min((page - 1) * ITEMS_PER_PAGE + displayedInternships.length, total)}
                        </span>{' '}
                        of <span className="font-extrabold text-blue-600 dark:text-blue-400">{total}</span> verified openings
                      </span>
                      {hideApplied && hiddenAppliedOnView > 0 && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                          Hidden {hiddenAppliedOnView} applied{backfilledCount > 0 ? ' • auto-filled' : ''}
                        </span>
                      )}
                    </div>
                    {totalPages > 1 && (
                      <div className="hidden sm:block font-medium">
                        Page {page} of {totalPages}
                      </div>
                    )}
                  </div>
                )}

                {/* Job Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {displayedInternships.map((internship) => (
                    <InternshipCard
                      key={getJobKey(internship)}
                      internship={internship}
                      isSaved={isSaved(internship)}
                      isApplied={isApplied(internship)}
                      appliedStage={getAppliedStage(internship)}
                      note={getNote(internship)}
                      onToggleSave={toggleSave}
                      onToggleApplied={toggleApplied}
                      onStageChange={updateAppliedStage}
                      onUpdateNote={updateNote}
                      onReportClosed={trackerTab === 'all' ? handleReportClosed : undefined}
                    />
                  ))}
                </div>

                {/* Pagination Controls */}
                {trackerTab === 'all' && (
                  <div className="mt-12 flex flex-col items-center gap-2">
                    <div className="flex items-center justify-center gap-3">
                      <button
                        onClick={() => handlePageChange(page - 1)}
                        disabled={page === 1}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                        title="Previous Page"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>

                      <span className="px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xs">
                        Page {page} of {totalPages}
                      </span>

                      <button
                        onClick={() => handlePageChange(page + 1)}
                        disabled={page >= totalPages}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                        title="Next Page"
                      >
                        <ChevronRight className="w-5 h-5" />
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
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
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
