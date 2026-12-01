const nodemailer = require("nodemailer");
const config = require("./config");

function isEmailConfigured() {
  return Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS);
}

function createTransport() {
  if (!isEmailConfigured()) return null;
  return nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    auth: {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    },
  });
}

async function sendMail({ to, subject, text, html }) {
  if (!to) return { ok: false, pending: true, reason: "missing_recipient" };
  const transport = createTransport();
  if (!transport) {
    return { ok: false, pending: true, reason: "email_not_configured" };
  }
  try {
    await transport.sendMail({
      from: config.SMTP_FROM,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, pending: false };
  } catch (err) {
    return {
      ok: false,
      pending: false,
      retryable: true,
      reason: err.message || "send_failed",
    };
  }
}

async function notifyHiringTeam({ job, application }) {
  const to = config.HIRING_NOTIFY_EMAIL;
  const subject = `[TechMunda Careers] New application: ${job.title}`;
  const text = [
    `A new application was submitted for ${job.title}.`,
    `Candidate: ${application.full_name}`,
    `Email: ${application.email}`,
    `Application ID: ${application.id}`,
    `Review in admin: ${config.SITE_URL}/admin/hiring`,
  ].join("\n");
  return sendMail({ to, subject, text });
}

async function confirmCandidateApplication({ job, application }) {
  const subject = `Application received — ${job.title} at TechMunda`;
  const text = [
    `Hi ${application.full_name},`,
    "",
    `Thanks for applying to ${job.title} at TechMunda.`,
    "We have received your application and will review it soon.",
    "",
    "— TechMunda Hiring",
  ].join("\n");
  return sendMail({ to: application.email, subject, text });
}

module.exports = {
  isEmailConfigured,
  sendMail,
  notifyHiringTeam,
  confirmCandidateApplication,
};
