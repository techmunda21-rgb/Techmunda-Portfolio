const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tm-inquiries-"));
process.env.DB_PATH = path.join(tmpRoot, "test.db");
process.env.UPLOAD_DIR = path.join(tmpRoot, "cvs");
process.env.SESSION_SECRET = "test-session-secret-techmunda";
process.env.NODE_ENV = "test";

const { createApp } = require("../app");
const db = require("../db");
const { hashPassword } = require("../lib/auth");

const app = createApp({ serveStatic: false });

test("the web server never serves the database, source or data files", async () => {
  const site = createApp({ serveStatic: true });
  assert.equal((await request(site).get("/")).status, 200);
  assert.equal((await request(site).get("/careers/careers.css")).status, 200);
  assert.equal((await request(site).get("/assets/logo.jpeg")).status, 200);
  for (const p of ["/techmunda.db", "/db.js", "/lib/config.js", "/package.json",
    "/TechMunda_Leads_1000.xlsx", "/.env.example", "/uploads/cvs/.gitkeep"]) {
    assert.notEqual((await request(site).get(p)).status, 200, `${p} must not be served`);
  }
});

test("anyone can submit an inquiry, but only admins can list them", async () => {
  await db.ready;

  const created = await request(app).post("/api/inquiries").send({
    name: "Test Visitor",
    email: "visitor@example.com",
    message: "Hello from the contact form",
  });
  assert.equal(created.status, 201);

  const anon = await request(app).get("/api/inquiries");
  assert.equal(anon.status, 401);
  assert.ok(!JSON.stringify(anon.body).includes("visitor@example.com"));

  await db.createAdmin({
    username: "inquiryadmin",
    passwordHash: await hashPassword("SuperSecret1!"),
  });
  const agent = request.agent(app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: "inquiryadmin", password: "SuperSecret1!" });
  assert.equal(login.status, 200);

  const listed = await agent.get("/api/inquiries");
  assert.equal(listed.status, 200);
  assert.ok(listed.body.some((row) => row.email === "visitor@example.com"));
});
