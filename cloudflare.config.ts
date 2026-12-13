import { defineConfig } from "cf/config";

export default defineConfig({
  name: "internping",
  main: "./cloudflare-worker/src/index.js",
  compatibilityDate: "2026-12-08",
  observability: {
    enabled: true,
    traces: {
      enabled: true,
    },
  },
  assets: {
    directory: "./frontend/dist",
    binding: "ASSETS",
    htmlHandling: "none",
    notFoundHandling: "single-page-application",
    runWorkerFirst: [
      "/",
      "/index.html",
      "/index",
      "/index/",
      "/jobs/*",
      "/job/*",
      "/categories",
      "/categories/*",
      "/category",
      "/category/*",
      "/companies",
      "/companies/*",
      "/company",
      "/company/*",
      "/api/*",
      "/sitemap.xml",
      "/digest",
      "/digest/*",
    ],
  },
  d1Databases: [
    {
      binding: "DB",
      databaseName: "internping-db",
      databaseId: "80302f0f-c16c-4e4e-9f98-0ac5b335e3e1",
    },
  ],
});
