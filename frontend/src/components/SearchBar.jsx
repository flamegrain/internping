import React, { useState, useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { UI_TEXT } from '../i18n';

const TRENDING_ACTIONS = [
  { id: 'ai_ml', label: { en: 'AI / ML', zh: 'AI / 机器学习' }, kind: 'filter', field: 'role_category', value: 'ai_ml' },
  { id: 'swe', label: { en: 'Software Engineer', zh: '软件工程' }, kind: 'filter', field: 'role_category', value: 'software_engineering' },
  { id: 'quant', label: { en: 'Quant', zh: '量化' }, kind: 'search', value: 'Quant' },
  { id: 'data', label: { en: 'Data Science', zh: '数据科学' }, kind: 'filter', field: 'role_category', value: 'data_analytics' },
  { id: 'react', label: { en: 'React / Frontend', zh: 'React / 前端' }, kind: 'filter', field: 'skill', value: 'React' },
  { id: 'security', label: { en: 'Security', zh: '信息安全' }, kind: 'search', value: 'Security' },
  { id: 'remote', label: { en: 'Remote', zh: '远程办公' }, kind: 'filter', field: 'location', value: 'Remote' },
  { id: 'nyc', label: { en: 'NYC Metro', zh: '纽约都会区' }, kind: 'filter', field: 'location', value: 'New York' },
  { id: 'bay', label: { en: 'SF Bay Area', zh: '旧金山湾区' }, kind: 'filter', field: 'location', value: 'San Francisco' },
];

const SearchBar = ({ onSearch, onFilterChange, filters = {}, value = '', lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const [query, setQuery] = useState(value);
  const [prevValue, setPrevValue] = useState(value);
  const inputRef = useRef(null);
  const debounceTimerRef = useRef(null);

  if (value !== prevValue) {
    setPrevValue(value);
    setQuery(value);
  }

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
    <div className="w-full max-w-7xl mx-auto mb-5">
      <form onSubmit={handleSubmit} className="relative mb-3">
        <div className="relative group flex items-center">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 group-focus-within:text-stone-700 dark:group-focus-within:text-stone-200 w-4 h-4 transition-colors pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            className="w-full pl-11 pr-36 py-3.5 rounded-2xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] focus:ring-2 focus:ring-orange-700/15 dark:focus:ring-orange-500/20 focus:border-stone-400 dark:focus:border-stone-500 transition-all outline-none text-stone-900 dark:text-[#F5F3EE] text-sm sm:text-base placeholder:text-stone-400 dark:placeholder:text-stone-500"
            placeholder={t.searchPlaceholder}
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
          />
          <div className="absolute right-2.5 flex items-center gap-1.5">
            {!query && (
              <kbd
                className="hidden sm:inline-flex items-center justify-center px-2 py-0.5 text-[11px] font-mono font-medium text-stone-400 dark:text-stone-500 bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] rounded-md pointer-events-none"
                title={t.pressSlashToSearch}
              >
                /
              </kbd>
            )}
            {query && (
              <button
                type="button"
                onClick={handleClear}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                title={t.clearSearch}
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="px-4 py-2 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              {t.searchBtn}
            </button>
          </div>
        </div>
      </form>

      {/* Restrained Trending Shortcuts */}
      <div className="flex flex-wrap items-center gap-1.5 px-0.5">
        <span className="text-[11px] font-semibold text-stone-400 dark:text-stone-500 uppercase tracking-wider shrink-0 mr-1">
          {t.trending}
        </span>
        {TRENDING_ACTIONS.map((item) => {
          const isActive = isTrendingActive(item);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleTrendingClick(item)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer border ${
                isActive
                  ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514] dark:border-[#F5F3EE]'
                  : 'bg-white dark:bg-[#1F1E1C] border-[#E7E5E0] dark:border-[#322F2B] text-stone-600 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-500 hover:text-stone-900 dark:hover:text-white'
              }`}
            >
              {item.label[lang] || item.label.en}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default SearchBar;
