// Privacy-first, zero-cookie UTM attribution & key-event tracker for InternPing.
// Captures UTM params synchronously before SPA history.replaceState mutates the URL.

const ATTRIBUTION_KEY = 'internping_attribution_v1';
const LANDING_SENT_KEY = 'internping_landing_sent_v1';

function sanitizeText(val, maxLen = 80) {
  return String(val || '')
    .replace(/[\r\n\t<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function readExternalReferrerHost() {
  if (typeof document === 'undefined' || !document.referrer) return '';
  try {
    const refUrl = new URL(document.referrer);
    if (typeof window !== 'undefined' && refUrl.hostname === window.location.hostname) {
      return '';
    }
    return sanitizeText(refUrl.hostname.toLowerCase(), 80);
  } catch {
    return '';
  }
}

export function captureAttribution() {
  if (typeof window === 'undefined') return {};
  let stored = {};
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') stored = parsed;
    }
  } catch {
    // ignore storage errors
  }

  const sp = new URLSearchParams(window.location.search);
  const incoming = {
    utm_source: sanitizeText(sp.get('utm_source'), 64),
    utm_medium: sanitizeText(sp.get('utm_medium'), 64),
    utm_campaign: sanitizeText(sp.get('utm_campaign'), 80),
    utm_content: sanitizeText(sp.get('utm_content'), 80),
    referrer_host: readExternalReferrerHost(),
  };

  const hasIncomingUtm = Boolean(
    incoming.utm_source || incoming.utm_medium || incoming.utm_campaign || incoming.utm_content
  );

  const merged = {
    utm_source: hasIncomingUtm ? incoming.utm_source : stored.utm_source || '',
    utm_medium: hasIncomingUtm ? incoming.utm_medium : stored.utm_medium || '',
    utm_campaign: hasIncomingUtm ? incoming.utm_campaign : stored.utm_campaign || '',
    utm_content: hasIncomingUtm ? incoming.utm_content : stored.utm_content || '',
    referrer_host: incoming.referrer_host || stored.referrer_host || '',
  };

  try {
    window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
  return merged;
}

// Capture immediately on module load before any history.replaceState runs
let cachedAttribution = typeof window !== 'undefined' ? captureAttribution() : {};

export function getAttribution() {
  if (typeof window === 'undefined') return {};
  if (!cachedAttribution || Object.keys(cachedAttribution).length === 0) {
    cachedAttribution = captureAttribution();
  }
  return cachedAttribution;
}

function resolveEventsEndpoint(apiUrl) {
  const base =
    apiUrl && apiUrl.startsWith('http')
      ? apiUrl.replace(/\/$/, '')
      : `${typeof window !== 'undefined' ? window.location.origin : ''}${apiUrl || '/api'}`.replace(/\/$/, '');
  return `${base}/events`;
}

export function trackEvent(apiUrl, eventName, payload = {}) {
  if (typeof window === 'undefined' || !eventName) return;
  const attr = getAttribution();
  const body = {
    event_name: sanitizeText(eventName, 40),
    internship_id: typeof payload.internship_id === 'number' ? payload.internship_id : null,
    company: sanitizeText(payload.company, 80) || null,
    label: sanitizeText(payload.label, 120) || null,
    page_path: sanitizeText(payload.page_path || window.location.pathname, 120),
    lang: sanitizeText(payload.lang, 10) || null,
    utm_source: attr.utm_source || null,
    utm_medium: attr.utm_medium || null,
    utm_campaign: attr.utm_campaign || null,
    utm_content: attr.utm_content || null,
    referrer_host: attr.referrer_host || null,
  };

  const endpoint = resolveEventsEndpoint(apiUrl);
  const serialized = JSON.stringify(body);

  // Forward custom events to Google Analytics 4 (gtag.js) when configured
  try {
    if (typeof window.gtag === 'function' && body.event_name !== 'page_landing') {
      window.gtag('event', body.event_name, {
        company: body.company || undefined,
        internship_id: body.internship_id ?? undefined,
        event_label: body.label || undefined,
        language: body.lang || undefined,
        page_path: body.page_path || undefined,
      });
    }
  } catch {
    // non-fatal
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([serialized], { type: 'application/json' });
      const sent = navigator.sendBeacon(endpoint, blob);
      if (sent) return;
    }
  } catch {
    // fallback to keepalive fetch
  }

  try {
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: serialized,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // never interrupt UX
  }
}

export function trackLandingOnce(apiUrl, lang = 'en') {
  if (typeof window === 'undefined') return;
  try {
    if (window.sessionStorage.getItem(LANDING_SENT_KEY)) return;
    window.sessionStorage.setItem(LANDING_SENT_KEY, '1');
  } catch {
    // ignore
  }
  const attr = getAttribution();
  const label = attr.utm_source
    ? `utm:${attr.utm_source}`
    : attr.referrer_host
    ? `ref:${attr.referrer_host}`
    : 'direct';
  trackEvent(apiUrl, 'page_landing', {
    lang,
    label,
    page_path: window.location.pathname,
  });
}
