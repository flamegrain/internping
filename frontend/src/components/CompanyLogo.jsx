import React, { useEffect, useMemo, useState } from 'react';

// In-memory cache of resolved logo URLs across re-renders, pagination, and repeated company rows.
// Values: 'loaded' | 'error'
const LOGO_STATUS_CACHE = new Map();

// Curated Warm Editorial monogram palette (low-saturation archival tints matching #FAF9F6 / #1F1E1C)
const MONOGRAM_TONES = [
  'bg-[#F3EFE8] text-[#57534E] dark:bg-[#2A2825] dark:text-[#D6D3CD]',
  'bg-[#FDF2EC] text-[#9A3412] dark:bg-[#2F211B] dark:text-[#FDBA74]',
  'bg-[#EEF3F0] text-[#2F5241] dark:bg-[#1E2A24] dark:text-[#86EFAC]',
  'bg-[#EFF2F6] text-[#334155] dark:bg-[#202630] dark:text-[#CBD5E1]',
  'bg-[#F7F1E3] text-[#78531A] dark:bg-[#2C261B] dark:text-[#FCD34D]',
  'bg-[#F4EEF2] text-[#6B3A54] dark:bg-[#2B2127] dark:text-[#F0ABFC]',
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getCompanyInitials(company) {
  const cleaned = String(company || '')
    .replace(/\b(?:inc|llc|ltd|corp|corporation|company|co|group|holdings|technologies|technology|systems|solutions|services|labs|international)\b\.?/gi, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const single = words[0] || String(company || '?').replace(/[^a-zA-Z0-9]/g, '');
  if (!single) return '?';
  return single.slice(0, 2).toUpperCase();
}

/**
 * Normalizes any legacy third-party favicon/wikimedia URL into our fast same-origin
 * Cloudflare Edge proxy (`/api/logo/<domain>`) so the browser NEVER connects to
 * google.com, wikimedia.org, or ui-avatars.com (which stall/blank on China 5G).
 */
export function normalizeLogoUrl(rawUrl, company) {
  const raw = String(rawUrl || '').trim();
  if (raw.startsWith('/api/logo/')) {
    return raw;
  }
  if (raw.startsWith('https://internping.com/api/logo/')) {
    return raw.slice('https://internping.com'.length);
  }
  // Rewrite legacy Google s2/favicons URLs on the fly
  const googleMatch = raw.match(/[?&]domain=([a-z0-9.-]+\.[a-z]{2,})/i);
  if (googleMatch) {
    return `/api/logo/${googleMatch[1].toLowerCase()}`;
  }
  // Avoid external Wikimedia / ui-avatars requests completely
  if (raw.includes('wikimedia.org') || raw.includes('ui-avatars.com') || !raw) {
    const compSlug = String(company || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (compSlug === 'morganstanley') return '/api/logo/morganstanley.com';
    if (compSlug === 'goldmansachs') return '/api/logo/goldmansachs.com';
    if (compSlug === 'microsoft') return '/api/logo/microsoft.com';
    if (compSlug === 'apple') return '/api/logo/apple.com';
    if (compSlug === 'amazon') return '/api/logo/amazon.com';
    if (compSlug === 'meta') return '/api/logo/meta.com';
    if (compSlug === 'google') return '/api/logo/google.com';
    return null;
  }
  return raw;
}

const SIZE_STYLES = {
  sm: {
    box: 'w-7 h-7 rounded-lg p-1',
    text: 'text-[10px]',
    px: 20,
  },
  md: {
    box: 'w-9 h-9 rounded-xl p-1.5',
    text: 'text-xs',
    px: 24,
  },
  lg: {
    box: 'w-13 h-13 sm:w-14 sm:h-14 rounded-xl p-2.5',
    text: 'text-sm',
    px: 36,
  },
};

export function CompanyLogo({
  company,
  logoUrl,
  size = 'sm',
  eager = false,
  className = '',
  imgClassName = '',
  children = null,
}) {
  const src = useMemo(() => normalizeLogoUrl(logoUrl, company), [logoUrl, company]);
  const cachedStatus = src ? LOGO_STATUS_CACHE.get(src) : 'error';

  const [status, setStatus] = useState(() => {
    if (!src) return 'error';
    return cachedStatus || 'loading';
  });

  useEffect(() => {
    if (!src) {
      setStatus('error');
      return;
    }
    const cached = LOGO_STATUS_CACHE.get(src);
    setStatus(cached || 'loading');
  }, [src]);

  const initials = useMemo(() => getCompanyInitials(company), [company]);
  const toneClass = useMemo(
    () => MONOGRAM_TONES[hashString(String(company || '')) % MONOGRAM_TONES.length],
    [company]
  );

  const cfg = SIZE_STYLES[size] || SIZE_STYLES.sm;
  const isLoaded = status === 'loaded';
  const showImage = Boolean(src) && status !== 'error';

  return (
    <div
      className={`relative flex items-center justify-center shrink-0 border transition-colors duration-150 ${cfg.box} ${
        isLoaded
          ? 'bg-white border-[#E7E5E0] dark:border-[#322F2B]'
          : `${toneClass} border-[#E7E5E0] dark:border-[#322F2B]`
      } ${className}`}
    >
      {/* Instant Warm Editorial Monogram (visible at t=0ms on 5G — never a blank white box) */}
      {!isLoaded && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-center font-semibold tracking-tight select-none leading-none font-mono ${cfg.text}`}
        >
          {initials}
        </span>
      )}

      {showImage && (
        <img
          src={src}
          alt={company || 'Company logo'}
          width={cfg.px}
          height={cfg.px}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : 'auto'}
          onLoad={(e) => {
            const img = e.currentTarget;
            // Guard against 16x16 generic placeholder icons slipping through
            if (img.naturalWidth > 0 && img.naturalWidth <= 16 && img.naturalHeight <= 16) {
              LOGO_STATUS_CACHE.set(src, 'error');
              setStatus('error');
              return;
            }
            LOGO_STATUS_CACHE.set(src, 'loaded');
            setStatus('loaded');
          }}
          onError={() => {
            LOGO_STATUS_CACHE.set(src, 'error');
            setStatus('error');
          }}
          className={`w-full h-full object-contain transition-opacity duration-150 ${
            isLoaded ? 'opacity-100' : 'opacity-0'
          } ${imgClassName}`}
        />
      )}

      {children}
    </div>
  );
}
