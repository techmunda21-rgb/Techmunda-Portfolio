const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const config = require("./config");

const COOKIE_NAME = "tm_hiring_session";

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", config.SESSION_SECRET)
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

function verify(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const expected = crypto
    .createHmac("sha256", config.SESSION_SECRET)
    .update(body)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function createSessionToken(admin) {
  return sign({
    sub: admin.id,
    username: admin.username,
    role: admin.role || "hiring_admin",
    exp: Date.now() + config.SESSION_TTL_MS,
  });
}

function setSessionCookie(res, token) {
  const maxAge = Math.floor(config.SESSION_TTL_MS / 1000);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: maxAge * 1000,
    path: "/",
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

function requireAdmin(req, res, next) {
  const token = (req.cookies && req.cookies[COOKIE_NAME]) || null;
  const payload = verify(token);
  if (!payload || payload.role !== "hiring_admin") {
    return res.status(401).json({ error: "Unauthorized." });
  }
  req.admin = {
    id: payload.sub,
    username: payload.username,
    role: payload.role,
  };
  return next();
}

async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

module.exports = {
  COOKIE_NAME,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  requireAdmin,
  hashPassword,
  comparePassword,
  verify,
};
