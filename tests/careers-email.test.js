const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tm-careers-email-"));
process.env.DB_PATH = path.join(tmpRoot, "test.db");
process.env.UPLOAD_DIR = path.join(tmpRoot, "cvs");
process.env.SESSION_SECRET = "test-session-secret-techmunda";
process.env.NODE_ENV = "test";
process.env.SMTP_HOST = "smtp.test.local";
process.env.SMTP_USER = "sender@test.local";
process.env.SMTP_PASS = "not-a-real-password";
process.env.HIRING_NOTIFY_EMAIL = "hiring-inbox@test.local";

// Capture outgoing mail instead of sending it.
const sent = [];
const nodemailer = require("nodemailer");
nodemailer.createTransport = () => ({
  sendMail: async (msg) => {
    sent.push(msg);
    return { messageId: "test" };
  },
});

const { createApp } = require("../app");
const db = require("../db");
const { DEFAULT_JOBS } = require("../lib/jobsCatalog");

const app = createApp({ serveStatic: false });

test("all default roles are published on the careers API", async () => {
  await db.ready;
  const res = await request(app).get("/api/careers/jobs");
  assert.equal(res.status, 200);
  const titles = res.body.jobs.map((j) => j.title).sort();
  assert.deepEqual(titles, DEFAULT_JOBS.map((j) => j.title).sort());
  assert.equal(titles.length, 9);
  assert.ok(res.body.jobs.every((j) => j.is_open));
});

test("applying emails the hiring inbox every detail with the CV attached", async () => {
  await db.ready;
  sent.length = 0;
  const res = await request(app)
    .post("/api/careers/jobs/flutter-developer/apply")
    .field("full_name", "Asha Verma")
    .field("email", "asha@example.com")
    .field("phone_country_code", "+91")
    .field("phone", "9876543210")
    .field("current_location", "Jaipur")
    .field("years_experience", "3")
    .field("portfolio_url", "https://linkedin.com/in/asha")
    .field("cover_note", "I have shipped 4 Flutter apps <b>to production</b>.")
    .field("consent", "true")
    .attach("cv", Buffer.from("%PDF-1.4\n%%EOF\n"), {
      filename: "Asha CV.pdf",
      contentType: "application/pdf",
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  const hiring = sent.find((m) => m.to === "hiring-inbox@test.local");
  assert.ok(hiring, "hiring email was sent");
  assert.equal(hiring.replyTo, "asha@example.com");
  assert.match(hiring.subject, /Flutter Developer — Asha Verma/);
  for (const value of [
    "Asha Verma", "asha@example.com", "+91 9876543210", "Jaipur",
    "3 years", "https://linkedin.com/in/asha", "shipped 4 Flutter apps",
  ]) {
    assert.ok(hiring.text.includes(value), `text includes ${value}`);
  }
  assert.ok(hiring.html.includes("&lt;b&gt;to production&lt;/b&gt;"), "html is escaped");
  assert.equal(hiring.attachments.length, 1);
  assert.equal(hiring.attachments[0].filename, "Asha_CV.pdf");
  assert.ok(fs.existsSync(hiring.attachments[0].path));

  const candidate = sent.find((m) => m.to === "asha@example.com");
  assert.ok(candidate, "candidate confirmation was sent");
});

test("a homepage contact message is emailed to the inbox with Reply-To", async () => {
  await db.ready;
  sent.length = 0;
  const res = await request(app).post("/api/inquiries").send({
    name: "Ravi Shah",
    email: "ravi@example.com",
    phone: "+91 90000 00000",
    company: "Shah Exports",
    service: "Logistics & Import-Export CRM",
    message: "We need a CRM for <shipments>.",
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.emailed, true);

  const mail = sent.find((m) => m.to === "hiring-inbox@test.local");
  assert.ok(mail, "inquiry email was sent");
  assert.equal(mail.replyTo, "ravi@example.com");
  assert.match(mail.subject, /Logistics & Import-Export CRM — Ravi Shah/);
  for (const v of ["Ravi Shah", "ravi@example.com", "+91 90000 00000", "Shah Exports", "We need a CRM"]) {
    assert.ok(mail.text.includes(v), `text includes ${v}`);
  }
  assert.ok(mail.html.includes("&lt;shipments&gt;"), "html is escaped");
});
