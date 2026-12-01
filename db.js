const sqlite3 = require("sqlite3").verbose();
const crypto = require("crypto");
const config = require("./lib/config");
const { slugify } = require("./lib/validate");

const db = new sqlite3.Database(config.DB_PATH, (err) => {
  if (err) {
    console.error("Failed to connect to SQLite database:", err.message);
  } else {
    console.log("Connected to SQLite database at", config.DB_PATH);
  }
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row || null);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function nowIso() {
  return new Date().toISOString();
}

function newId() {
  return crypto.randomUUID();
}

const schemaReady = new Promise((resolve, reject) => {
  db.serialize(() => {
    db.run(
      `CREATE TABLE IF NOT EXISTS inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT,
        company TEXT,
        service TEXT,
        project TEXT,
        message TEXT,
        type TEXT,
        projectType TEXT,
        budget TEXT,
        timeline TEXT,
        topic TEXT,
        preferredTime TEXT,
        description TEXT,
        created_at TEXT NOT NULL
      )`,
      (err) => {
        if (err) return reject(err);
        db.run(`ALTER TABLE inquiries ADD COLUMN company TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN type TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN projectType TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN budget TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN timeline TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN topic TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN preferredTime TEXT`, () => {});
        db.run(`ALTER TABLE inquiries ADD COLUMN description TEXT`, () => {});
      }
    );

    db.run(`CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'hiring_admin',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      department TEXT,
      location TEXT,
      work_mode TEXT NOT NULL,
      employment_type TEXT NOT NULL,
      short_description TEXT,
      description TEXT,
      requirements TEXT,
      benefits TEXT,
      salary_display TEXT,
      show_salary INTEGER NOT NULL DEFAULT 0,
      application_deadline TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      published_at TEXT,
      closed_at TEXT,
      created_by TEXT,
      updated_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`);

    db.run(`CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_jobs_department ON jobs(department)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_jobs_location ON jobs(location)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_jobs_work_mode ON jobs(work_mode)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_jobs_employment_type ON jobs(employment_type)`);

    db.run(`CREATE TABLE IF NOT EXISTS job_applications (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone_country_code TEXT NOT NULL,
      phone TEXT NOT NULL,
      current_location TEXT NOT NULL,
      years_experience REAL NOT NULL,
      portfolio_url TEXT,
      cover_note TEXT,
      consent INTEGER NOT NULL DEFAULT 0,
      cv_stored_name TEXT NOT NULL,
      cv_original_name TEXT NOT NULL,
      cv_mime TEXT,
      cv_size INTEGER,
      status TEXT NOT NULL DEFAULT 'New',
      email_candidate_status TEXT NOT NULL DEFAULT 'pending',
      email_hiring_status TEXT NOT NULL DEFAULT 'pending',
      submission_fingerprint TEXT,
      ip_hash TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      FOREIGN KEY(job_id) REFERENCES jobs(id)
    )`);

    db.run(
      `CREATE INDEX IF NOT EXISTS idx_apps_job ON job_applications(job_id)`
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_apps_status ON job_applications(status)`
    );
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_apps_email ON job_applications(email)`
    );
    db.run(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_apps_fingerprint
       ON job_applications(job_id, submission_fingerprint)
       WHERE deleted_at IS NULL AND submission_fingerprint IS NOT NULL`
    );

    db.run(`CREATE TABLE IF NOT EXISTS candidate_status_history (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      changed_by TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(application_id) REFERENCES job_applications(id)
    )`);

    db.run(
      `CREATE INDEX IF NOT EXISTS idx_status_hist_app
       ON candidate_status_history(application_id)`
    );

    db.run(`CREATE TABLE IF NOT EXISTS internal_candidate_notes (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL,
      author_id TEXT,
      author_username TEXT,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(application_id) REFERENCES job_applications(id)
    )`);

    db.run(
      `CREATE INDEX IF NOT EXISTS idx_notes_app
       ON internal_candidate_notes(application_id)`
    );

    db.run(`CREATE TABLE IF NOT EXISTS admin_audit_events (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_username TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    )`);

    db.run(
      `CREATE INDEX IF NOT EXISTS idx_audit_created
       ON admin_audit_events(created_at)`
    );

    db.run(`SELECT 1`, (err) => {
      if (err) reject(err);
      else {
        console.log("Ensured hiring schema exists.");
        resolve();
      }
    });
  });
});

/**
 * Publish any default role (lib/jobsCatalog.js) that doesn't exist yet.
 * Existing rows are left alone, so admin edits/closures are preserved.
 */
async function seedDefaultJobs() {
  const { DEFAULT_JOBS } = require("./lib/jobsCatalog");
  // The careers page lists newest first, so insert in reverse to keep the
  // catalog's order on screen.
  for (const job of [...DEFAULT_JOBS].reverse()) {
    try {
      const existing = await get(`SELECT id FROM jobs WHERE slug = ?`, [job.slug]);
      if (!existing) await createJob(job, null);
    } catch (err) {
      console.error(`Could not seed job ${job.slug}:`, err.message);
    }
  }
}

const ready = schemaReady.then(seedDefaultJobs);

function addInquiry(payload, callback) {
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
  } = payload;
  const createdAt = nowIso();

  const stmt = db.prepare(
    `INSERT INTO inquiries (
      name, email, phone, company, service, project, message, type,
      projectType, budget, timeline, topic, preferredTime, description, created_at
    )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  stmt.run(
    name,
    email,
    phone || null,
    company || null,
    service || null,
    project || null,
    message || null,
    type || null,
    projectType || null,
    budget || null,
    timeline || null,
    topic || null,
    preferredTime || null,
    description || null,
    createdAt,
    function (err) {
      stmt.finalize();
      if (err) callback(err);
      else callback(null, { id: this.lastID, created_at: createdAt });
    }
  );
}

function listInquiries(callback) {
  db.all(
    `SELECT id, name, email, phone, company, service, project, message, type,
            projectType, budget, timeline, topic, preferredTime, description, created_at
     FROM inquiries
     ORDER BY created_at DESC`,
    callback
  );
}

async function recordAudit({
  actorId,
  actorUsername,
  action,
  entityType,
  entityId,
  metadata,
}) {
  await run(
    `INSERT INTO admin_audit_events
      (id, actor_id, actor_username, action, entity_type, entity_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      actorId || null,
      actorUsername || null,
      action,
      entityType,
      entityId || null,
      metadata ? JSON.stringify(metadata) : null,
      nowIso(),
    ]
  );
}

async function findAdminByUsername(username) {
  return get(`SELECT * FROM admins WHERE username = ?`, [username]);
}

async function findAdminById(id) {
  return get(`SELECT id, username, role, created_at, updated_at FROM admins WHERE id = ?`, [
    id,
  ]);
}

async function createAdmin({ username, passwordHash, role = "hiring_admin" }) {
  const id = newId();
  const ts = nowIso();
  await run(
    `INSERT INTO admins (id, username, password_hash, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, username, passwordHash, role, ts, ts]
  );
  return findAdminById(id);
}

async function countAdmins() {
  const row = await get(`SELECT COUNT(*) AS c FROM admins`);
  return row ? row.c : 0;
}

function isJobOpen(job) {
  if (!job || job.status !== "published") return false;
  if (job.application_deadline) {
    const deadline = new Date(job.application_deadline);
    if (!Number.isNaN(deadline.getTime()) && deadline.getTime() < Date.now()) {
      return false;
    }
  }
  return true;
}

async function ensureUniqueSlug(base, excludeId = null) {
  let slug = slugify(base) || `job-${Date.now()}`;
  let n = 0;
  while (true) {
    const candidate = n === 0 ? slug : `${slug}-${n}`;
    const existing = await get(`SELECT id FROM jobs WHERE slug = ?`, [candidate]);
    if (!existing || (excludeId && existing.id === excludeId)) return candidate;
    n += 1;
  }
}

async function createJob(data, admin) {
  const id = newId();
  const ts = nowIso();
  const slug = await ensureUniqueSlug(data.slug || data.title);
  await run(
    `INSERT INTO jobs (
      id, slug, title, department, location, work_mode, employment_type,
      short_description, description, requirements, benefits, salary_display,
      show_salary, application_deadline, status, published_at, closed_at,
      created_by, updated_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      slug,
      data.title,
      data.department || null,
      data.location || null,
      data.work_mode,
      data.employment_type,
      data.short_description || null,
      data.description || null,
      data.requirements || null,
      data.benefits || null,
      data.salary_display || null,
      data.show_salary ? 1 : 0,
      data.application_deadline || null,
      data.status || "draft",
      data.status === "published" ? ts : null,
      null,
      admin?.id || null,
      admin?.id || null,
      ts,
      ts,
    ]
  );
  await recordAudit({
    actorId: admin?.id,
    actorUsername: admin?.username,
    action: "job.create",
    entityType: "job",
    entityId: id,
    metadata: { status: data.status || "draft", slug },
  });
  return getJobById(id);
}

async function updateJob(id, data, admin) {
  const existing = await getJobById(id);
  if (!existing) return null;

  const next = { ...existing, ...data };
  if (data.slug || data.title) {
    next.slug = await ensureUniqueSlug(data.slug || data.title || existing.slug, id);
  }

  let publishedAt = existing.published_at;
  let closedAt = existing.closed_at;
  if (data.status && data.status !== existing.status) {
    if (data.status === "published") {
      publishedAt = nowIso();
      closedAt = null;
    }
    if (data.status === "closed" || data.status === "archived") {
      closedAt = nowIso();
    }
    if (data.status === "draft" || data.status === "paused") {
      // keep published_at history
    }
    await recordAudit({
      actorId: admin?.id,
      actorUsername: admin?.username,
      action: `job.${data.status}`,
      entityType: "job",
      entityId: id,
      metadata: { from: existing.status, to: data.status },
    });
  }

  const ts = nowIso();
  await run(
    `UPDATE jobs SET
      slug = ?, title = ?, department = ?, location = ?, work_mode = ?,
      employment_type = ?, short_description = ?, description = ?,
      requirements = ?, benefits = ?, salary_display = ?, show_salary = ?,
      application_deadline = ?, status = ?, published_at = ?, closed_at = ?,
      updated_by = ?, updated_at = ?
     WHERE id = ?`,
    [
      next.slug,
      next.title,
      next.department || null,
      next.location || null,
      next.work_mode,
      next.employment_type,
      next.short_description || null,
      next.description || null,
      next.requirements || null,
      next.benefits || null,
      next.salary_display || null,
      next.show_salary ? 1 : 0,
      next.application_deadline || null,
      next.status,
      publishedAt,
      closedAt,
      admin?.id || null,
      ts,
      id,
    ]
  );
  return getJobById(id);
}

async function getJobById(id) {
  return get(`SELECT * FROM jobs WHERE id = ?`, [id]);
}

async function getJobBySlug(slug) {
  return get(`SELECT * FROM jobs WHERE slug = ?`, [slug]);
}

async function listJobsAdmin({ status, q } = {}) {
  const clauses = [];
  const params = [];
  if (status) {
    clauses.push("status = ?");
    params.push(status);
  }
  if (q) {
    clauses.push("(title LIKE ? OR department LIKE ? OR location LIKE ? OR slug LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return all(`SELECT * FROM jobs ${where} ORDER BY updated_at DESC`, params);
}

async function listPublishedJobs({ department, location, work_mode, employment_type, q } = {}) {
  const clauses = [`status = 'published'`];
  const params = [];
  clauses.push(`(application_deadline IS NULL OR application_deadline >= ?)`);
  params.push(nowIso());

  if (department) {
    clauses.push("department = ?");
    params.push(department);
  }
  if (location) {
    clauses.push("location LIKE ?");
    params.push(`%${location}%`);
  }
  if (work_mode) {
    clauses.push("work_mode = ?");
    params.push(work_mode);
  }
  if (employment_type) {
    clauses.push("employment_type = ?");
    params.push(employment_type);
  }
  if (q) {
    clauses.push(
      "(title LIKE ? OR short_description LIKE ? OR department LIKE ? OR location LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  return all(
    `SELECT id, slug, title, department, location, work_mode, employment_type,
            short_description, application_deadline, salary_display, show_salary,
            status, published_at, created_at, updated_at
     FROM jobs
     WHERE ${clauses.join(" AND ")}
     ORDER BY published_at DESC, created_at DESC`,
    params
  );
}

async function createApplication(job, data, fileMeta, meta) {
  const id = newId();
  const ts = nowIso();
  await run(
    `INSERT INTO job_applications (
      id, job_id, full_name, email, phone_country_code, phone, current_location,
      years_experience, portfolio_url, cover_note, consent, cv_stored_name,
      cv_original_name, cv_mime, cv_size, status, email_candidate_status,
      email_hiring_status, submission_fingerprint, ip_hash, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'New', ?, ?, ?, ?, ?, ?)`,
    [
      id,
      job.id,
      data.full_name,
      data.email,
      data.phone_country_code,
      data.phone,
      data.current_location,
      data.years_experience,
      data.portfolio_url,
      data.cover_note,
      1,
      fileMeta.storedName,
      fileMeta.originalName,
      fileMeta.mime,
      fileMeta.size,
      meta.emailCandidateStatus || "pending",
      meta.emailHiringStatus || "pending",
      meta.fingerprint || null,
      meta.ipHash || null,
      ts,
      ts,
    ]
  );
  await run(
    `INSERT INTO candidate_status_history
      (id, application_id, from_status, to_status, changed_by, note, created_at)
     VALUES (?, ?, NULL, 'New', NULL, 'Application submitted', ?)`,
    [newId(), id, ts]
  );
  return getApplicationById(id);
}

async function getApplicationById(id) {
  return get(
    `SELECT a.*, j.title AS job_title, j.slug AS job_slug, j.status AS job_status
     FROM job_applications a
     JOIN jobs j ON j.id = a.job_id
     WHERE a.id = ? AND a.deleted_at IS NULL`,
    [id]
  );
}

async function listApplications({
  jobId,
  status,
  q,
  department,
} = {}) {
  const clauses = ["a.deleted_at IS NULL"];
  const params = [];
  if (jobId) {
    clauses.push("a.job_id = ?");
    params.push(jobId);
  }
  if (status) {
    clauses.push("a.status = ?");
    params.push(status);
  }
  if (department) {
    clauses.push("j.department = ?");
    params.push(department);
  }
  if (q) {
    clauses.push(
      "(a.full_name LIKE ? OR a.email LIKE ? OR a.current_location LIKE ? OR j.title LIKE ?)"
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  return all(
    `SELECT a.id, a.job_id, a.full_name, a.email, a.phone_country_code, a.phone,
            a.current_location, a.years_experience, a.portfolio_url, a.status,
            a.email_candidate_status, a.email_hiring_status, a.created_at, a.updated_at,
            j.title AS job_title, j.slug AS job_slug, j.department AS job_department
     FROM job_applications a
     JOIN jobs j ON j.id = a.job_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY a.created_at DESC`,
    params
  );
}

async function updateApplicationStatus(id, toStatus, admin, note) {
  const app = await getApplicationById(id);
  if (!app) return null;
  const ts = nowIso();
  await run(
    `UPDATE job_applications SET status = ?, updated_at = ? WHERE id = ?`,
    [toStatus, ts, id]
  );
  await run(
    `INSERT INTO candidate_status_history
      (id, application_id, from_status, to_status, changed_by, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [newId(), id, app.status, toStatus, admin?.username || null, note || null, ts]
  );
  await recordAudit({
    actorId: admin?.id,
    actorUsername: admin?.username,
    action: "application.status_change",
    entityType: "application",
    entityId: id,
    metadata: { from: app.status, to: toStatus },
  });
  return getApplicationById(id);
}

async function listStatusHistory(applicationId) {
  return all(
    `SELECT * FROM candidate_status_history
     WHERE application_id = ?
     ORDER BY created_at ASC`,
    [applicationId]
  );
}

async function addInternalNote(applicationId, body, admin) {
  const id = newId();
  const ts = nowIso();
  await run(
    `INSERT INTO internal_candidate_notes
      (id, application_id, author_id, author_username, body, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, applicationId, admin?.id || null, admin?.username || null, body, ts, ts]
  );
  return get(`SELECT * FROM internal_candidate_notes WHERE id = ?`, [id]);
}

async function listInternalNotes(applicationId) {
  return all(
    `SELECT * FROM internal_candidate_notes
     WHERE application_id = ?
     ORDER BY created_at DESC`,
    [applicationId]
  );
}

async function updateApplicationEmailStatus(id, fields) {
  const sets = [];
  const params = [];
  if (fields.email_candidate_status) {
    sets.push("email_candidate_status = ?");
    params.push(fields.email_candidate_status);
  }
  if (fields.email_hiring_status) {
    sets.push("email_hiring_status = ?");
    params.push(fields.email_hiring_status);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  params.push(nowIso());
  params.push(id);
  await run(
    `UPDATE job_applications SET ${sets.join(", ")} WHERE id = ?`,
    params
  );
}

async function softDeleteApplication(id, admin) {
  const app = await getApplicationById(id);
  if (!app) return null;
  const ts = nowIso();
  await run(
    `UPDATE job_applications SET deleted_at = ?, updated_at = ?,
      full_name = '[redacted]', email = '[redacted]', phone = '[redacted]',
      phone_country_code = '', current_location = '[redacted]',
      portfolio_url = NULL, cover_note = NULL
     WHERE id = ?`,
    [ts, ts, id]
  );
  await recordAudit({
    actorId: admin?.id,
    actorUsername: admin?.username,
    action: "application.delete",
    entityType: "application",
    entityId: id,
    metadata: { retention: "removed_on_request" },
  });
  return app;
}

async function listAuditEvents(limit = 100) {
  return all(
    `SELECT * FROM admin_audit_events ORDER BY created_at DESC LIMIT ?`,
    [limit]
  );
}

module.exports = {
  db,
  ready,
  addInquiry,
  listInquiries,
  findAdminByUsername,
  findAdminById,
  createAdmin,
  countAdmins,
  isJobOpen,
  createJob,
  updateJob,
  getJobById,
  getJobBySlug,
  listJobsAdmin,
  listPublishedJobs,
  createApplication,
  getApplicationById,
  listApplications,
  updateApplicationStatus,
  listStatusHistory,
  addInternalNote,
  listInternalNotes,
  updateApplicationEmailStatus,
  softDeleteApplication,
  listAuditEvents,
  recordAudit,
  newId,
  nowIso,
};
