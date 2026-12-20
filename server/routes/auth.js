/**
 * /api/auth
 *
 *   POST /register   { email, password }  -> { token, user }
 *   POST /login      { email, password }  -> { token, user }
 *   GET  /me         (JWT)                -> { user }
 */
const express = require('express');
const { query } = require('../db');
const { HttpError, asyncHandler } = require('../lib/http');
const { hashPassword, verifyPassword, signToken, requireAuth, isAuthConfigured } = require('../auth');
const { audit } = require('../lib/audit');
const { rateLimit } = require('../lib/rateLimit');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  key: (req) => `${req.ip}|${String((req.body && req.body.email) || '').toLowerCase()}`,
});

function readCredentials(body) {
  const email = String((body && body.email) || '').trim().toLowerCase();
  const password = String((body && body.password) || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, 'Enter a valid email address.');
  }
  return { email, password };
}

function ensureConfigured() {
  if (!isAuthConfigured()) {
    throw new HttpError(503, 'Sign-in is not configured: set JWT_SECRET (32+ characters) in .env and restart the API.');
  }
}

router.post(
  '/register',
  limiter,
  asyncHandler(async (req, res) => {
    ensureConfigured();
    const { email, password } = readCredentials(req.body);
    if (password.length < 8 || password.length > 200) {
      throw new HttpError(400, 'Password must be 8 to 200 characters.');
    }
    const hash = await hashPassword(password);
    let user;
    try {
      const { rows } = await query(
        'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
        [email, hash]
      );
      user = rows[0];
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists.');
      throw err;
    }
    await audit({ query }, { userId: user.id, action: 'auth.registered', entity: 'user', entityId: user.id });
    res.status(201).json({ token: signToken(user), user });
  })
);

router.post(
  '/login',
  limiter,
  asyncHandler(async (req, res) => {
    ensureConfigured();
    const { email, password } = readCredentials(req.body);
    const { rows } = await query('SELECT id, email, password_hash, created_at FROM users WHERE email = $1', [email]);
    const row = rows[0];
    // Same message (and similar work) whether the email exists or not.
    const ok = row ? await verifyPassword(password, row.password_hash) : await hashPassword(password).then(() => false);
    if (!ok) throw new HttpError(401, 'Incorrect email or password.');
    const user = { id: row.id, email: row.email, created_at: row.created_at };
    await audit({ query }, { userId: user.id, action: 'auth.login', entity: 'user', entityId: user.id });
    res.json({ token: signToken(user), user });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
