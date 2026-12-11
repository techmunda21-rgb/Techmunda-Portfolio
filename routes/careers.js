const crypto = require("crypto");
const express = require("express");
const config = require("../lib/config");
const { rateLimit, getClientIp } = require("../lib/rateLimit");
const { validateApplicationPayload } = require("../lib/validate");
const { botReason, linkError } = require("../lib/spam");
const {
  uploadCv,
  sanitizeFilename,
  deleteCvFile,
  absoluteCvPath,
} = require("../lib/storage");
const {
  isEmailConfigured,
  notifyHiringTeam,
  confirmCandidateApplication,
} = require("../lib/email");
const db = require("../db");

const router = express.Router();

const applyLimiter = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_APPLY,
  keyFn: (req) => `apply:${getClientIp(req)}`,
});

function publicJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    slug: job.slug,
    title: job.title,
    department: job.department,
    location: job.location,
    work_mode: job.work_mode,
    employment_type: job.employment_type,
    short_description: job.short_description,
    description: job.description,
    requirements: job.requirements,
    benefits: job.benefits,
    salary_display: job.show_salary ? job.salary_display : null,
    show_salary: Boolean(job.show_salary),
    application_deadline: job.application_deadline,
    status: job.status,
    published_at: job.published_at,
    is_open: db.isJobOpen(job),
  };
}

router.get("/jobs", async (req, res) => {
  try {
    await db.ready;
    const jobs = await db.listPublishedJobs({
      department: req.query.department || undefined,
      location: req.query.location || undefined,
      work_mode: req.query.work_mode || undefined,
      employment_type: req.query.employment_type || undefined,
      q: req.query.q || undefined,
    });
    res.json({
      jobs: jobs.map(publicJob),
      emailConfigured: isEmailConfigured(),
    });
  } catch (err) {
    console.error("list jobs error");
    res.status(500).json({ error: "Failed to load jobs." });
  }
});

router.get("/jobs/:slug", async (req, res) => {
  try {
    await db.ready;
    const job = await db.getJobBySlug(req.params.slug);
    if (!job) return res.status(404).json({ error: "Job not found." });

    const open = db.isJobOpen(job);
    const payload = publicJob(job);

    if (job.status === "archived") {
      return res.status(404).json({ error: "Job not found." });
    }

    if (!open) {
      return res.json({
        job: { ...payload, is_open: false },
        closed: true,
        message: "This position is no longer accepting applications.",
      });
    }

    return res.json({ job: payload, closed: false });
  } catch (err) {
    console.error("get job error");
    res.status(500).json({ error: "Failed to load job." });
  }
});

router.post("/jobs/:slug/apply", applyLimiter, (req, res) => {
  uploadCv(req, res, async (uploadErr) => {
    let storedName = req.file?.filename || null;
    try {
      await db.ready;
      if (uploadErr) {
        return res.status(400).json({ error: uploadErr.message || "Invalid CV upload." });
      }

      // Bots get an ordinary success reply, but nothing is saved or emailed.
      const bot = botReason({
        honeypot: req.body?.company_website,
        formElapsed: req.body?.form_elapsed,
      });
      if (bot) {
        deleteCvFile(storedName);
        console.warn("Job application spam dropped:", bot);
        return res.status(201).json({
          message: "Application submitted successfully.",
          email: { configured: isEmailConfigured() },
        });
      }
      const linkErr = linkError([req.body?.cover_note]);
      if (linkErr) {
        deleteCvFile(storedName);
        return res.status(400).json({ error: linkErr });
      }

      if (!req.file) {
        return res.status(400).json({ error: "CV upload is required (PDF or DOCX)." });
      }

      const job = await db.getJobBySlug(req.params.slug);
      if (!job || !db.isJobOpen(job)) {
        deleteCvFile(storedName);
        return res.status(409).json({
          error: "This position is no longer accepting applications.",
        });
      }

      const body = {
        ...req.body,
        consent: req.body.consent,
      };
      const { ok, errors, data } = validateApplicationPayload(body);
      if (!ok) {
        deleteCvFile(storedName);
        return res.status(400).json({ error: errors[0], errors });
      }

      const fingerprint = crypto
        .createHash("sha256")
        .update(`${job.id}|${data.email}|${data.full_name}`)
        .digest("hex");

      const existing = await db.listApplications({ jobId: job.id, q: data.email });
      const duplicate = existing.find(
        (a) => a.email === data.email && a.full_name.toLowerCase() === data.full_name.toLowerCase()
      );
      if (duplicate) {
        deleteCvFile(storedName);
        return res.status(409).json({
          error: "You have already applied to this role with this email.",
        });
      }

      const ipHash = crypto
        .createHash("sha256")
        .update(String(getClientIp(req)))
        .digest("hex");

      const application = await db.createApplication(
        job,
        data,
        {
          storedName,
          originalName: sanitizeFilename(req.file.originalname),
          mime: req.file.mimetype,
          size: req.file.size,
        },
        {
          fingerprint,
          ipHash,
          emailCandidateStatus: isEmailConfigured() ? "queued" : "pending_setup",
          emailHiringStatus: isEmailConfigured() ? "queued" : "pending_setup",
        }
      );

      // Emails must not undo a successful save
      let candidateEmail = { ok: false, pending: !isEmailConfigured() };
      let hiringEmail = { ok: false, pending: !isEmailConfigured() };
      if (isEmailConfigured()) {
        const fullApplication = { ...application, ...data };
        hiringEmail = await notifyHiringTeam({
          job,
          application: fullApplication,
          cv: {
            path: absoluteCvPath(storedName),
            filename: sanitizeFilename(req.file.originalname),
          },
        });
        if (!hiringEmail.ok) {
          console.error("Hiring notification email failed:", hiringEmail.reason);
        }
        candidateEmail = await confirmCandidateApplication({
          job,
          application: fullApplication,
        });
        await db.updateApplicationEmailStatus(application.id, {
          email_candidate_status: candidateEmail.ok
            ? "sent"
            : candidateEmail.retryable
              ? "retryable"
              : candidateEmail.pending
                ? "pending_setup"
                : "failed",
          email_hiring_status: hiringEmail.ok
            ? "sent"
            : hiringEmail.retryable
              ? "retryable"
              : hiringEmail.pending
                ? "pending_setup"
                : "failed",
        });
      }

      return res.status(201).json({
        message: "Application submitted successfully.",
        id: application.id,
        email: {
          configured: isEmailConfigured(),
          candidateConfirmation: candidateEmail.ok
            ? "sent"
            : isEmailConfigured()
              ? "failed_retryable"
              : "pending_setup",
        },
      });
    } catch (err) {
      if (storedName) deleteCvFile(storedName);
      if (err && err.message && err.message.includes("UNIQUE")) {
        return res.status(409).json({
          error: "You have already applied to this role.",
        });
      }
      console.error("apply error");
      return res.status(500).json({ error: "Failed to submit application." });
    }
  });
});

module.exports = router;
