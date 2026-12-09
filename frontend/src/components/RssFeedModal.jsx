import React, { useState, useMemo, useEffect } from 'react';
import {
  Rss,
  Copy,
  Check,
  ExternalLink,
  X,
  MessageSquare,
  Hash,
  Radio,
  Sparkles,
  ShieldCheck,
  Cpu,
  MapPin,
  GraduationCap,
} from 'lucide-react';
import { UI_TEXT } from '../i18n';

const QUICK_RECIPES = [
  {
    id: 'f1_swe',
    icon: ShieldCheck,
    enTitle: 'F-1 Friendly SWE (US)',
    zhTitle: '北美 F-1 友好 SWE',
    enDesc: 'US Software Eng · hides citizen & defense locks',
    zhDesc: '美国软件工程 · 自动隐藏限美籍与国防岗',
    params: {
      role_category: 'software_engineering',
      region: 'us',
      exclude_restricted: 'true',
      exclude_defense: 'true',
    },
  },
  {
    id: 'ai_50',
    icon: Cpu,
    enTitle: 'AI / ML ($50+/hr)',
    zhTitle: '高薪 AI / ML ($50+/时)',
    enDesc: 'Verified AI & ML roles disclosing $50+/hr pay',
    zhDesc: '披露时薪 $50+ 的 AI 与机器学习核验岗',
    params: {
      role_category: 'ai_ml',
      min_hourly: '50',
    },
  },
  {
    id: 'canada_coop',
    icon: MapPin,
    enTitle: 'Canada Tech & Co-op',
    zhTitle: '加拿大科技与 Co-op',
    enDesc: 'Toronto, Waterloo, Vancouver & Montreal',
    zhDesc: '覆盖多伦多、滑铁卢、温哥华与蒙特利尔',
    params: {
      region: 'canada',
    },
  },
  {
    id: 'phd_research',
    icon: GraduationCap,
    enTitle: 'PhD & Research Labs',
    zhTitle: '博士与前沿科研',
    enDesc: 'PhD-eligible AI, Systems & Applied Science',
    zhDesc: '面向博士生的 AI、系统与应用科学实验室岗',
    params: {
      degree_level: 'phd',
    },
  },
];

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  }
}

const RssFeedModal = ({ isOpen, onClose, apiUrl, filters, searchQuery, onTrackEvent, lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;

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

  // mode: 'active' | 'all' | recipe.id
  const [selectedMode, setSelectedMode] = useState(hasActiveFilters ? 'active' : 'f1_swe');
  const [feedLang, setFeedLang] = useState(lang);
  const [guideTab, setGuideTab] = useState('discord'); // 'discord' | 'slack' | 'readers'
  const [copied, setCopied] = useState(false);
  const [copiedSlack, setCopiedSlack] = useState(false);
  const [copiedPitch, setCopiedPitch] = useState(false);

  useEffect(() => {
    setFeedLang(lang);
  }, [lang]);

  useEffect(() => {
    if (isOpen) {
      setSelectedMode(hasActiveFilters ? 'active' : 'f1_swe');
    }
  }, [isOpen, hasActiveFilters]);

  const activeRecipe = useMemo(
    () => QUICK_RECIPES.find((r) => r.id === selectedMode) || null,
    [selectedMode]
  );

  const feedUrl = useMemo(() => {
    const baseOrigin =
      apiUrl && apiUrl.startsWith('http')
        ? apiUrl.replace(/\/$/, '')
        : `${typeof window !== 'undefined' ? window.location.origin : ''}${apiUrl || '/api'}`.replace(/\/$/, '');

    const baseRss = `${baseOrigin}/rss`;
    const sp = new URLSearchParams();
    if (feedLang === 'zh') sp.set('lang', 'zh');

    if (activeRecipe) {
      Object.entries(activeRecipe.params).forEach(([k, v]) => sp.set(k, String(v)));
    } else if (selectedMode === 'active' && hasActiveFilters) {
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
  }, [apiUrl, filters, searchQuery, selectedMode, activeRecipe, hasActiveFilters, feedLang]);

  if (!isOpen) return null;

  const slackCommand = `/feed subscribe ${feedUrl}`;
  const recipeLabel = activeRecipe
    ? feedLang === 'zh'
      ? activeRecipe.zhTitle
      : activeRecipe.enTitle
    : selectedMode === 'active'
    ? feedLang === 'zh'
      ? '自定义筛选'
      : 'Custom Filters'
    : feedLang === 'zh'
    ? '全部北美核验实习'
    : 'All Verified North America Internships';

  const discordPitchText =
    lang === 'zh'
      ? `推荐一个免费无广告的北美实习实时 RSS 源（InternPing 实习雷达 · ${recipeLabel}），直连企业官方 ATS 且每日核验死链，可直接用 MonitoRSS 接入群里的 #internship-alerts 频道：\n${feedUrl}\n网页版：https://internping.com/?lang=zh`
      : `Hey mods! Found a free, zero-ad live RSS feed for verified North America tech internships (InternPing · ${recipeLabel} — direct ATS links, pay & visa quotes). Works in 60s with MonitoRSS/FeedCord for #internship-alerts:\n${feedUrl}\nWeb radar: https://internping.com`;

  const handleCopyFeed = async () => {
    await copyText(feedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    if (onTrackEvent) {
      onTrackEvent('rss_copy', { label: `${selectedMode}:${feedLang}` });
    }
  };

  const handleCopySlack = async () => {
    await copyText(slackCommand);
    setCopiedSlack(true);
    setTimeout(() => setCopiedSlack(false), 2000);
    if (onTrackEvent) {
      onTrackEvent('rss_copy', { label: `slack:${selectedMode}:${feedLang}` });
    }
  };

  const handleCopyPitch = async () => {
    await copyText(discordPitchText);
    setCopiedPitch(true);
    setTimeout(() => setCopiedPitch(false), 2000);
    if (onTrackEvent) {
      onTrackEvent('rss_copy', { label: `discord_pitch:${selectedMode}:${feedLang}` });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#1F1E1C] rounded-2xl shadow-2xl border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-between bg-[#FAF9F6] dark:bg-[#161514] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-700/10 text-orange-700 dark:text-orange-400 border border-orange-700/20 flex items-center justify-center shrink-0">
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

        {/* Scrollable Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Quick Community Recipes (4 one-click presets) */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                <Sparkles className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400" />
                <span>{t.quickRecipesLabel}</span>
              </div>

              {/* Feed Language Toggle */}
              <div className="inline-flex items-center gap-1.5 text-[11px]">
                <span className="text-stone-400 dark:text-stone-500 font-medium">{t.rssFeedLangLabel}:</span>
                <div className="inline-flex rounded-lg bg-[#F5F3EE] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] p-0.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => setFeedLang('en')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      feedLang === 'en'
                        ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedLang('zh')}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      feedLang === 'zh'
                        ? 'bg-stone-900 text-[#FAF9F6] dark:bg-[#F5F3EE] dark:text-[#161514]'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    中文
                  </button>
                </div>
              </div>
            </div>

            {/* Source Mode Pills: Active Filters / All Verified */}
            <div className="flex items-center gap-2 flex-wrap mb-2.5">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => setSelectedMode('active')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    selectedMode === 'active'
                      ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                      : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400'
                  }`}
                >
                  {t.useActiveFilters}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedMode('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  selectedMode === 'all'
                    ? 'bg-stone-900 text-[#FAF9F6] border-stone-900 dark:bg-[#F5F3EE] dark:text-[#161514]'
                    : 'bg-[#FAF9F6] dark:bg-[#161514] text-stone-600 dark:text-stone-300 border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400'
                }`}
              >
                {t.allVerifiedPostings}
              </button>
            </div>

            {/* 2x2 Quick Recipe Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_RECIPES.map((recipe) => {
                const Icon = recipe.icon;
                const isSelected = selectedMode === recipe.id;
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => setSelectedMode(recipe.id)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#FFF7ED]/70 dark:bg-orange-950/25 border-orange-700/50 dark:border-orange-500/60'
                        : 'bg-[#FAF9F6] dark:bg-[#161514] border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 dark:hover:border-stone-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-900 dark:text-[#F5F3EE]">
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSelected ? 'text-orange-700 dark:text-orange-400' : 'text-stone-400'
                          }`}
                        />
                        <span>{lang === 'zh' ? recipe.zhTitle : recipe.enTitle}</span>
                      </span>
                      {isSelected && (
                        <span className="w-1.5 h-1.5 rounded-full bg-orange-700 dark:bg-orange-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">
                      {lang === 'zh' ? recipe.zhDesc : recipe.enDesc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Generated RSS URL */}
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
                onClick={handleCopyFeed}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? t.copiedShort : t.copyUrl}</span>
              </button>
              <a
                href={feedUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackEvent && onTrackEvent('rss_open', { label: `xml:${selectedMode}:${feedLang}` })}
                className="inline-flex items-center justify-center gap-1 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] text-xs font-semibold transition-colors shrink-0"
              >
                <span>{t.openXml}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Interactive 1-Minute Setup Guide Tabs */}
          <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] overflow-hidden">
            <div className="flex border-b border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] px-2 pt-2 gap-1">
              {[
                { id: 'discord', icon: MessageSquare, label: t.discordBotTitle },
                { id: 'slack', icon: Hash, label: t.slackChannelTitle },
                { id: 'readers', icon: Radio, label: t.rssReadersTitle },
              ].map((tab) => {
                const TabIcon = tab.icon;
                const active = guideTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGuideTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-orange-700 dark:border-orange-500 text-stone-900 dark:text-[#F5F3EE] bg-[#FAF9F6] dark:bg-[#161514]'
                        : 'border-transparent text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:hover:text-stone-200'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
              {guideTab === 'discord' && (
                <div className="space-y-3">
                  <ol className="space-y-2 list-decimal list-inside">
                    {lang === 'zh' ? (
                      <>
                        <li>
                          在你的学校 CS / 求职 Discord 服务器中添加免费的 <strong>MonitoRSS</strong>（monitorss.xyz）或{' '}
                          <strong>FeedCord</strong> 机器人。
                        </li>
                        <li>
                          选择推送频道（例如 <code className="px-1.5 py-0.5 rounded bg-[#F5F3EE] dark:bg-[#282623] text-stone-800 dark:text-stone-200">#internship-alerts</code>），粘贴上方生成的 RSS 地址。
                        </li>
                        <li>
                          建议将刷新频率设为 <strong>15–30 分钟</strong>——每条推送自带官方直投链接、披露时薪、学历与 JD 签证结论。
                        </li>
                      </>
                    ) : (
                      <>
                        <li>
                          Invite the free <strong>MonitoRSS</strong> (monitorss.xyz) or <strong>FeedCord</strong> bot to your CS club or study group Discord server.
                        </li>
                        <li>
                          Pick a channel (e.g. <code className="px-1.5 py-0.5 rounded bg-[#F5F3EE] dark:bg-[#282623] text-stone-800 dark:text-stone-200">#internship-alerts</code>) and paste the RSS URL above.
                        </li>
                        <li>
                          Set refresh to <strong>15–30 min</strong> — every alert includes direct ATS links, disclosed pay, degree target, and verbatim visa status.
                        </li>
                      </>
                    )}
                  </ol>
                  <div className="pt-1 flex items-center justify-between gap-2 flex-wrap border-t border-[#E7E5E0] dark:border-[#322F2B]">
                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      {lang === 'zh'
                        ? '不是管理员？一键复制推荐话术发给群主：'
                        : 'Not a server mod? Share this ready-to-paste note with your server admin:'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyPitch}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] hover:border-stone-400 text-stone-700 dark:text-stone-200 transition-colors cursor-pointer"
                    >
                      {copiedPitch ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPitch ? t.copiedDiscordPitch : t.copyDiscordPitch}</span>
                    </button>
                  </div>
                </div>
              )}

              {guideTab === 'slack' && (
                <div className="space-y-2.5">
                  <p>
                    {lang === 'zh' ? (
                      <>
                        先在 Slack 工作区安装官方 <strong>RSS</strong> 应用，然后在任意频道粘贴并发送以下命令：
                      </>
                    ) : (
                      <>
                        Install Slack&apos;s official <strong>RSS</strong> app in your workspace, then paste this command into your target channel:
                      </>
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] text-[11px] font-mono text-stone-800 dark:text-stone-200 overflow-x-auto whitespace-nowrap">
                      {slackCommand}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySlack}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-stone-900 dark:bg-[#F5F3EE] text-[#FAF9F6] dark:text-[#161514] text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      {copiedSlack ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSlack ? t.copiedShort : t.copySlackCmd}</span>
                    </button>
                  </div>
                </div>
              )}

              {guideTab === 'readers' && (
                <p>
                  {lang === 'zh' ? (
                    <>
                      本地址为标准 <strong>RSS 2.0 XML</strong>，开箱兼容 <strong>Feedly</strong>、<strong>NetNewsWire</strong>、<strong>Inoreader</strong>、<strong>Follow</strong> 以及 iOS 快捷指令（可配合自动化每天早 9 点推送新岗通知）。
                    </>
                  ) : (
                    <>
                      Standard <strong>RSS 2.0 XML</strong> compatible out of the box with <strong>Feedly</strong>, <strong>NetNewsWire</strong>, <strong>Inoreader</strong>, <strong>Readwise Reader</strong>, and Apple Shortcuts automations.
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RssFeedModal;
