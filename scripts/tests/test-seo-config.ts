import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_SITE_URL,
  DISALLOWED_CRAWL_PATHS,
  PUBLIC_SEO_ROUTES,
  getSiteUrl,
  isIndexingEnabled,
} from "../../src/lib/seo.ts";

export async function runSeoConfigTest() {
  console.log("🔍 Running Viscan Wall SEO & Metadata Guardrail Tests...");

  // 1. Site URL normalization & fallback
  assert.equal(getSiteUrl({}), DEFAULT_SITE_URL);
  assert.equal(
    getSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://viscanwall.studio402.de///" }),
    "https://viscanwall.studio402.de",
  );
  assert.equal(
    getSiteUrl({ NEXT_PUBLIC_SITE_URL: "not-a-valid-url" }),
    DEFAULT_SITE_URL,
  );
  console.log("  ✔ getSiteUrl() normalizes URLs and falls back cleanly");

  // 2. Production-only indexing gate
  assert.equal(isIndexingEnabled({}), false);
  assert.equal(isIndexingEnabled({ VERCEL_ENV: "development" }), false);
  assert.equal(isIndexingEnabled({ VERCEL_ENV: "preview" }), false);
  assert.equal(isIndexingEnabled({ VERCEL_ENV: "production" }), true);
  assert.equal(isIndexingEnabled({ ALLOW_INDEXING: "true" }), true);
  console.log("  ✔ isIndexingEnabled() blocks previews and allows production");

  // 3. Public sitemap routes never leak private/admin/API paths
  const publicPaths = PUBLIC_SEO_ROUTES.map((r) => r.path);
  assert.deepEqual(publicPaths, ["/", "/rally-rules", "/privacy", "/terms"]);
  for (const p of publicPaths) {
    assert.ok(!p.startsWith("/dev"), `Public route must not include /dev: ${p}`);
    assert.ok(!p.startsWith("/gallery"), `Public route must not include /gallery: ${p}`);
    assert.ok(!p.startsWith("/api"), `Public route must not include /api: ${p}`);
  }
  assert.deepEqual([...DISALLOWED_CRAWL_PATHS], ["/dev/", "/gallery", "/api/"]);
  console.log("  ✔ Public routes and disallowed crawl paths respect DPA/RBAC boundaries");

  // 4. Proxy matcher excludes SEO/crawler routes
  const proxySource = fs.readFileSync(
    path.resolve(process.cwd(), "src/proxy.ts"),
    "utf8",
  );
  const matcherMatch = proxySource.match(/matcher:\s*\[[\s\S]*?"([^"]+)"/);
  assert.ok(matcherMatch, "src/proxy.ts must export a matcher regex");
  const matcherRegex = new RegExp(`^${matcherMatch[1]}$`);

  for (const excluded of [
    "/robots.txt",
    "/sitemap.xml",
    "/manifest.webmanifest",
    "/opengraph-image",
    "/icon.svg",
    "/favicon.ico",
  ]) {
    assert.equal(
      matcherRegex.test(excluded),
      false,
      `proxy matcher should skip ${excluded}`,
    );
  }
  assert.equal(matcherRegex.test("/"), true, "proxy matcher must still match /");
  assert.equal(matcherRegex.test("/dev"), true, "proxy matcher must still match /dev");
  console.log("  ✔ src/proxy.ts matcher excludes crawler and metadata endpoints");

  // 5. Private routes explicitly declare noindex
  for (const privateFile of ["src/app/dev/layout.tsx", "src/app/gallery/page.tsx"]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), privateFile), "utf8");
    assert.ok(
      content.includes("index: false") && content.includes("follow: false"),
      `${privateFile} must explicitly declare noindex/nofollow`,
    );
  }
  console.log("  ✔ /dev and /gallery explicitly declare noindex/nofollow");

  console.log("✅ SEO & Metadata Guardrail Tests passed!\n");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  runSeoConfigTest().catch((err) => {
    console.error("❌ SEO test failed:", err);
    process.exit(1);
  });
}
