/**
 * OAuth connections. Mounted at /api.
 *
 *   GET    /api/oauth/status                        which platforms are configured (no secrets)
 *   GET    /api/oauth/:platform/connect?brandId=1   (JWT) -> { url } to send the browser to
 *   GET    /api/oauth/:platform/callback            platform redirect target (state-verified)
 *   GET    /api/brands/:brandId/connections         (JWT) list, never includes tokens
 *   DELETE /api/connections/:id                     (JWT)
 *
 * The connect endpoint returns a URL instead of redirecting because the
 * browser cannot attach the JWT to a top-level navigation. The callback is
 * authenticated by the single-use `state` row (CSRF protection), which also
 * stores the PKCE verifier for X.
 */
const crypto = require('crypto');
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler } = require('../lib/http');
const { requireAuth } = require('../auth');
const { encrypt, decrypt, isEncryptionConfigured } = require('../crypto');
const { loadOwnedBrand, loadOwnedConnection } = require('../lib/access');
const { audit } = require('../lib/audit');
const { adapterForKey, describeAdapters, OAUTH_KEYS } = require('../adapters');

const router = express.Router();
const STATE_TTL_MINUTES = 15;

const frontendUrl = () => (process.env.FRONTEND_URL || process.env.CLIENT_ORIGIN || 'http://localhost:3000').split(',')[0].trim().replace(/\/$/, '');

function adapterOr404(key) {
  const adapter = adapterForKey(String(key).toLowerCase());
  if (!adapter) throw new HttpError(404, `Unknown platform "${key}". Use one of: ${OAUTH_KEYS.join(', ')}.`);
  return adapter;
}

const SAFE_METADATA = ['page_id', 'page_name', 'ig_user_id', 'username', 'name', 'person_urn', 'picture', 'reconnect_reason', 'scopes'];
function publicConnection(row) {
  const metadata = {};
  for (const key of SAFE_METADATA) if (row.metadata && row.metadata[key] != null) metadata[key] = row.metadata[key];
  const expiry = row.token_expiry ? new Date(row.token_expiry) : null;
  let status = 'active';
  if (row.needs_reconnect) status = 'needs_reconnect';
  else if (expiry && expiry.getTime() < Date.now() && !row.has_refresh) status = 'expired';
  else if (expiry && expiry.getTime() - Date.now() < 7 * 24 * 3600 * 1000 && !row.has_refresh) status = 'expiring';
  return {
    id: row.id,
    brand_id: row.brand_id,
    platform: row.platform,
    account_id: row.account_id,
    account_name: row.account_name,
    token_expiry: row.token_expiry,
    can_refresh: row.has_refresh,
    needs_reconnect: row.needs_reconnect,
    status,
    metadata,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// GET /api/oauth/status
router.get('/oauth/status', requireAuth, (req, res) => {
  res.json({ encryption_configured: isEncryptionConfigured(), platforms: describeAdapters() });
});

// GET /api/oauth/:platform/connect?brandId=1
router.get(
  '/oauth/:platform/connect',
  requireAuth,
  asyncHandler(async (req, res) => {
    const adapter = adapterOr404(req.params.platform);
    const brandId = parseId(req.query.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);

    if (!adapter.isConfigured()) {
      throw new HttpError(503, `${adapter.label} is not configured. Set ${adapter.missingConfig().join(', ')} in .env and restart the API.`);
    }
    if (!isEncryptionConfigured()) {
      throw new HttpError(503, 'ENCRYPTION_KEY is missing or invalid; tokens cannot be stored safely. Set it in .env first.');
    }

    const state = crypto.randomBytes(32).toString('base64url');
    let codeVerifier = null;
    let codeChallenge = null;
    if (adapter.usesPkce) {
      const pair = adapter.createPkcePair();
      codeVerifier = pair.verifier;
      codeChallenge = pair.challenge;
    }

    await query(`DELETE FROM oauth_states WHERE created_at < NOW() - INTERVAL '1 day'`);
    await query(
      `INSERT INTO oauth_states (state, platform, brand_id, user_id, code_verifier) VALUES ($1, $2, $3, $4, $5)`,
      [state, adapter.key, brandId, req.user.id, codeVerifier ? encrypt(codeVerifier) : null]
    );
    res.json({ url: adapter.buildAuthUrl({ state, codeChallenge }) });
  })
);

// GET /api/oauth/:platform/callback?code=...&state=...
router.get('/oauth/:platform/callback', async (req, res) => {
  const key = String(req.params.platform).toLowerCase();
  const back = (brandId, params) => {
    const path = brandId ? `/brands/${brandId}/connections` : '/dashboard';
    res.redirect(302, `${frontendUrl()}${path}?${new URLSearchParams(params).toString()}`);
  };

  let stateRow = null;
  try {
    const adapter = adapterForKey(key);
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!adapter || !state) return back(null, { oauth: key, error: 'Invalid OAuth callback.' });

    // Single use: delete and return in one statement.
    const { rows } = await query(
      `DELETE FROM oauth_states WHERE state = $1 AND platform = $2 RETURNING *`,
      [state, adapter.key]
    );
    stateRow = rows[0];
    if (!stateRow) return back(null, { oauth: key, error: 'OAuth session not found or already used. Start the connection again.' });
    if (Date.now() - new Date(stateRow.created_at).getTime() > STATE_TTL_MINUTES * 60 * 1000) {
      return back(stateRow.brand_id, { oauth: key, error: 'OAuth session expired. Start the connection again.' });
    }

    if (req.query.error) {
      const reason = String(req.query.error_description || req.query.error).slice(0, 200);
      await audit({ query }, { userId: stateRow.user_id, action: 'oauth.denied', entity: 'brand', entityId: stateRow.brand_id, payload: { platform: key, reason } });
      return back(stateRow.brand_id, { oauth: key, error: `Authorization was not granted: ${reason}` });
    }
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) return back(stateRow.brand_id, { oauth: key, error: 'Missing authorization code.' });

    const connections = await adapter.exchangeCode({
      code,
      codeVerifier: stateRow.code_verifier ? decrypt(stateRow.code_verifier) : null,
    });

    await withTransaction(async (client) => {
      for (const c of connections) {
        await client.query(
          `INSERT INTO platform_connections
             (brand_id, platform, account_id, account_name, access_token_encrypted, refresh_token_encrypted,
              token_expiry, needs_reconnect, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8::jsonb)
           ON CONFLICT (brand_id, platform, account_id) DO UPDATE SET
             account_name = EXCLUDED.account_name,
             access_token_encrypted = EXCLUDED.access_token_encrypted,
             refresh_token_encrypted = COALESCE(EXCLUDED.refresh_token_encrypted, platform_connections.refresh_token_encrypted),
             token_expiry = EXCLUDED.token_expiry,
             needs_reconnect = FALSE,
             metadata = EXCLUDED.metadata,
             updated_at = NOW()`,
          [
            stateRow.brand_id,
            c.platform,
            String(c.account_id),
            String(c.account_name || '').slice(0, 200),
            encrypt(c.access_token),
            encrypt(c.refresh_token),
            c.token_expiry,
            JSON.stringify(c.metadata || {}),
          ]
        );
      }
      await audit(client, {
        userId: stateRow.user_id,
        action: 'oauth.connected',
        entity: 'brand',
        entityId: stateRow.brand_id,
        payload: {
          platform: key,
          accounts: connections.map((c) => ({ platform: c.platform, account_id: c.account_id, account_name: c.account_name })),
        },
      });
    });

    return back(stateRow.brand_id, { oauth: key, connected: String(connections.length) });
  } catch (err) {
    // Log the message only (never request data: it may include the code).
    console.error(`[oauth] ${key} callback failed:`, err.message);
    if (stateRow) {
      await audit({ query }, {
        userId: stateRow.user_id,
        action: 'oauth.failed',
        entity: 'brand',
        entityId: stateRow.brand_id,
        payload: { platform: key, error: err.message, status: err.status || null },
      }).catch(() => {});
    }
    return back(stateRow ? stateRow.brand_id : null, { oauth: key, error: String(err.message || 'Connection failed.').slice(0, 300) });
  }
});

// GET /api/brands/:brandId/connections
router.get(
  '/brands/:brandId/connections',
  requireAuth,
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);
    const { rows } = await query(
      `SELECT id, brand_id, platform, account_id, account_name, token_expiry, needs_reconnect, metadata,
              (refresh_token_encrypted IS NOT NULL) AS has_refresh, created_at, updated_at
       FROM platform_connections WHERE brand_id = $1 ORDER BY platform, account_name`,
      [brandId]
    );
    res.json({ data: rows.map(publicConnection), count: rows.length });
  })
);

// DELETE /api/connections/:id
router.delete(
  '/connections/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const connection = await loadOwnedConnection({ query }, id, req.user.id);
    await withTransaction(async (client) => {
      // Scheduled jobs for this account can no longer run.
      await client.query(
        `UPDATE publish_jobs SET status = 'CANCELLED', last_error = 'Account disconnected', updated_at = NOW()
         WHERE platform_connection_id = $1 AND status = 'SCHEDULED'`,
        [id]
      );
      await client.query(
        `UPDATE generated_contents g SET status = 'APPROVED', updated_at = NOW()
         FROM publish_jobs j
         WHERE j.generated_content_id = g.id AND j.platform_connection_id = $1
           AND j.status = 'CANCELLED' AND g.status = 'SCHEDULED'`,
        [id]
      );
      await client.query('DELETE FROM platform_connections WHERE id = $1', [id]);
      await audit(client, {
        userId: req.user.id,
        action: 'oauth.disconnected',
        entity: 'platform_connection',
        entityId: id,
        payload: { platform: connection.platform, account_id: connection.account_id, account_name: connection.account_name },
      });
    });
    res.status(204).end();
  })
);

module.exports = router;
