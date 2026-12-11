const path = require("path");

const ROOT = path.join(__dirname, "..");

// Vercel / Netlify functions have a read-only project folder; only /tmp is
// writable (and it is temporary). Emails are the durable record there.
const SERVERLESS = Boolean(
  process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const WRITABLE_ROOT = SERVERLESS ? "/tmp" : ROOT;

module.exports = {
  ROOT,
  SERVERLESS,
  PORT: process.env.PORT || 3000,
  DB_PATH: process.env.DB_PATH || path.join(WRITABLE_ROOT, "techmunda.db"),
  UPLOAD_DIR: process.env.UPLOAD_DIR || path.join(WRITABLE_ROOT, "uploads", "cvs"),
  // The fallback is public (it's in this repo), so it is only allowed locally.
  // On a live host without SESSION_SECRET, use a random per-process secret:
  // admin logins then expire on restart, but nobody can forge one.
  SESSION_SECRET:
    process.env.SESSION_SECRET ||
    (SERVERLESS || process.env.NODE_ENV === "production"
      ? (console.warn("SESSION_SECRET is not set; admin sessions will not persist."),
        require("crypto").randomBytes(32).toString("hex"))
      : "dev-only-change-me-techmunda-hiring"),
  SESSION_TTL_MS: Number(process.env.SESSION_TTL_MS || 1000 * 60 * 60 * 12),
  // Vercel rejects request bodies over 4.5 MB, so keep CVs under that there.
  MAX_CV_BYTES: Number(process.env.MAX_CV_BYTES || (SERVERLESS ? 4 : 5) * 1024 * 1024),
  ALLOWED_CV_MIME: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/msword",
  ],
  ALLOWED_CV_EXT: [".pdf", ".docx", ".doc"],
  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
  RATE_LIMIT_MAX_APPLY: Number(process.env.RATE_LIMIT_MAX_APPLY || 5),
  RATE_LIMIT_MAX_CONTACT: Number(process.env.RATE_LIMIT_MAX_CONTACT || 5),
  RATE_LIMIT_MAX_LOGIN: Number(process.env.RATE_LIMIT_MAX_LOGIN || 10),
  SITE_URL: process.env.SITE_URL || "http://localhost:3000",
  HIRING_NOTIFY_EMAIL: process.env.HIRING_NOTIFY_EMAIL || "Techmunda21@gmail.com",
  // Contact-form messages from the homepage go here (defaults to the hiring inbox).
  CONTACT_NOTIFY_EMAIL:
    process.env.CONTACT_NOTIFY_EMAIL || process.env.HIRING_NOTIFY_EMAIL || "Techmunda21@gmail.com",
  SMTP_HOST: process.env.SMTP_HOST || "",
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_SECURE: process.env.SMTP_SECURE === "true",
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  SMTP_FROM: process.env.SMTP_FROM || "TechMunda Careers <noreply@techmunda.co.in>",
  CANDIDATE_RETENTION_DAYS: Number(process.env.CANDIDATE_RETENTION_DAYS || 365),
};
