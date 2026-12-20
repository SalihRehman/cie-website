/**
 * Tiny in-memory fixed-window rate limiter (single process). Good enough to
 * slow down password guessing on one server; use a shared store (Redis) if you
 * run several API instances.
 */
const { HttpError } = require('./http');

function rateLimit({ windowMs, max, key }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return next(new HttpError(429, 'Too many attempts. Try again in a few minutes.'));
    }
    return next();
  };
}

module.exports = { rateLimit };
