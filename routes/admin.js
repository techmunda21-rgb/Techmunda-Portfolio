const express = require("express");
const path = require("path");
const { requireAdmin } = require("../lib/auth");
const { validateJobPayload, CANDIDATE_STATUSES } = require("../lib/validate");
const { absoluteCvPath, deleteCvFile } = require("../lib/storage");
const { isEmailConfigured } = require("../lib/email");
const config = require("../lib/config");
const db = require("../db");

const router = express.Router();

router.use(requireAdmin);

router.get("/meta", async (_req, res) => {
  res.json({
    emailConfigured: isEmailConfigured(),
    candidateStatuses: CANDIDATE_STATUSES,
    retentionDays: config.CANDIDATE_RETENTION_DAYS,
  });
});

router.get("/jobs", async (req, res) => {
  try {
    await db.ready;
    const jobs = await db.listJobsAdmin({
      status: req.query.status || undefined,
      q: req.query.q || undefined,
    });
    res.json({ jobs });
  } catch {
    res.status(500).json({ error: "Failed to list jobs." });
  }
});

router.post("/jobs", async (req, res) => {
  try {
    await db.ready;
    const { ok, errors, data } = validateJobPayload(req.body || {});
    if (!ok) return res.status(400).json({ error: errors[0], errors });
    if (!data.status) data.status = "draft";
    const job = await db.createJob(data, req.admin);
    res.status(201).json({ job });
  } catch (err) {
    console.error("create job error");
    res.status(500).json({ error: "Failed to create job." });
  }
});

router.get("/jobs/:id", async (req, res) => {
  try {
    await db.ready;
    const job = await db.getJobById(req.params.id);
    if (!job) return res.status(404).json({ error: "Job not found." });
    res.json({ job });
  } catch {
    res.status(500).json({ error: "Failed to load job." });
  }
});

router.patch("/jobs/:id", async (req, res) => {
  try {
    await db.ready;
    const existing = await db.getJobById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Job not found." });
    const { ok, errors, data } = validateJobPayload(
      { ...existing, ...req.body },
      { partial: true }
    );
    if (!ok) return res.status(400).json({ error: errors[0], errors });
    const job = await db.updateJob(req.params.id, { ...existing, ...data }, req.admin);
    res.json({ job });
  } catch {
    res.status(500).json({ error: "Failed to update job." });
  }
});

router.post("/jobs/:id/status", async (req, res) => {
  try {
    await db.ready;
    const status = req.body?.status;
    const allowed = ["draft", "published", "paused", "closed", "archived"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }
    const existing = await db.getJobById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Job not found." });
    if (status === "published") {
      if (!existing.title || !existing.work_mode || !existing.employment_type) {
        return res.status(400).json({ error: "Complete required fields before publishing." });
      }
      if (!existing.description && !existing.short_description) {
        return res.status(400).json({
          error: "Add a description before publishing.",
        });
      }
    }
    const job = await db.updateJob(req.params.id, { status }, req.admin);
    res.json({ job });
  } catch {
    res.status(500).json({ error: "Failed to update status." });
  }
});

router.get("/applications", async (req, res) => {
  try {
    await db.ready;
    const applications = await db.listApplications({
      jobId: req.query.jobId || undefined,
      status: req.query.status || undefined,
      q: req.query.q || undefined,
      department: req.query.department || undefined,
    });
    res.json({
      applications,
      emailConfigured: isEmailConfigured(),
    });
  } catch {
    res.status(500).json({ error: "Failed to list applications." });
  }
});

router.get("/applications/export", async (req, res) => {
  try {
    await db.ready;
    const applications = await db.listApplications({
      jobId: req.query.jobId || undefined,
      status: req.query.status || undefined,
      q: req.query.q || undefined,
    });
    // Never expose private CV paths/URLs
    const rows = applications.map((a) => ({
      id: a.id,
      job_title: a.job_title,
      full_name: a.full_name,
      email: a.email,
      phone: `${a.phone_country_code} ${a.phone}`,
      current_location: a.current_location,
      years_experience: a.years_experience,
      portfolio_url: a.portfolio_url,
      status: a.status,
      created_at: a.created_at,
    }));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="techmunda-candidates.csv"'
    );
    const header = Object.keys(rows[0] || {
      id: "",
      job_title: "",
      full_name: "",
      email: "",
      phone: "",
      current_location: "",
      years_experience: "",
      portfolio_url: "",
      status: "",
      created_at: "",
    });
    const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [header.join(",")].concat(
      rows.map((r) => header.map((h) => escape(r[h])).join(","))
    );
    res.send(lines.join("\n"));
  } catch {
    res.status(500).json({ error: "Failed to export." });
  }
});

router.get("/applications/:id", async (req, res) => {
  try {
    await db.ready;
    const application = await db.getApplicationById(req.params.id);
    if (!application) return res.status(404).json({ error: "Not found." });
    const history = await db.listStatusHistory(application.id);
    const notes = await db.listInternalNotes(application.id);
    const safe = { ...application };
    delete safe.cv_stored_name;
    delete safe.ip_hash;
    delete safe.submission_fingerprint;
    res.json({
      application: {
        ...safe,
        has_cv: Boolean(application.cv_stored_name),
        cv_download_url: `/api/admin/applications/${application.id}/cv`,
      },
      history,
      notes,
      emailConfigured: isEmailConfigured(),
    });
  } catch {
    res.status(500).json({ error: "Failed to load application." });
  }
});

router.get("/applications/:id/cv", async (req, res) => {
  try {
    await db.ready;
    const application = await db.getApplicationById(req.params.id);
    if (!application || !application.cv_stored_name) {
      return res.status(404).json({ error: "CV not found." });
    }
    const full = absoluteCvPath(application.cv_stored_name);
    res.download(full, application.cv_original_name || path.basename(full));
  } catch {
    res.status(500).json({ error: "Failed to download CV." });
  }
});

router.post("/applications/:id/status", async (req, res) => {
  try {
    await db.ready;
    const toStatus = req.body?.status;
    if (!CANDIDATE_STATUSES.includes(toStatus)) {
      return res.status(400).json({ error: "Invalid candidate status." });
    }
    const application = await db.updateApplicationStatus(
      req.params.id,
      toStatus,
      req.admin,
      req.body?.note || null
    );
    if (!application) return res.status(404).json({ error: "Not found." });
    res.json({ application });
  } catch {
    res.status(500).json({ error: "Failed to update status." });
  }
});

router.post("/applications/:id/notes", async (req, res) => {
  try {
    await db.ready;
    const body = String(req.body?.body || "").trim();
    if (!body || body.length > 5000) {
      return res.status(400).json({ error: "Note body is required." });
    }
    const app = await db.getApplicationById(req.params.id);
    if (!app) return res.status(404).json({ error: "Not found." });
    const note = await db.addInternalNote(req.params.id, body, req.admin);
    res.status(201).json({ note });
  } catch {
    res.status(500).json({ error: "Failed to add note." });
  }
});

router.delete("/applications/:id", async (req, res) => {
  try {
    await db.ready;
    const app = await db.softDeleteApplication(req.params.id, req.admin);
    if (!app) return res.status(404).json({ error: "Not found." });
    deleteCvFile(app.cv_stored_name);
    res.json({
      ok: true,
      message:
        "Application and private CV removed. Candidate personal data redacted per retention policy.",
    });
  } catch {
    res.status(500).json({ error: "Failed to delete application." });
  }
});

router.get("/audit", async (req, res) => {
  try {
    await db.ready;
    const events = await db.listAuditEvents(Number(req.query.limit) || 100);
    res.json({ events });
  } catch {
    res.status(500).json({ error: "Failed to load audit." });
  }
});

module.exports = router;
