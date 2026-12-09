import React, { useState } from 'react';
import axios from 'axios';
import { Mail, Send, CheckCircle2, AlertCircle, Eye, X, Bell, Rss, ExternalLink } from 'lucide-react';
import { UI_TEXT } from '../i18n';

const EmailSubscription = ({ apiUrl, onOpenRss, onTrackEvent, lang = 'en' }) => {
  const t = UI_TEXT[lang] || UI_TEXT.en;
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [status, setStatus] = useState(null);
  const [showPreview, setShowPreview] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      setStatus('error');
      setMessage(t.invalidEmailMsg);
      return;
    }

    setLoading(true);
    setStatus(null);
    setMessage(null);

    try {
      const response = await axios.post(`${apiUrl}/subscribe`, { email });
      setStatus('success');
      setMessage(
        lang === 'zh'
          ? t.subscribeSuccessFallback(email)
          : response.data.message || t.subscribeSuccessFallback(email)
      );
      setEmail('');
      if (onTrackEvent) {
        onTrackEvent('subscribe_submit', { label: 'homepage_card' });
      }
    } catch (err) {
      console.error(err);
      setStatus('error');
      setMessage(err.response?.data?.detail || t.subscribeErrorFallback);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto my-12">
      <div className="rounded-2xl bg-white dark:bg-[#1F1E1C] border border-[#E7E5E0] dark:border-[#322F2B] p-6 sm:p-8 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F5F3EE] dark:bg-[#282623] border border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-center text-orange-700 dark:text-orange-400 shrink-0 mt-0.5">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-0.5">
                {t.weeklyRadarEyebrow}
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-stone-900 dark:text-[#F5F3EE] tracking-tight">
                {t.weeklyDigestTitle}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-center">
            {onOpenRss && (
              <button
                type="button"
                onClick={onOpenRss}
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 dark:hover:border-stone-500 text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] px-3 py-2 rounded-xl transition-colors cursor-pointer"
              >
                <Rss className="w-3.5 h-3.5 text-orange-700 dark:text-orange-400" />
                <span>{t.rssDiscordFeed}</span>
              </button>
            )}
            <a
              href={lang === 'zh' ? '/digest/latest?lang=zh' : '/digest/latest'}
              onClick={() => onTrackEvent && onTrackEvent('digest_open', { label: 'public_page_btn' })}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 dark:hover:border-stone-500 text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] px-3 py-2 rounded-xl transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-stone-400" />
              <span>{t.publicDigestLink}</span>
            </a>
            <button
              type="button"
              onClick={() => {
                setShowPreview(true);
                if (onTrackEvent) onTrackEvent('digest_open', { label: 'preview_modal' });
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#FAF9F6] dark:bg-[#161514] hover:border-stone-400 dark:hover:border-stone-500 text-stone-700 dark:text-stone-200 border border-[#E7E5E0] dark:border-[#322F2B] px-3 py-2 rounded-xl transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-stone-400" />
              <span>{t.previewDigest}</span>
            </button>
          </div>
        </div>

        <p className="text-sm text-stone-600 dark:text-stone-400 max-w-2xl mb-5 leading-relaxed">
          {t.digestDescPrefix}
          <strong className="text-stone-900 dark:text-[#F5F3EE] font-semibold">{t.digestDescBold}</strong>
          {t.digestDescSuffix}
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 w-4 h-4 pointer-events-none" />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t.emailPlaceholder}
              className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#FAF9F6] dark:bg-[#161514] border border-[#E7E5E0] dark:border-[#322F2B] text-stone-900 dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-700/15 focus:border-stone-400 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-orange-700 hover:bg-orange-800 dark:bg-orange-600 dark:hover:bg-orange-500 text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0 text-sm"
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>{t.sending}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{t.subscribe}</span>
              </>
            )}
          </button>
        </form>

        {message && (
          <div
            className={`mt-4 p-3 rounded-xl text-xs sm:text-sm flex items-start gap-2 border ${
              status === 'success'
                ? 'bg-[#FAF9F6] dark:bg-[#161514] text-emerald-800 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-[#FAF9F6] dark:bg-[#161514] text-red-800 dark:text-red-400 border-red-200 dark:border-red-900/60'
            }`}
          >
            {status === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 font-medium">{message}</div>
          </div>
        )}
      </div>

      {/* Modal: Preview Email Template */}
      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#1F1E1C] rounded-2xl shadow-2xl border border-[#E7E5E0] dark:border-[#322F2B] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E7E5E0] dark:border-[#322F2B] flex items-center justify-between bg-[#FAF9F6] dark:bg-[#161514]">
              <div className="flex items-center gap-2">
                <Mail className="w-4.5 h-4.5 text-orange-700 dark:text-orange-400" />
                <h4 className="text-sm sm:text-base font-bold text-stone-900 dark:text-[#F5F3EE]">
                  {t.previewModalTitle}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 dark:hover:text-white hover:bg-[#F5F3EE] dark:hover:bg-[#282623] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-[#FAF9F6] dark:bg-[#161514]">
              <iframe
                src={`${apiUrl}/subscribe/preview?lang=${lang}`}
                title={t.previewModalTitle}
                className="w-full h-[600px] rounded-xl border border-[#E7E5E0] dark:border-[#322F2B] bg-white"
              />
            </div>

            <div className="px-6 py-3 border-t border-[#E7E5E0] dark:border-[#322F2B] bg-white dark:bg-[#1F1E1C] flex items-center justify-between gap-3">
              <a
                href={lang === 'zh' ? '/digest/latest?lang=zh' : '/digest/latest'}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 dark:text-orange-400 hover:underline"
              >
                <span>{t.openPublicDigest}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="px-4 py-2 bg-[#F5F3EE] hover:bg-stone-200 dark:bg-[#282623] dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                {t.closePreview}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmailSubscription;
