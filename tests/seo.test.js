const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tm-seo-"));
process.env.DB_PATH = path.join(tmpRoot, "test.db");
process.env.UPLOAD_DIR = path.join(tmpRoot, "cvs");
process.env.SESSION_SECRET = "test-session-secret-techmunda";
process.env.NODE_ENV = "test";

const { createApp } = require("../app");
const db = require("../db");
const { DEFAULT_JOBS } = require("../lib/jobsCatalog");

const site = createApp({ serveStatic: true });
const api = createApp({ serveStatic: false }); // as on Vercel
const SITE = "https://www.techmunda.co.in";
const root = path.join(__dirname, "..");

test("robots.txt allows the site, hides admin and points to the sitemap", async () => {
  for (const app of [site, api]) {
    const res = await request(app).get("/robots.txt");
    assert.equal(res.status, 200);
    assert.match(res.headers["content-type"], /text\/plain/);
    assert.match(res.text, /^User-agent: \*$/m);
    assert.match(res.text, /^Disallow: \/admin$/m);
    assert.match(res.text, new RegExp(`^Sitemap: ${SITE}/sitemap.xml$`, "m"));
  }
});

test("sitemap lists the public pages and every open role", async () => {
  await db.ready;
  const res = await request(api).get("/sitemap.xml");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /xml/);
  const locs = [...res.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const p of ["/", "/careers", "/privacy"]) assert.ok(locs.includes(SITE + p), `has ${p}`);
  for (const job of DEFAULT_JOBS) assert.ok(locs.includes(`${SITE}/careers/${job.slug}`), `has ${job.slug}`);
  assert.equal(locs.length, 3 + DEFAULT_JOBS.length);
  assert.ok(!res.text.includes("/admin"), "admin pages are not listed");
});

test("unknown pages show the site's own 404 page", async () => {
  const res = await request(site).get("/no-such-page");
  assert.equal(res.status, 404);
  assert.match(res.text, /This page took a wrong turn/);
  assert.match(res.text, /name="robots" content="noindex"/);

  const apiRes = await request(api).get("/api/no-such-endpoint");
  assert.equal(apiRes.status, 404);
  assert.deepEqual(apiRes.body, { error: "Not found." });
});

test("public pages share with a full-address preview image and a canonical link", () => {
  const pages = {
    "index.html": `${SITE}/`,
    "privacy.html": `${SITE}/privacy`,
    "careers/index.html": `${SITE}/careers`,
    "careers/job.html": null, // canonical set per role by the page script
  };
  for (const [file, canonical] of Object.entries(pages)) {
    const html = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(html, new RegExp(`property="og:image" content="${SITE}/assets/logo.jpeg"`), `${file} og:image`);
    assert.match(html, /name="twitter:card"/, `${file} twitter card`);
    assert.ok(!/content="\/assets\//.test(html), `${file} has no relative share image`);
    if (canonical) assert.ok(html.includes(`rel="canonical" href="${canonical}"`), `${file} canonical`);
  }
  assert.ok(fs.existsSync(path.join(root, "assets/logo.jpeg")), "preview image exists");
});

test("homepage describes the company for search engines and AI assistants", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1, "one company details block");
  const data = JSON.parse(blocks[0][1]); // must be valid JSON
  const byType = Object.fromEntries(data["@graph"].map((n) => [n["@type"], n]));

  const org = byType.Organization;
  assert.equal(org.name, "TechMunda");
  assert.equal(org.url, `${SITE}/`);
  assert.equal(org.logo.url, `${SITE}/assets/logo.jpeg`);
  assert.ok(org.sameAs.includes("https://www.linkedin.com/company/techmunda/"));
  assert.ok(org.sameAs.includes("https://www.instagram.com/techmunda.in/"));
  assert.ok(org.sameAs.includes("https://www.crunchbase.com/organization/techmunda"));
  for (const url of org.sameAs) assert.match(url, /^https:\/\//);

  // The founder and website point back at the same company.
  assert.equal(org.founder["@id"], byType.Person["@id"]);
  assert.equal(byType.Person.worksFor["@id"], org["@id"]);
  assert.equal(byType.WebSite.publisher["@id"], org["@id"]);

  // Matches the visible page, so search engines trust it.
  const meta = html.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.ok(meta.length > 0);
  assert.ok(html.includes("Keshav Purohit"));
});
