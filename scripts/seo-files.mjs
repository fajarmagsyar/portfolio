// Writes robots.txt and sitemap.xml into the static export, after `next build`.
//
// They cannot be app/robots.ts and app/sitemap.ts: a static export needs those routes marked
// `dynamic = "force-static"`, and the dev server (cacheComponents) refuses that setting. So the
// build writes them as plain files instead. Nothing is written for an ordinary build.
//
// The address matches src/site.ts: NEXT_PUBLIC_SITE_URL (default GitHub Pages) plus the base path.
// Note: crawlers read robots.txt only at the root of a domain, so under github.io/<repo>/ it
// is not looked at; the sitemap can still be submitted in Google Search Console.

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// the export is in out/, or in NEXT_DIST_DIR when a test build is given one (next.config.ts)
const dir = process.env.NEXT_DIST_DIR || "out";
if (process.env.STATIC_EXPORT !== "1" || !existsSync(join(dir, "index.html"))) process.exit(0);

const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fajarmagsyar.github.io") + (process.env.NEXT_PUBLIC_BASE_PATH ?? "");
// the export ends every page's address with a slash
const pages = [
  { path: "/", priority: "1.0" },
  { path: "/lite/", priority: "0.8" },
];

writeFileSync(join(dir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`);
writeFileSync(
  join(dir, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `  <url>\n    <loc>${site}${p.path}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`)
    .join("\n")}\n</urlset>\n`,
);
console.log(`robots.txt and sitemap.xml written for ${site}`);
