const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const URL_RE = /^https?:\/\/.+/i;
const PHONE_RE = /^\+?[0-9\s().-]{7,20}$/;

const JOB_STATUSES = [
  "draft",
  "published",
  "paused",
  "closed",
  "archived",
];

const CANDIDATE_STATUSES = [
  "New",
  "Reviewing",
  "Shortlisted",
  "Interview",
  "Offer",
  "Hired",
  "Rejected",
];

const WORK_MODES = ["onsite", "remote", "hybrid"];
const EMPLOYMENT_TYPES = [
  "full_time",
  "part_time",
  "contract",
  "internship",
];

function requiredString(value, field, min = 1, max = 500) {
  const v = typeof value === "string" ? value.trim() : "";
  if (v.length < min) return `${field} is required.`;
  if (v.length > max) return `${field} is too long.`;
  return null;
}

function optionalString(value, field, max = 2000) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") return `${field} must be text.`;
  if (value.trim().length > max) return `${field} is too long.`;
  return null;
}

function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function validateJobPayload(body, { partial = false } = {}) {
  const errors = [];
  const data = {};

  const titleErr = requiredString(body.title, "Title", 2, 160);
  if (titleErr && !partial) errors.push(titleErr);
  if (body.title != null) data.title = String(body.title).trim();

  if (body.slug != null && String(body.slug).trim()) {
    data.slug = slugify(body.slug);
    if (!data.slug) errors.push("Slug is invalid.");
  } else if (data.title) {
    data.slug = slugify(data.title);
  }

  const fields = {
    department: 80,
    location: 120,
    short_description: 500,
    description: 20000,
    requirements: 20000,
    benefits: 10000,
    salary_display: 120,
  };

  for (const [key, max] of Object.entries(fields)) {
    const err = optionalString(body[key], key, max);
    if (err) errors.push(err);
    if (body[key] != null) data[key] = String(body[key]).trim();
  }

  if (body.work_mode != null) {
    if (!WORK_MODES.includes(body.work_mode)) {
      errors.push("Invalid work mode.");
    } else {
      data.work_mode = body.work_mode;
    }
  } else if (!partial) {
    errors.push("Work mode is required.");
  }

  if (body.employment_type != null) {
    if (!EMPLOYMENT_TYPES.includes(body.employment_type)) {
      errors.push("Invalid employment type.");
    } else {
      data.employment_type = body.employment_type;
    }
  } else if (!partial) {
    errors.push("Employment type is required.");
  }

  if (body.show_salary != null) {
    data.show_salary = body.show_salary ? 1 : 0;
  }

  if (body.application_deadline != null && body.application_deadline !== "") {
    const d = new Date(body.application_deadline);
    if (Number.isNaN(d.getTime())) {
      errors.push("Application deadline is invalid.");
    } else {
      data.application_deadline = d.toISOString();
    }
  } else if (body.application_deadline === null || body.application_deadline === "") {
    data.application_deadline = null;
  }

  if (body.status != null) {
    if (!JOB_STATUSES.includes(body.status)) {
      errors.push("Invalid job status.");
    } else {
      data.status = body.status;
    }
  }

  return { ok: errors.length === 0, errors, data };
}

function validateApplicationPayload(body) {
  const errors = [];
  const data = {};

  const nameErr = requiredString(body.full_name, "Full name", 2, 120);
  if (nameErr) errors.push(nameErr);
  else data.full_name = String(body.full_name).trim();

  const email = String(body.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) errors.push("A valid email is required.");
  else data.email = email;

  const phoneCountry = String(body.phone_country_code || "").trim();
  const phone = String(body.phone || "").trim();
  if (!phoneCountry) errors.push("Phone country code is required.");
  if (!PHONE_RE.test(`${phoneCountry}${phone}`)) {
    errors.push("A valid phone number is required.");
  } else {
    data.phone_country_code = phoneCountry;
    data.phone = phone;
  }

  const locErr = requiredString(body.current_location, "Current location", 2, 160);
  if (locErr) errors.push(locErr);
  else data.current_location = String(body.current_location).trim();

  const years = Number(body.years_experience);
  if (!Number.isFinite(years) || years < 0 || years > 60) {
    errors.push("Years of experience must be between 0 and 60.");
  } else {
    data.years_experience = years;
  }

  if (body.portfolio_url) {
    const url = String(body.portfolio_url).trim();
    if (!URL_RE.test(url)) errors.push("Portfolio/LinkedIn URL must start with http(s).");
    else data.portfolio_url = url;
  } else {
    data.portfolio_url = null;
  }

  const noteErr = optionalString(body.cover_note, "Cover note", 4000);
  if (noteErr) errors.push(noteErr);
  else data.cover_note = body.cover_note ? String(body.cover_note).trim() : null;

  if (body.consent !== true && body.consent !== "true" && body.consent !== "on") {
    errors.push("Privacy consent is required.");
  } else {
    data.consent = 1;
  }

  // Honeypot
  if (body.company_website) {
    errors.push("Spam detected.");
  }

  return { ok: errors.length === 0, errors, data };
}

module.exports = {
  JOB_STATUSES,
  CANDIDATE_STATUSES,
  WORK_MODES,
  EMPLOYMENT_TYPES,
  slugify,
  validateJobPayload,
  validateApplicationPayload,
};
