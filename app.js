const path = require("path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { addInquiry, listInquiries, ready } = require("./db");
const { ensureUploadDir } = require("./lib/storage");
const { requireAdmin } = require("./lib/auth");
const { isEmailConfigured, notifyNewInquiry } = require("./lib/email");
const config = require("./lib/config");
const { rateLimit, getClientIp } = require("./lib/rateLimit");
const { botReason, linkError } = require("./lib/spam");
const { buildSitemap, buildRobots } = require("./lib/seo");
const db = require("./db");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Longest value each contact field may hold.
const INQUIRY_LIMITS = {
  name: 120, email: 200, phone: 40, company: 160, service: 120, project: 160,
  type: 60, projectType: 120, budget: 120, timeline: 120, topic: 160,
  preferredTime: 120, message: 5000, description: 5000,
};

const contactLimiter = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_CONTACT,
  keyFn: (req) => `contact:${getClientIp(req)}`,
});

function inquiryFieldError(body) {
  for (const [field, max] of Object.entries(INQUIRY_LIMITS)) {
    const value = body[field];
    if (value == null || value === "") continue;
    if (typeof value !== "string") return "Please check the form and try again.";
    if (value.length > max) return `Your ${field === "message" || field === "description" ? "message" : field} is too long.`;
  }
  if (/[\r\n]/.test(body.name) || /[\r\n]/.test(body.email)) {
    return "Please check your name and email.";
  }
  if (!EMAIL_RE.test(String(body.email).trim())) return "Please enter a valid email address.";
  return null;
}
const careersRoutes = require("./routes/careers");
const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");

function createApp({ serveStatic = true } = {}) {
  ensureUploadDir();
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get("/api/health", async (_req, res) => {
    try {
      await ready;
      res.json({ status: "ok" });
    } catch {
      res.status(500).json({ status: "error" });
    }
  });

  app.post("/api/inquiries", contactLimiter, (req, res) => {
    const body = req.body || {};

    // Bots get an ordinary success reply, but nothing is saved or emailed.
    const bot = botReason({ honeypot: body.website, formElapsed: body.form_elapsed });
    if (bot) {
      console.warn("Contact form spam dropped:", bot);
      return res.status(201).json({ message: "Inquiry received.", emailed: false });
    }

    const {
      name,
      email,
      phone,
      company,
      service,
      project,
      message,
      type,
      projectType,
      budget,
      timeline,
      topic,
      preferredTime,
      description,
    } = body;

    if (!name || !email) {
      return res.status(400).json({ error: "Name and email are required." });
    }
    const fieldErr = inquiryFieldError(body) || linkError([message, description, project, company]);
    if (fieldErr) {
      return res.status(400).json({ error: fieldErr });
    }
    if (!type && !project && !description && !message) {
      return res.status(400).json({
        error: "Project details or message is required.",
      });
    }
    if (type === "free_consultation" && !message) {
      return res.status(400).json({
        error: "Please describe your challenge or goal.",
      });
    }
    if (type === "project_discussion" && !description) {
      return res.status(400).json({
        error: "Project description is required.",
      });
    }

    addInquiry(
      {
        name,
        email,
        phone,
        company,
        service,
        project,
        message,
        type,
        projectType,
        budget,
        timeline,
        topic,
        preferredTime,
        description,
      },
      async (err, result) => {
        if (err) console.error("Error saving inquiry");

        // Email is the durable record on serverless hosts, so send it even if
        // the (temporary) database save failed, and finish before responding.
        let emailed = false;
        if (isEmailConfigured()) {
          const sent = await notifyNewInquiry({ name, email, phone, company, service, project, message, description });
          emailed = sent.ok;
          if (!sent.ok) console.error("Inquiry notification email failed:", sent.reason);
        }

        if (err && !emailed) {
          return res.status(500).json({ error: "Failed to save inquiry." });
        }
        return res.status(201).json({
          message: "Inquiry received.",
          id: result?.id,
          created_at: result?.created_at,
          emailed,
        });
      }
    );
  });

  // Inquiries contain visitors' personal details: admins only.
  app.get("/api/inquiries", requireAdmin, (req, res) => {
    listInquiries((err, rows) => {
      if (err) {
        console.error("Error fetching inquiries");
        return res.status(500).json({ error: "Failed to fetch inquiries." });
      }
      res.json(rows);
    });
  });

  app.use("/api/careers", careersRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/admin", adminRoutes);

  // Unknown API addresses answer in JSON, not with Express's HTML page.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  // For search engines. Served by this app on Vercel too (see vercel.json).
  app.get("/robots.txt", (_req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(buildRobots());
  });
  app.get("/sitemap.xml", async (_req, res) => {
    let jobs = [];
    try {
      await db.ready;
      jobs = (await db.listPublishedJobs()).filter((j) => db.isJobOpen(j));
    } catch {
      console.error("sitemap: could not load jobs");
    }
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(buildSitemap(jobs));
  });

  // Never serve private CV uploads as static files
  app.use("/uploads", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  if (serveStatic) {
    const root = __dirname;
    app.get("/careers", (_req, res) => {
      res.sendFile(path.join(root, "careers", "index.html"));
    });
    app.get("/careers/", (_req, res) => {
      res.sendFile(path.join(root, "careers", "index.html"));
    });
    app.get("/careers/:slug", (req, res, next) => {
      if (req.params.slug.includes(".")) return next();
      res.sendFile(path.join(root, "careers", "job.html"));
    });
    app.get("/privacy", (_req, res) => {
      res.sendFile(path.join(root, "privacy.html"));
    });
    app.get("/admin/login", (_req, res) => {
      res.sendFile(path.join(root, "admin", "login.html"));
    });
    app.get("/admin/hiring", (_req, res) => {
      res.sendFile(path.join(root, "admin", "hiring.html"));
    });
    app.get("/admin/hiring/preview/:id", (_req, res) => {
      res.sendFile(path.join(root, "admin", "preview.html"));
    });

    // Serve only public files. Never expose the project root: it holds the
    // SQLite database, server source and private data files.
    const staticOpts = { dotfiles: "deny", index: false };
    app.use("/assets", express.static(path.join(root, "assets"), staticOpts));
    app.use("/careers", express.static(path.join(root, "careers"), staticOpts));
    app.use("/admin", express.static(path.join(root, "admin"), staticOpts));
    const publicFiles = ["index.html", "privacy.html", "script.js", "styles.css"];
    app.get(["/", ...publicFiles.map((f) => `/${f}`)], (req, res) => {
      const file = req.path === "/" ? "index.html" : req.path.slice(1);
      res.sendFile(path.join(root, file));
    });

    // Anything else gets the site's own "page not found" page.
    // (On Vercel, 404.html at the project root does the same job.)
    app.use((_req, res) => {
      res.status(404).sendFile(path.join(root, "404.html"));
    });
  }

  return app;
}

module.exports = { createApp };
