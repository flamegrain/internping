import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Flame } from 'lucide-react';

const TRENDING_ACTIONS = [
  { id: 'ai_ml', label: 'AI / Machine Learning', kind: 'filter', field: 'role_category', value: 'ai_ml' },
  { id: 'swe', label: 'Software Engineer', kind: 'filter', field: 'role_category', value: 'software_engineering' },
  { id: 'quant', label: 'Quant', kind: 'search', value: 'Quant' },
  { id: 'data', label: 'Data Science', kind: 'filter', field: 'role_category', value: 'data_analytics' },
  { id: 'react', label: 'React / Frontend', kind: 'filter', field: 'skill', value: 'React' },
  { id: 'security', label: 'Security', kind: 'search', value: 'Security' },
  { id: 'remote', label: 'Remote (WFH)', kind: 'filter', field: 'location', value: 'Remote' },
  { id: 'nyc', label: 'NYC Metro', kind: 'filter', field: 'location', value: 'New York' },
  { id: 'bay', label: 'SF Bay Area', kind: 'filter', field: 'location', value: 'San Francisco' },
];

const SearchBar = ({ onSearch, onFilterChange, filters = {}, value = '' }) => {
  const [query, setQuery] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  const inputRef = useRef(null);
  const debounceTimerRef = useRef(null);

  // Sync draft input cleanly when external value changes (e.g. Reset Filters or clicking a company)
  if (value !== prevValue) {
    setPrevValue(value);
    setQuery(value);
  }

  // Global "/" keyboard shortcut to focus search bar
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const handleInputChange = (nextVal) => {
    setQuery(nextVal);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      onSearch(nextVal.trim());
    }, 300);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    onSearch(query.trim());
  };

  const handleClear = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setQuery('');
    onSearch('');
  };

  const isTrendingActive = (item) => {
    if (item.kind === 'search') {
      return value.trim().toLowerCase() === item.value.toLowerCase();
    }
    return String(filters?.[item.field] || '').toLowerCase() === item.value.toLowerCase();
  };

  const handleTrendingClick = (item) => {
    const active = isTrendingActive(item);
    if (item.kind === 'search') {
      const next = active ? '' : item.value;
      setQuery(next);
      onSearch(next);
      return;
    }
    if (onFilterChange) {
      onFilterChange({ [item.field]: active ? '' : item.value });
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto mb-6">
      {/* Search Input Box */}
      <form onSubmit={handleSubmit} className="relative mb-3">
        <div className="relative group flex items-center">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-500 w-5 h-5 transition-colors pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            className="w-full pl-12 pr-36 py-3.5 sm:py-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/30 focus:border-blue-500 dark:focus:border-blue-500 transition-all outline-none text-slate-800 dark:text-white text-base sm:text-lg placeholder:text-slate-400 dark:placeholder:text-slate-500"
            placeholder="Search roles, tech stack, companies, or cities... (e.g. Citadel, PyTorch, NYC)"
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
          />
          <div className="absolute right-3 flex items-center gap-1.5">
            {!query && (
              <kbd
                className="hidden sm:inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-mono font-bold text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md pointer-events-none"
                title="Press / to search"
              >
                /
              </kbd>
            )}
            {query && (
              <button
                type="button"
                onClick={handleClear}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all hover:shadow cursor-pointer"
            >
              Search
            </button>
          </div>
        </div>
      </form>

      {/* Semantic Trending Shortcuts (Guaranteed high recall, zero dead queries) */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1 px-1">
        <div className="flex items-center gap-1 text-xs font-bold text-slate-400 dark:text-slate-500 shrink-0 uppercase tracking-wider pr-1">
          <Flame className="w-4 h-4 text-amber-500 fill-amber-500" />
          <span>Trending:</span>
        </div>
        {TRENDING_ACTIONS.map((item) => {
          const isActive = isTrendingActive(item);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTrendingClick(item)}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl transition-all cursor-pointer border ${
                isActive
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-400 dark:hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-slate-700/80 shadow-xs'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default SearchBar;
