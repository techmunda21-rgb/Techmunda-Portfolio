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

async function sendMail({ to, subject, text, html, replyTo, attachments }) {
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
      replyTo,
      attachments,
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

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/**
 * Email the hiring inbox every detail the candidate submitted, with the CV
 * attached. Replying to the email goes straight to the candidate.
 * `cv` is { path, filename } of the uploaded file, or null.
 */
async function notifyHiringTeam({ job, application, cv }) {
  const to = config.HIRING_NOTIFY_EMAIL;
  const a = application;
  const subject = `New application: ${job.title} — ${a.full_name}`;
  const rows = [
    ["Role", job.title],
    ["Full name", a.full_name],
    ["Email", a.email],
    ["Phone", `${a.phone_country_code || ""} ${a.phone || ""}`.trim()],
    ["Current location", a.current_location],
    ["Experience", a.years_experience != null ? `${a.years_experience} years` : ""],
    ["Portfolio / LinkedIn", a.portfolio_url || "—"],
    ["CV", cv ? `${cv.filename} (attached)` : "Not attached"],
    ["Submitted", new Date().toUTCString()],
    ["Application ID", a.id],
  ];
  const note = a.cover_note || "—";

  const text = [
    `New application for ${job.title}`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    "Cover note:",
    note,
    "",
    "Reply to this email to contact the candidate directly.",
  ].join("\n");

  const html = `
<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;max-width:620px">
  <h2 style="margin:0 0 4px">New application: ${escapeHtml(job.title)}</h2>
  <p style="margin:0 0 16px;color:#555">Reply to this email to contact the candidate directly.</p>
  <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%">
    ${rows.map(([k, v]) => `<tr>
      <td style="border:1px solid #e3e3e3;background:#f6f6f6;font-weight:bold;width:180px;vertical-align:top">${escapeHtml(k)}</td>
      <td style="border:1px solid #e3e3e3">${escapeHtml(v)}</td>
    </tr>`).join("")}
  </table>
  <h3 style="margin:20px 0 6px">Cover note</h3>
  <div style="white-space:pre-wrap;border:1px solid #e3e3e3;padding:12px;background:#fafafa">${escapeHtml(note)}</div>
</div>`;

  return sendMail({
    to,
    subject,
    text,
    html,
    replyTo: a.email,
    attachments: cv ? [{ filename: cv.filename, path: cv.path }] : undefined,
  });
}

/** Email a homepage contact-form message to the inbox; Reply-To is the sender. */
async function notifyNewInquiry(inquiry) {
  const to = config.CONTACT_NOTIFY_EMAIL;
  const q = inquiry;
  const subject = `New website enquiry${q.service ? `: ${q.service}` : ""} — ${q.name}`;
  const rows = [
    ["Name", q.name],
    ["Email", q.email],
    ["Phone", q.phone || "—"],
    ["Company", q.company || "—"],
    ["Service", q.service || "—"],
    ["Received", new Date().toUTCString()],
  ];
  const message = q.message || q.description || q.project || "—";
  const text = [
    "New enquiry from the website contact form",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    "Message:",
    message,
    "",
    "Reply to this email to answer them directly.",
  ].join("\n");
  const html = `
<div style="font-family:Arial,sans-serif;font-size:14px;color:#111;max-width:620px">
  <h2 style="margin:0 0 4px">New website enquiry</h2>
  <p style="margin:0 0 16px;color:#555">Reply to this email to answer them directly.</p>
  <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%">
    ${rows.map(([k, v]) => `<tr>
      <td style="border:1px solid #e3e3e3;background:#f6f6f6;font-weight:bold;width:140px;vertical-align:top">${escapeHtml(k)}</td>
      <td style="border:1px solid #e3e3e3">${escapeHtml(v)}</td>
    </tr>`).join("")}
  </table>
  <h3 style="margin:20px 0 6px">Message</h3>
  <div style="white-space:pre-wrap;border:1px solid #e3e3e3;padding:12px;background:#fafafa">${escapeHtml(message)}</div>
</div>`;
  return sendMail({ to, subject, text, html, replyTo: q.email });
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
  notifyNewInquiry,
  confirmCandidateApplication,
};
