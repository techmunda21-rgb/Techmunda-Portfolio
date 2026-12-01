const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tm-careers-"));
process.env.DB_PATH = path.join(tmpRoot, "test.db");
process.env.UPLOAD_DIR = path.join(tmpRoot, "cvs");
process.env.SESSION_SECRET = "test-session-secret-techmunda";
process.env.NODE_ENV = "test";

const { createApp } = require("../app");
const db = require("../db");
const { hashPassword } = require("../lib/auth");

const app = createApp({ serveStatic: true });

function pdfBuffer() {
  // Minimal PDF-like bytes for multer; mime is set by attach
  return Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
}

async function loginAgent() {
  await db.ready;
  const existing = await db.findAdminByUsername("hirebot");
  if (!existing) {
    await db.createAdmin({
      username: "hirebot",
      passwordHash: await hashPassword("SuperSecret1!"),
    });
  }
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/login")
    .send({ username: "hirebot", password: "SuperSecret1!" });
  assert.equal(res.status, 200);
  return agent;
}

test("unauthorized users cannot list applications or download CVs", async () => {
  await db.ready;
  const res = await request(app).get("/api/admin/applications");
  assert.equal(res.status, 401);

  const cv = await request(app).get("/api/admin/applications/does-not-exist/cv");
  assert.equal(cv.status, 401);
});

test("admin can draft, preview fields, publish; job appears publicly", async () => {
  const agent = await loginAgent();
  const created = await agent.post("/api/admin/jobs").send({
    title: "Platform Engineer",
    department: "Engineering",
    location: "Remote India",
    work_mode: "remote",
    employment_type: "full_time",
    short_description: "Build reliable platform services.",
    description: "Own CI/CD, observability, and cloud foundations.",
    requirements: "Node.js and cloud experience.",
    benefits: "Flexible hours.",
    status: "draft",
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.job.status, "draft");
  const jobId = created.body.job.id;
  const slug = created.body.job.slug;

  const publicBefore = await request(app).get("/api/careers/jobs");
  assert.equal(publicBefore.status, 200);
  assert.equal(
    publicBefore.body.jobs.some((j) => j.slug === slug),
    false
  );

  const published = await agent
    .post(`/api/admin/jobs/${jobId}/status`)
    .send({ status: "published" });
  assert.equal(published.status, 200);
  assert.equal(published.body.job.status, "published");

  const publicAfter = await request(app).get("/api/careers/jobs");
  assert.ok(publicAfter.body.jobs.some((j) => j.slug === slug));

  const detail = await request(app).get(`/api/careers/jobs/${slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.closed, false);
  assert.equal(detail.body.job.title, "Platform Engineer");
});

test("visitor can apply with CV; admin sees application and can change status with history", async () => {
  const agent = await loginAgent();
  await db.ready;
  let job = (await db.listJobsAdmin({})).find((j) => j.status === "published");
  if (!job) {
    const created = await agent.post("/api/admin/jobs").send({
      title: "Product Designer",
      department: "Design",
      location: "Bengaluru",
      work_mode: "hybrid",
      employment_type: "full_time",
      short_description: "Design delightful product experiences.",
      description: "End-to-end product design.",
      status: "draft",
    });
    await agent
      .post(`/api/admin/jobs/${created.body.job.id}/status`)
      .send({ status: "published" });
    job = created.body.job;
  }

  const apply = await request(app)
    .post(`/api/careers/jobs/${job.slug}/apply`)
    .field("full_name", "Casey Candidate")
    .field("email", "casey.candidate@example.com")
    .field("phone_country_code", "+91")
    .field("phone", "9876543210")
    .field("current_location", "Pune")
    .field("years_experience", "4")
    .field("portfolio_url", "https://linkedin.com/in/example")
    .field("cover_note", "Excited to join.")
    .field("consent", "true")
    .attach("cv", pdfBuffer(), {
      filename: "casey-cv.pdf",
      contentType: "application/pdf",
    });

  assert.equal(apply.status, 201, apply.body.error || "apply failed");
  assert.ok(apply.body.id);
  assert.equal(apply.body.email.configured, false);
  assert.equal(apply.body.email.candidateConfirmation, "pending_setup");

  const list = await agent.get("/api/admin/applications");
  assert.equal(list.status, 200);
  const appRow = list.body.applications.find((a) => a.id === apply.body.id);
  assert.ok(appRow);
  assert.equal(appRow.full_name, "Casey Candidate");
  assert.match(String(appRow.email_candidate_status), /pending/);

  const updated = await agent
    .post(`/api/admin/applications/${apply.body.id}/status`)
    .send({ status: "Shortlisted", note: "Strong portfolio" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.application.status, "Shortlisted");

  const detail = await agent.get(`/api/admin/applications/${apply.body.id}`);
  assert.equal(detail.status, 200);
  assert.ok(detail.body.history.some((h) => h.to_status === "Shortlisted"));
  assert.ok(detail.body.application.cv_download_url);
  assert.equal(detail.body.application.cv_stored_name, undefined);

  const cv = await agent.get(`/api/admin/applications/${apply.body.id}/cv`);
  assert.equal(cv.status, 200);

  // Duplicate apply blocked
  const dup = await request(app)
    .post(`/api/careers/jobs/${job.slug}/apply`)
    .field("full_name", "Casey Candidate")
    .field("email", "casey.candidate@example.com")
    .field("phone_country_code", "+91")
    .field("phone", "9876543210")
    .field("current_location", "Pune")
    .field("years_experience", "4")
    .field("consent", "true")
    .attach("cv", pdfBuffer(), {
      filename: "casey-cv.pdf",
      contentType: "application/pdf",
    });
  assert.equal(dup.status, 409);
});

test("closed job stops accepting applications", async () => {
  const agent = await loginAgent();
  const created = await agent.post("/api/admin/jobs").send({
    title: "Temporary Role",
    department: "Ops",
    location: "Remote",
    work_mode: "remote",
    employment_type: "contract",
    short_description: "Short contract.",
    description: "Contract description.",
    status: "draft",
  });
  const jobId = created.body.job.id;
  const slug = created.body.job.slug;
  await agent.post(`/api/admin/jobs/${jobId}/status`).send({ status: "published" });
  await agent.post(`/api/admin/jobs/${jobId}/status`).send({ status: "closed" });

  const detail = await request(app).get(`/api/careers/jobs/${slug}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.closed, true);

  const apply = await request(app)
    .post(`/api/careers/jobs/${slug}/apply`)
    .field("full_name", "Alex Applicant")
    .field("email", "alex@example.com")
    .field("phone_country_code", "+1")
    .field("phone", "5551234567")
    .field("current_location", "NYC")
    .field("years_experience", "2")
    .field("consent", "true")
    .attach("cv", pdfBuffer(), {
      filename: "alex.pdf",
      contentType: "application/pdf",
    });
  assert.equal(apply.status, 409);

  const publicList = await request(app).get("/api/careers/jobs");
  assert.equal(
    publicList.body.jobs.some((j) => j.slug === slug),
    false
  );
});

test("export does not expose private CV URLs", async () => {
  const agent = await loginAgent();
  const res = await agent.get("/api/admin/applications/export");
  assert.equal(res.status, 200);
  assert.match(res.headers["content-type"], /csv/);
  assert.doesNotMatch(res.text, /uploads[\\/]/i);
  assert.doesNotMatch(res.text, /cv_stored_name/i);
});
