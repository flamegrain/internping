import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import InternshipCard from './components/InternshipCard';
import SearchBar from './components/SearchBar';
import LiveStatsBanner from './components/LiveStatsBanner';
import QuickFilterNav from './components/QuickFilterNav';
import EmailSubscription from './components/EmailSubscription';
import useDarkMode from './hooks/useDarkMode';
import { useJobTracker, getJobKey, exportJobsToCsv } from './hooks/useJobTracker';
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
  ArrowUpDown
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
const ITEMS_PER_PAGE = 24; // Increased from 12 to 24 for better student browsing

function getInitialUrlState() {
  if (typeof window === 'undefined') {
    return { q: '', page: 1, source: null, sort: 'latest', filters: {} };
  }
  const sp = new URLSearchParams(window.location.search);
  return {
    q: sp.get('q') || '',
    page: Math.max(1, parseInt(sp.get('page') || '1', 10) || 1),
    source: sp.get('source') || null,
    sort: sp.get('sort') || 'latest',
    filters: {
      location: sp.get('location') || '',
      visa_status: sp.get('visa') || '',
      role_category: sp.get('cat') || '',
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
  const [hideApplied, setHideApplied] = useState(false);
  const {
    savedList,
    appliedList,
    savedCount,
    appliedCount,
    isSaved,
    isApplied,
    getAppliedStage,
    toggleSave,
    toggleApplied,
    updateAppliedStage,
  } = useJobTracker();

  const [filters, setFilters] = useState({
    location: '',
    visa_status: '',
    role_category: '',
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

  // Fetch internships with all search and quick filters
  const fetchInternships = useCallback(async (query, pageNum, sourceId, currentFilters, currentSort) => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        offset: (pageNum - 1) * ITEMS_PER_PAGE,
        limit: ITEMS_PER_PAGE,
        sort_by: currentSort || 'latest',
      };
      if (query) params.search = query;
      if (sourceId) params.source = sourceId;
      if (currentFilters.source_type) params.source_type = currentFilters.source_type;
      if (currentFilters.location) params.location = currentFilters.location;
      if (currentFilters.visa_status) params.visa_status = currentFilters.visa_status;
      if (currentFilters.role_category) params.role_category = currentFilters.role_category;
      if (currentFilters.job_type) params.job_type = currentFilters.job_type;
      if (currentFilters.min_score) params.min_score = currentFilters.min_score;
      if (currentFilters.ai_only) params.ai_only = true;
      if (currentFilters.company_type) params.company_type = currentFilters.company_type;
      if (currentFilters.high_salary) params.high_salary = true;
      if (currentFilters.days) params.days = currentFilters.days;
      if (currentFilters.term) params.term = currentFilters.term;

      const response = await axios.get(`${API_URL}/internships`, { params });
      const { items, total } = response.data;

      setInternships(items || []);
      setTotal(total || 0);
    } catch (err) {
      console.error(err);
      setError('Unable to fetch internship data. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, []);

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
    if (filters.role_category) sp.set('cat', filters.role_category);
    if (filters.high_salary) sp.set('sal', '1');
    if (filters.source_type) sp.set('src_type', filters.source_type);
    if (filters.days) sp.set('days', String(filters.days));
    if (filters.term) sp.set('term', filters.term);
    if (filters.job_type) sp.set('job_type', filters.job_type);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);

    fetchInternships(searchQuery, page, selectedSource, filters, sortBy);
  }, [page, searchQuery, selectedSource, filters, sortBy, fetchInternships]);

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

  const totalPages = Math.ceil(total / ITEMS_PER_PAGE) || 1;
  const displayedInternships =
    trackerTab === 'saved'
      ? savedList
      : trackerTab === 'applied'
      ? appliedList
      : hideApplied
      ? internships.filter((item) => !isApplied(item))
      : internships;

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

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hidden md:flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 shadow-xs">
              <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
              2027 Internship Season
            </div>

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
            Real-time aggregator tracking verified Tech, Quant, and AI roles. Evidence-backed compensation and F-1 / CPT / OPT work auth details.
          </p>
        </div>

        {/* 1. Live Stats Banner with Animated Numbers */}
        <LiveStatsBanner stats={stats} loading={!stats} />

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
                  {/* Clean pure white tile for sharp logo contrast in both themes */}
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

        {/* 4. Quick Filter Navigation Bar */}
        <QuickFilterNav
          filters={filters}
          onFilterChange={handleFilterChange}
          onReset={handleResetFilters}
        />

        {/* Local Job Tracker Bar (Saved / Applied / Hide Applied) */}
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
            {trackerTab !== 'all' && displayedInternships.length > 0 && (
              <button
                type="button"
                onClick={() => exportJobsToCsv(displayedInternships, `internships-${trackerTab}.csv`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
                title="Export tracked roles to CSV (data is stored locally in this browser)"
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
                <span>{hideApplied ? 'Showing Unapplied Only' : 'Hide Applied'}</span>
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

        {/* Results Section */}
        {error ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="bg-rose-50 dark:bg-rose-950/40 p-3 rounded-full mb-4 border border-rose-200 dark:border-rose-900">
              <AlertCircle className="w-8 h-8 text-rose-500" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Unable to Load Postings</h3>
            <p className="text-slate-500 dark:text-slate-400 mt-1 max-w-md text-sm">{error}</p>
            <button
              onClick={() => fetchInternships(searchQuery, page, selectedSource, filters, sortBy)}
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
                    : 'No Matching Roles Found'}
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1 mb-4">
                  {trackerTab === 'all'
                    ? 'Try adjusting your keywords, expanding your location, or clearing filters.'
                    : 'Use the bookmark or Mark Applied buttons on any card to track your applications locally.'}
                </p>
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
              </div>
            ) : (
              <>
                {trackerTab === 'all' && (
                  <div className="mb-4 flex items-center justify-between text-xs sm:text-sm text-slate-500 dark:text-slate-400 px-1">
                    <div>
                      Showing{' '}
                      <span className="font-bold text-slate-900 dark:text-white">
                        {(page - 1) * ITEMS_PER_PAGE + 1}
                      </span>{' '}
                      -{' '}
                      <span className="font-bold text-slate-900 dark:text-white">
                        {Math.min(page * ITEMS_PER_PAGE, total)}
                      </span>{' '}
                      of <span className="font-extrabold text-blue-600 dark:text-blue-400">{total}</span> verified openings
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
                      onToggleSave={toggleSave}
                      onToggleApplied={toggleApplied}
                      onStageChange={updateAppliedStage}
                    />
                  ))}
                </div>

                {/* Pagination Controls */}
                {trackerTab === 'all' && (
                  <div className="mt-12 flex items-center justify-center gap-3">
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
                )}
              </>
            )}
          </>
        )}

        {/* 5. Email Subscription & Instant 20 Posts Digest Section */}
        <EmailSubscription apiUrl={API_URL} />
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span className="font-bold text-slate-900 dark:text-white">
              Internship Aggregator
            </span>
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
