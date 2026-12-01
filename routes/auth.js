const express = require("express");
const config = require("../lib/config");
const {
  requireAdmin,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  comparePassword,
} = require("../lib/auth");
const { rateLimit, getClientIp } = require("../lib/rateLimit");
const db = require("../db");

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_LOGIN,
  keyFn: (req) => `login:${getClientIp(req)}`,
});

router.post("/login", loginLimiter, async (req, res) => {
  try {
    await db.ready;
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");
    if (!username || !password) {
      return res.status(400).json({ error: "Username and password are required." });
    }
    const admin = await db.findAdminByUsername(username);
    if (!admin) {
      return res.status(401).json({ error: "Invalid credentials." });
    }
    const ok = await comparePassword(password, admin.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid credentials." });
    }
    const token = createSessionToken(admin);
    setSessionCookie(res, token);
    await db.recordAudit({
      actorId: admin.id,
      actorUsername: admin.username,
      action: "admin.login",
      entityType: "admin",
      entityId: admin.id,
    });
    return res.json({
      ok: true,
      admin: { id: admin.id, username: admin.username, role: admin.role },
    });
  } catch (err) {
    console.error("login error");
    return res.status(500).json({ error: "Login failed." });
  }
});

router.post("/logout", requireAdmin, async (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get("/me", requireAdmin, async (req, res) => {
  res.json({ admin: req.admin });
});

module.exports = router;
