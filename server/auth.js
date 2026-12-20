/**
 * Authentication: password hashing (scrypt), JWT issue/verify and Express
 * middleware.
 *
 *   requireAuth   401 unless a valid "Authorization: Bearer <jwt>" is sent
 *   optionalAuth  sets req.user when a valid token is sent, otherwise continues
 */
const crypto = require('crypto');
const { promisify } = require('util');
const jwt = require('jsonwebtoken');
const { query } = require('./db');
const { HttpError } = require('./lib/http');

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const TOKEN_TTL = process.env.JWT_EXPIRES_IN || '7d';

function isAuthConfigured() {
  return (process.env.JWT_SECRET || '').length >= 32;
}

function getSecret() {
  if (!isAuthConfigured()) {
    throw new HttpError(503, 'JWT_SECRET is missing or shorter than 32 characters. Set it in .env.');
  }
  return process.env.JWT_SECRET;
}

/** scrypt$N$r$p$saltB64$hashB64 */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function signToken(user) {
  return jwt.sign({ sub: String(user.id), email: user.email }, getSecret(), {
    expiresIn: TOKEN_TTL,
    algorithm: 'HS256',
  });
}

async function userFromRequest(req) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;

  let payload;
  try {
    payload = jwt.verify(match[1], getSecret(), { algorithms: ['HS256'] });
  } catch (err) {
    throw new HttpError(401, err.name === 'TokenExpiredError' ? 'Session expired. Sign in again.' : 'Invalid token.');
  }

  const { rows } = await query('SELECT id, email, created_at FROM users WHERE id = $1', [Number(payload.sub)]);
  if (!rows[0]) throw new HttpError(401, 'Account no longer exists.');
  return rows[0];
}

function requireAuth(req, res, next) {
  userFromRequest(req)
    .then((user) => {
      if (!user) throw new HttpError(401, 'Authentication required.');
      req.user = user;
      next();
    })
    .catch(next);
}

function optionalAuth(req, res, next) {
  const hasHeader = /^Bearer\s+/i.test(req.get('authorization') || '');
  if (!hasHeader) return next();
  return userFromRequest(req)
    .then((user) => {
      req.user = user;
      next();
    })
    .catch(next);
}

module.exports = {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  optionalAuth,
  isAuthConfigured,
};
