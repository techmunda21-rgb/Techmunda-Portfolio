const path = require("path");
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { addInquiry, listInquiries, ready } = require("./db");
const { ensureUploadDir } = require("./lib/storage");
const { requireAdmin } = require("./lib/auth");
const { isEmailConfigured, notifyNewInquiry } = require("./lib/email");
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

  app.post("/api/inquiries", (req, res) => {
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
    } = req.body || {};

    if (!name || !email) {
      return res.status(400).json({ error: "Name and email are required." });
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
  }

  return app;
}

module.exports = { createApp };
