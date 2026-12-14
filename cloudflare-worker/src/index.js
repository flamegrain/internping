import coreWorker from "./core.js";
import { handleLogoProxy } from "./logo_proxy.js";
import { handleJobDetailPage } from "./job_pages.js";
import { handleCategoryPage, handleCompanyPage } from "./landing_pages.js";
import {
  handleEvents,
  handleAnalyticsSummary,
  recordRssConsumer,
  handlePublicDigest,
  injectDigestIntoSitemap,
} from "./growth.js";
import {
  withEdgeCache,
  tryFastApiResponse,
  handleOptimizedSitemap,
  isBotRequest,
  shouldRecordRssHit,
  invalidatePrecomputedMetadata,
} from "./d1_optimizer.js";

const EDGE_CACHED_API_TTLS = {
  "/sources": 600,
  "/data-quality/audit": 600,
  "/internships": 300,
  "/rss": 300,
  "/subscribe/preview": 300,
};

const SAMEORIGIN_IFRAME_PATHS = new Set(["/api/subscribe/preview", "/subscribe/preview"]);

function withSecurityHeaders(response, pathname) {
  if (!response || response.status === 101) return response;
  const allowSameOriginFrame = SAMEORIGIN_IFRAME_PATHS.has(pathname);
  const headers = new Headers(response.headers);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", allowSameOriginFrame ? "SAMEORIGIN" : "DENY");
  headers.set(
    "Content-Security-Policy",
    allowSameOriginFrame
      ? "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests"
      : "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests"
  );
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function routeRequest(request, env, ctx, url) {

    // Canonicalize www.internping.com -> https://internping.com
    if (url.hostname === "www.internping.com") {
      url.hostname = "internping.com";
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    // Normalize /index, /index/, /index.html in a single clean 301 (no double 307 chain)
    if (url.pathname === "/index" || url.pathname === "/index/") {
      const target = new URL("/", url.origin);
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }

    // Edge SSR Job Detail Pages (/jobs/:id and /job/:id -> 301)
    if (url.pathname.startsWith("/jobs/") || url.pathname.startsWith("/job/")) {
      return handleJobDetailPage(request, env, url, ctx);
    }

    // Edge SSR Category Landing Pages (/categories, /categories/:slug, /category/* -> 301)
    if (
      url.pathname === "/categories" ||
      url.pathname === "/category" ||
      url.pathname.startsWith("/categories/") ||
      url.pathname.startsWith("/category/")
    ) {
      return handleCategoryPage(request, env, url, ctx);
    }

    // Edge SSR Core Company Landing Pages (/companies, /companies/:slug, /company/* -> 301)
    if (
      url.pathname === "/companies" ||
      url.pathname === "/company" ||
      url.pathname.startsWith("/companies/") ||
      url.pathname.startsWith("/company/")
    ) {
      return handleCompanyPage(request, env, url, ctx);
    }

    if (
      (url.pathname === "/digest" || url.pathname === "/digest/" || url.pathname === "/digest/latest") &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return handlePublicDigest(request, env, url, ctx);
    }

    if (url.pathname === "/sitemap.xml" && (request.method === "GET" || request.method === "HEAD")) {
      const fastSitemap = await handleOptimizedSitemap(request, env, url, ctx);
      if (fastSitemap) return fastSitemap;
      return withEdgeCache(request, url, ctx, 1800, async () => {
        const baseResp = await coreWorker.fetch(request, env, ctx);
        return injectDigestIntoSitemap(baseResp);
      });
    }

    if ((url.pathname === "/api/events" || url.pathname === "/events") && request.method === "POST") {
      if (isBotRequest(request)) {
        return new Response(JSON.stringify({ status: "ignored_bot" }), {
          status: 202,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
      return handleEvents(request, env, url);
    }

    if (
      (url.pathname === "/api/analytics/summary" || url.pathname === "/analytics/summary") &&
      request.method === "GET"
    ) {
      return withEdgeCache(request, url, ctx, 60, () => handleAnalyticsSummary(request, env, url, ctx));
    }

    if ((url.pathname === "/api/rss" || url.pathname === "/rss") && request.method === "GET") {
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(
          shouldRecordRssHit(request, url).then((ok) => {
            if (ok) return recordRssConsumer(env.DB, request, url);
          })
        );
      }
    }

    if (url.pathname.startsWith("/api/logo/")) {
      return handleLogoProxy(request, url, ctx);
    }

    if (url.pathname.startsWith("/api/") || url.pathname === "/api") {
      if (request.method === "GET" || request.method === "HEAD") {
        const fastResp = await tryFastApiResponse(request, env, url, ctx);
        if (fastResp) return fastResp;

        const apiPath = url.pathname.replace(/^\/api(?=\/|$)/, "") || "/";
        let ttl = EDGE_CACHED_API_TTLS[apiPath] || 0;
        if (apiPath === "/internships" && url.searchParams.get("skill")) {
          ttl = 1800;
        }
        if (ttl > 0) {
          return withEdgeCache(
            request,
            url,
            ctx,
            ttl,
            () => {
              const reqForOrigin =
                request.method === "HEAD"
                  ? new Request(request.url, { method: "GET", headers: request.headers })
                  : request;
              return coreWorker.fetch(reqForOrigin, env, ctx);
            },
            {
              browserMaxAge: Math.min(180, ttl),
              swrSeconds: apiPath === "/internships" && url.searchParams.get("skill") ? 86400 : 3600,
            }
          );
        }
      }

      const reportMatch = url.pathname.match(/^\/api\/internships\/(\d+)\/report-closed$/);
      if (request.method === "POST" && reportMatch) {
        const resp = await coreWorker.fetch(request, env, ctx);
        if (resp.ok) {
          try {
            const cloned = await resp.clone().json();
            if (cloned?.closed_in_db) {
              const p = invalidatePrecomputedMetadata(env.DB, Number(reportMatch[1]));
              if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
              else await p;
            }
          } catch {
            // ignore parse error
          }
        }
        return resp;
      }
    }

    // Edge-cache public SSR homepage & filter/skill landing pages (/, /?skill=..., /?cat=..., etc.)
    if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      return withEdgeCache(request, url, ctx, 3600, () => coreWorker.fetch(request, env, ctx), {
        browserMaxAge: 60,
        swrSeconds: 86400,
        stripTrackingParams: true,
      });
    }

    return coreWorker.fetch(request, env, ctx);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const response = await routeRequest(request, env, ctx, url);
    return withSecurityHeaders(response, url.pathname);
  },
};
