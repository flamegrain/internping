/**
 * InternPing (实习雷达) — Same-Origin Cloudflare Edge Logo Proxy
 *
 * Serves company logos from `https://internping.com/api/logo/<domain>`:
 *   - Eliminates direct browser calls to google.com / wikimedia.org / ui-avatars.com
 *     (which are blocked or time out on China 5G / restricted mobile networks).
 *   - Multiplexes over the same HTTP/3 TLS connection as internping.com.
 *   - Caches resolved logos for 30 days at Cloudflare Edge (`caches.default`) + browser.
 *   - Multi-source waterfall (Google FaviconV2 -> DuckDuckGo Icons -> apple-touch-icon -> favicon.ico)
 *     with binary header inspection to reject Google's 16x16 default grey globe placeholder.
 */

const LOGO_CACHE_VERSION = "v3";
const LOGO_HIT_TTL_SEC = 2592000; // 30 days
const LOGO_MISS_TTL_SEC = 86400; // 24 hours
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function buildMonogramSvg(domain) {
  const hostLabel = String(domain || "")
    .replace(/^www\./i, "")
    .split(".")[0]
    .replace(/[^a-z0-9]/gi, "");
  const initials = (hostLabel.slice(0, 2) || "?").toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="${initials}"><rect width="64" height="64" rx="14" fill="#F5F3EE"/><rect x="1" y="1" width="62" height="62" rx="13" fill="none" stroke="#E7E5E0" stroke-width="2"/><text x="32" y="34" text-anchor="middle" dominant-baseline="central" font-family="ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace" font-size="24" font-weight="700" fill="#57534E">${initials}</text></svg>`;
}

function isSafePublicDomain(domain) {
  if (!domain || domain.length > 120) return false;
  if (!DOMAIN_RE.test(domain)) return false;
  // Reject IPv4 literals and internal/reserved TLDs
  if (/^\d+(?:\.\d+)+$/.test(domain)) return false;
  if (
    domain.endsWith(".local") ||
    domain.endsWith(".internal") ||
    domain.endsWith(".localhost") ||
    domain.endsWith(".invalid") ||
    domain.endsWith(".test")
  ) {
    return false;
  }
  return true;
}

/**
 * Inspect raw image bytes to verify it is a real image (not an HTML error page)
 * and detect Google's 16x16 generic grey globe fallback.
 */
function inspectImageBytes(bytes, contentType) {
  if (!bytes || bytes.byteLength < 70) {
    return { valid: false, reason: "too_small" };
  }
  const ct = String(contentType || "").toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/json") || ct.includes("text/plain")) {
    return { valid: false, reason: "non_image_ct" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width/height at offset 16..24
  if (
    bytes.byteLength >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    // Google's default grey globe placeholder is 16x16 (and usually ~726 bytes)
    if (width <= 16 && height <= 16) {
      return { valid: false, reason: "tiny_png_16", width, height };
    }
    return { valid: true, mime: "image/png", width, height };
  }

  // ICO: 00 00 01 00
  if (
    bytes.byteLength >= 22 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    const count = bytes[4] | (bytes[5] << 8);
    let maxDim = 0;
    for (let i = 0; i < Math.min(count, 12); i++) {
      const off = 6 + i * 16;
      if (off + 2 > bytes.byteLength) break;
      const w = bytes[off] === 0 ? 256 : bytes[off];
      const h = bytes[off + 1] === 0 ? 256 : bytes[off + 1];
      maxDim = Math.max(maxDim, w, h);
    }
    if (count === 0) return { valid: false, reason: "empty_ico" };
    return { valid: true, mime: "image/x-icon", width: maxDim, height: maxDim };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, mime: "image/webp" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, mime: "image/jpeg" };
  }

  // GIF: GIF8
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { valid: true, mime: "image/gif" };
  }

  // SVG
  if (ct.includes("svg")) {
    const head = new TextDecoder().decode(bytes.subarray(0, 256)).trim().toLowerCase();
    if (head.includes("<svg")) {
      return { valid: true, mime: "image/svg+xml" };
    }
  }

  return { valid: false, reason: "unknown_format" };
}

async function fetchCandidate(url, timeoutMs, rejectTinyPng = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; InternPingLogoBot/1.0; +https://internping.com)",
        Accept: "image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5",
      },
    });
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    // Guard against unexpectedly huge files (> 512 KB)
    if (buf.byteLength > 512 * 1024) return null;
    const bytes = new Uint8Array(buf);
    const info = inspectImageBytes(bytes, resp.headers.get("Content-Type"));
    if (!info.valid) {
      if (!rejectTinyPng && info.reason === "tiny_png_16") {
        // Fallback source allowed only if caller explicitly permits 16x16
        return { bytes, mime: "image/png" };
      }
      return null;
    }
    return { bytes, mime: info.mime };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function handleLogoProxy(request, url, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawDomain = decodeURIComponent(url.pathname.replace(/^\/api\/logo\//, "")).trim().toLowerCase();
  if (!isSafePublicDomain(rawDomain)) {
    return new Response("Invalid domain", {
      status: 400,
      headers: {
        "Cache-Control": "public, max-age=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  }

  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request(`https://internping.com/api/logo/${rawDomain}?v=${LOGO_CACHE_VERSION}`, {
    method: "GET",
  });

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const headers = new Headers(cached.headers);
        headers.set("X-Logo-Cache", "HIT");
        if (request.method === "HEAD") {
          return new Response(null, { status: cached.status, headers });
        }
        return new Response(cached.body, { status: cached.status, headers });
      }
    } catch {
      // Proceed to upstream on cache read error
    }
  }

  // Upstream waterfall on Cloudflare's global backbone (never blocked by China 5G/GFW):
  // 1) Google FaviconV2 direct (skips www.google.com 302 redirect; rejects 16x16 default globe)
  // 2) DuckDuckGo Icon CDN (strong .ai/.org/.edu/.gov coverage, genuine 404 on miss)
  // 3) Company origin /apple-touch-icon.png (crisp high-res brand icon)
  // 4) Company origin /favicon.ico (last resort)
  const candidates = [
    {
      source: "gstatic",
      url: `https://t2.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${rawDomain}&size=128`,
      timeoutMs: 3200,
      rejectTinyPng: true,
    },
    {
      source: "ddg",
      url: `https://icons.duckduckgo.com/ip3/${rawDomain}.ico`,
      timeoutMs: 3200,
      rejectTinyPng: true,
    },
    {
      source: "apple-touch",
      url: `https://${rawDomain}/apple-touch-icon.png`,
      timeoutMs: 2500,
      rejectTinyPng: true,
    },
    {
      source: "origin-ico",
      url: `https://${rawDomain}/favicon.ico`,
      timeoutMs: 2200,
      rejectTinyPng: true,
    },
  ];

  let found = null;
  let foundSource = "none";
  for (const cand of candidates) {
    const res = await fetchCandidate(cand.url, cand.timeoutMs, cand.rejectTinyPng);
    if (res) {
      found = res;
      foundSource = cand.source;
      break;
    }
  }

  let outResp;
  if (found) {
    outResp = new Response(found.bytes, {
      status: 200,
      headers: {
        "Content-Type": found.mime,
        "Cache-Control": `public, max-age=${LOGO_HIT_TTL_SEC}, s-maxage=${LOGO_HIT_TTL_SEC}, immutable`,
        "Access-Control-Allow-Origin": "*",
        "X-Logo-Cache": "MISS",
        "X-Logo-Source": foundSource,
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } else {
    const svg = buildMonogramSvg(rawDomain);
    outResp = new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": `public, max-age=${LOGO_MISS_TTL_SEC}, s-maxage=${LOGO_MISS_TTL_SEC}`,
        "Access-Control-Allow-Origin": "*",
        "X-Logo-Cache": "MISS",
        "X-Logo-Source": "monogram",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  }

  if (cache) {
    const putPromise = cache.put(cacheKey, outResp.clone()).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
    else await putPromise;
  }

  if (request.method === "HEAD") {
    return new Response(null, { status: outResp.status, headers: outResp.headers });
  }
  return outResp;
}
