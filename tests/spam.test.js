const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tm-spam-"));
process.env.DB_PATH = path.join(tmpRoot, "test.db");
process.env.UPLOAD_DIR = path.join(tmpRoot, "cvs");
process.env.SESSION_SECRET = "test-session-secret-techmunda";
process.env.NODE_ENV = "test";
process.env.SMTP_HOST = "smtp.test.local";
process.env.SMTP_USER = "sender@test.local";
process.env.SMTP_PASS = "not-a-real-password";
process.env.HIRING_NOTIFY_EMAIL = "inbox@test.local";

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
const { botReason, linkError, MIN_FILL_MS } = require("../lib/spam");

const app = createApp({ serveStatic: false });

// Each test uses its own visitor address so the per-visitor limit stays separate.
let ipCounter = 10;
const nextIp = () => `203.0.113.${ipCounter++}`;
const slowStart = () => "20000";

function countInquiries() {
  return new Promise((resolve, reject) =>
    db.listInquiries((err, rows) => (err ? reject(err) : resolve(rows.length)))
  );
}

function contact(ip, fields) {
  return request(app).post("/api/inquiries").set("X-Forwarded-For", ip).send({
    name: "Real Person",
    email: "person@example.com",
    message: "We would like a quote for a website.",
    form_elapsed: slowStart(),
    ...fields,
  });
}

test("spam rules: trap field, speed and links", () => {
  const now = 1_000_000;
  assert.equal(botReason({ honeypot: "http://spam.example" }, now), "honeypot");
  assert.equal(botReason({ honeypot: "   " }, now), null);
  assert.equal(botReason({ formElapsed: "500" }), "too_fast");
  assert.equal(botReason({ formElapsed: "-5" }), "too_fast");
  assert.equal(botReason({ formElapsed: "not-a-number" }), "too_fast");
  assert.equal(botReason({ formElapsed: String(MIN_FILL_MS) }), null);
  assert.equal(botReason({ formElapsed: String(10 * 60 * 1000) }), null, "slow typists are fine");
  assert.equal(botReason({}, now), null, "old cached pages without the field still work");
  assert.equal(linkError(["see https://a.example and www.b.example"]), null);
  assert.match(linkError(["http://1.x http://2.x http://3.x", "www.4.x"]), /at most 3 links/);
});

test("a real contact message is saved and emailed", async () => {
  await db.ready;
  sent.length = 0;
  const before = await countInquiries();
  const res = await contact(nextIp(), {});
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.emailed, true);
  assert.equal(await countInquiries(), before + 1);
  assert.equal(sent.length, 1);
});

test("bots get a normal reply, but nothing is saved or emailed", async () => {
  await db.ready;
  sent.length = 0;
  const before = await countInquiries();

  const trapped = await contact(nextIp(), { website: "https://cheap-pills.example" });
  assert.equal(trapped.status, 201);
  const fast = await contact(nextIp(), { form_elapsed: "800" });
  assert.equal(fast.status, 201);

  assert.equal(await countInquiries(), before, "nothing saved");
  assert.equal(sent.length, 0, "nothing emailed");
});

test("bad contact input is refused with a clear reason", async () => {
  await db.ready;
  sent.length = 0;
  const links = await contact(nextIp(), {
    message: "http://a.example http://b.example http://c.example http://d.example",
  });
  assert.equal(links.status, 400);
  assert.match(links.body.error, /at most 3 links/);

  const long = await contact(nextIp(), { message: "x".repeat(5001) });
  assert.equal(long.status, 400);
  assert.match(long.body.error, /too long/);

  const badEmail = await contact(nextIp(), { email: "not-an-email" });
  assert.equal(badEmail.status, 400);

  const injected = await contact(nextIp(), { name: "Eve\r\nBcc: victim@example.com" });
  assert.equal(injected.status, 400);

  assert.equal(sent.length, 0);
});

test("one visitor can send at most 5 contact messages per 15 minutes", async () => {
  await db.ready;
  const ip = nextIp();
  for (let i = 0; i < 5; i++) {
    const res = await contact(ip, {});
    assert.equal(res.status, 201, `message ${i + 1} accepted`);
  }
  const blocked = await contact(ip, {});
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.error, /Too many requests/);

  const other = await contact(nextIp(), {});
  assert.equal(other.status, 201, "other visitors are not affected");
});

function apply(ip, fields) {
  let req = request(app)
    .post("/api/careers/jobs/flutter-developer/apply")
    .set("X-Forwarded-For", ip)
    .field("full_name", "Bot Applicant")
    .field("email", `bot${ipCounter}@example.com`)
    .field("phone_country_code", "+91")
    .field("phone", "9876543210")
    .field("current_location", "Jaipur")
    .field("years_experience", "3")
    .field("consent", "true");
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return req.attach("cv", Buffer.from("%PDF-1.4\n%%EOF\n"), {
    filename: "cv.pdf",
    contentType: "application/pdf",
  });
}

test("bot job applications are dropped quietly and their CV is deleted", async () => {
  await db.ready;
  sent.length = 0;
  const cvDir = process.env.UPLOAD_DIR;
  const filesBefore = fs.existsSync(cvDir) ? fs.readdirSync(cvDir).length : 0;
  const appsBefore = (await db.listApplications({})).length;

  const trapped = await apply(nextIp(), { company_website: "https://spam.example", form_elapsed: slowStart() });
  assert.equal(trapped.status, 201);
  const fast = await apply(nextIp(), { form_elapsed: "800" });
  assert.equal(fast.status, 201);

  assert.equal((await db.listApplications({})).length, appsBefore, "nothing saved");
  assert.equal(sent.length, 0, "nothing emailed");
  const filesAfter = fs.existsSync(cvDir) ? fs.readdirSync(cvDir).length : 0;
  assert.equal(filesAfter, filesBefore, "uploaded CVs removed");

  const links = await apply(nextIp(), {
    form_elapsed: slowStart(),
    cover_note: "http://a.x http://b.x http://c.x http://d.x",
  });
  assert.equal(links.status, 400);
  assert.match(links.body.error, /at most 3 links/);
});

test("a real job application still goes through", async () => {
  await db.ready;
  sent.length = 0;
  const res = await apply(nextIp(), { form_elapsed: slowStart() });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.ok(res.body.id, "application saved");
  assert.ok(sent.some((m) => m.to === "inbox@test.local"), "hiring email sent");
});
