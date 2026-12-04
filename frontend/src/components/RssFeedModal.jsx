import React, { useState, useMemo } from 'react';
import { Rss, Copy, Check, ExternalLink, X, MessageSquare, Hash, Radio } from 'lucide-react';

const RssFeedModal = ({ isOpen, onClose, apiUrl, filters, searchQuery }) => {
  const [useCurrentFilters, setUseCurrentFilters] = useState(true);
  const [copied, setCopied] = useState(false);

  const feedUrl = useMemo(() => {
    const baseOrigin =
      apiUrl && apiUrl.startsWith('http')
        ? apiUrl.replace(/\/$/, '')
        : `${typeof window !== 'undefined' ? window.location.origin : ''}${apiUrl || '/api'}`.replace(/\/$/, '');

    const baseRss = `${baseOrigin}/rss`;
    if (!useCurrentFilters) return baseRss;

    const sp = new URLSearchParams();
    if (searchQuery) sp.set('search', searchQuery);
    if (filters?.company) sp.set('company', filters.company);
    if (filters?.role_category) sp.set('role_category', filters.role_category);
    if (filters?.degree_level) sp.set('degree_level', filters.degree_level);
    if (filters?.skill) sp.set('skill', filters.skill);
    if (filters?.term) sp.set('term', filters.term);
    if (filters?.location) sp.set('location', filters.location);
    if (filters?.region) sp.set('region', filters.region);
    if (filters?.visa_status) sp.set('visa_status', filters.visa_status);
    if (filters?.exclude_restricted) sp.set('exclude_restricted', 'true');
    if (filters?.exclude_defense) sp.set('exclude_defense', 'true');
    if (filters?.h1b_history) sp.set('h1b_history', filters.h1b_history);
    if (filters?.min_hourly) sp.set('min_hourly', String(filters.min_hourly));
    else if (filters?.high_salary) sp.set('high_salary', 'true');
    if (filters?.source_type) sp.set('source_type', filters.source_type);
    if (filters?.job_type) sp.set('job_type', filters.job_type);

    const qs = sp.toString();
    return qs ? `${baseRss}?${qs}` : baseRss;
  }, [apiUrl, filters, searchQuery, useCurrentFilters]);

  if (!isOpen) return null;

  const hasActiveFilters = Boolean(
    searchQuery ||
      filters?.company ||
      filters?.role_category ||
      filters?.degree_level ||
      filters?.skill ||
      filters?.term ||
      filters?.location ||
      filters?.region ||
      filters?.visa_status ||
      filters?.exclude_restricted ||
      filters?.exclude_defense ||
      filters?.h1b_history ||
      filters?.min_hourly ||
      filters?.high_salary ||
      filters?.source_type ||
      filters?.job_type
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-HTTPS local preview
      const textarea = document.createElement('textarea');
      textarea.value = feedUrl;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800 flex items-center justify-center">
              <Rss className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-black text-slate-900 dark:text-white">
                Real-Time RSS 2.0 Feed (Discord / Slack / Reader)
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Catch rolling-basis drops the moment our daily sync & ATS radar discovers them
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Feed scope toggle */}
          {hasActiveFilters && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUseCurrentFilters(true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  useCurrentFilters
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                Use My Active Filters
              </button>
              <button
                type="button"
                onClick={() => setUseCurrentFilters(false)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  !useCurrentFilters
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                All Verified Postings
              </button>
            </div>
          )}

          {/* Feed URL box */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              RSS 2.0 XML Feed URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={feedUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied!' : 'Copy URL'}</span>
              </button>
              <a
                href={feedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold transition-colors shrink-0"
              >
                <span>Open XML</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Quick setup guides */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Discord Bot</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Add <strong>MonitoRSS</strong> or <strong>FeedCord</strong> to your server and paste this URL into your <code className="px-1 bg-slate-200 dark:bg-slate-700 rounded">#internships</code> channel.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-1">
                <Hash className="w-3.5 h-3.5" />
                <span>Slack Channel</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Install Slack's built-in <strong>RSS</strong> app and run <code className="px-1 bg-slate-200 dark:bg-slate-700 rounded">/feed subscribe &lt;url&gt;</code> in any channel.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="flex items-center gap-1.5 text-xs font-bold text-orange-600 dark:text-orange-400 mb-1">
                <Radio className="w-3.5 h-3.5" />
                <span>RSS Readers</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Works out of the box with <strong>Feedly</strong>, <strong>NetNewsWire</strong>, <strong>Inoreader</strong>, or Apple Shortcuts.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RssFeedModal;
