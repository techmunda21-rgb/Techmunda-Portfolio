const store = new Map();

function prune(key, windowMs) {
  const now = Date.now();
  const bucket = store.get(key) || [];
  const fresh = bucket.filter((t) => now - t < windowMs);
  store.set(key, fresh);
  return fresh;
}

function rateLimit({ windowMs, max, keyFn }) {
  return (req, res, next) => {
    const key = keyFn(req);
    const hits = prune(key, windowMs);
    if (hits.length >= max) {
      return res.status(429).json({
        error: "Too many requests. Please try again later.",
      });
    }
    hits.push(Date.now());
    store.set(key, hits);
    return next();
  };
}

function getClientIp(req) {
  const xf = req.headers["x-forwarded-for"];
  if (typeof xf === "string" && xf.length) return xf.split(",")[0].trim();
  return req.ip || req.connection?.remoteAddress || "unknown";
}

module.exports = { rateLimit, getClientIp };
