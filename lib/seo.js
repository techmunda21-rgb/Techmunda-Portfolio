// Search-engine files: robots.txt and sitemap.xml.
//
// PUBLIC_URL is the one address Google should index. It is fixed rather than
// taken from SITE_URL so the sitemap always matches the canonical links
// written into the pages.
const PUBLIC_URL = "https://www.techmunda.co.in";

const STATIC_PAGES = [
  { path: "/", changefreq: "monthly", priority: "1.0" },
  { path: "/careers", changefreq: "weekly", priority: "0.8" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
];

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value) {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

/** jobs: open, published roles ({ slug, published_at }) */
function buildSitemap(jobs = []) {
  const entries = [
    ...STATIC_PAGES,
    ...jobs.map((j) => ({
      path: `/careers/${encodeURIComponent(j.slug)}`,
      changefreq: "weekly",
      priority: "0.6",
      lastmod: isoDate(j.updated_at || j.published_at),
    })),
  ];
  const urls = entries
    .map((e) => [
      "  <url>",
      `    <loc>${xmlEscape(PUBLIC_URL + e.path)}</loc>`,
      e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
      `    <changefreq>${e.changefreq}</changefreq>`,
      `    <priority>${e.priority}</priority>`,
      "  </url>",
    ].filter(Boolean).join("\n"))
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function buildRobots() {
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    `Sitemap: ${PUBLIC_URL}/sitemap.xml`,
    "",
  ].join("\n");
}

module.exports = { PUBLIC_URL, buildSitemap, buildRobots };
