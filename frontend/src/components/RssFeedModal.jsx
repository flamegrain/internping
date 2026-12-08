import React, { useState, useMemo } from 'react';
import { Rss, Copy, Check, ExternalLink, X, MessageSquare, Hash, Radio } from 'lucide-react';
import { UI_TEXT } from '../i18n';

const RssFeedModal = ({ isOpen, onClose, apiUrl, filters, searchQuery, lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const [useCurrentFilters, setUseCurrentFilters] = useState(true);
  const [copied, setCopied] = useState(false);

  const feedUrl = useMemo(() => {
    const baseOrigin =
      apiUrl && apiUrl.startsWith('http')
        ? apiUrl.replace(/\/$/, '')
        : `${typeof window !== 'undefined' ? window.location.origin : ''}${apiUrl || '/api'}`.replace(/\/$/, '');

    const baseRss = `${baseOrigin}/rss`;
    const sp = new URLSearchParams();
    if (lang === 'zh') sp.set('lang', 'zh');
    if (useCurrentFilters) {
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
    }

    const qs = sp.toString();
    return qs ? `${baseRss}?${qs}` : baseRss;
  }, [apiUrl, filters, searchQuery, useCurrentFilters, lang]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl bg-white dark:bg-[#1F1E1C] rounded-2xl shadow-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-between bg-[#FAF9F6] dark:bg-[#161514]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-700/10 text-orange-700 dark:text-orange-400 border border-orange-700/20 flex items-center justify-center">
              <Rss className="w-4.5 h-4.5" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-bold text-stone-900 dark:text-[#F5F3EE]">
                {t.rssModalTitle}
              </h4>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {t.rssModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 dark:hover:text-white hover:bg-[#F5F3EE] dark:hover:bg-[#282623] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {hasActiveFilters && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUseCurrentFilters(true)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  useCurrentFilters
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B]'
                }`}
              >
                {t.useActiveFilters}
              </button>
              <button
                type="button"
                onClick={() => setUseCurrentFilters(false)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  !useCurrentFilters
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B]'
                }`}
              >
                {t.allVerifiedPostings}
              </button>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-1.5">
              {t.rssUrlLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={feedUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-xs font-mono text-stone-700 dark:text-stone-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t.copiedShort : t.copyUrl}</span>
              </button>
              <a
                href={feedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] text-xs font-semibold transition-colors shrink-0"
              >
                <span>{t.openXml}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] mb-1">
                <MessageSquare className="w-3.5 h-3.5 text-stone-400" />
                <span>{t.discordBotTitle}</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                {lang === 'zh' ? (
                  <>
                    在服务器中添加 <strong>MonitoRSS</strong> 或 <strong>FeedCord</strong>，将上方地址粘贴至{' '}
                    <code className="px-1 bg-[#F5F3EE] dark:bg-[#282623] rounded">#internships</code> 频道即可自动推送。
                  </>
                ) : (
                  <>
                    Add <strong>MonitoRSS</strong> or <strong>FeedCord</strong> to your server and paste this URL into your{' '}
                    <code className="px-1 bg-[#F5F3EE] dark:bg-[#282623] rounded">#internships</code> channel.
                  </>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] mb-1">
                <Hash className="w-3.5 h-3.5 text-stone-400" />
                <span>{t.slackChannelTitle}</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                {lang === 'zh' ? (
                  <>
                    安装 Slack 官方 <strong>RSS</strong> 应用，在频道输入{' '}
                    <code className="px-1 bg-[#F5F3EE] dark:bg-[#282623] rounded">/feed subscribe &lt;url&gt;</code> 即可订阅。
                  </>
                ) : (
                  <>
                    Install Slack&apos;s built-in <strong>RSS</strong> app and run{' '}
                    <code className="px-1 bg-[#F5F3EE] dark:bg-[#282623] rounded">/feed subscribe &lt;url&gt;</code>.
                  </>
                )}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-[#F5F3EE] mb-1">
                <Radio className="w-3.5 h-3.5 text-stone-400" />
                <span>{t.rssReadersTitle}</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                {lang === 'zh' ? (
                  <>
                    开箱即用，兼容 <strong>Feedly</strong>、<strong>NetNewsWire</strong>、<strong>Inoreader</strong> 及苹果快捷指令。
                  </>
                ) : (
                  <>
                    Works out of the box with <strong>Feedly</strong>, <strong>NetNewsWire</strong>, <strong>Inoreader</strong>, or Apple Shortcuts.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RssFeedModal;
