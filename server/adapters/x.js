/**
 * X (Twitter) adapter: API v2 with OAuth 2.0 Authorization Code + PKCE (S256).
 *
 *   1. code_verifier (random, 43-128 chars) + code_challenge = BASE64URL(SHA256(verifier))
 *   2. https://twitter.com/i/oauth2/authorize
 *   3. POST https://api.twitter.com/2/oauth2/token -> access_token (~2 h) + refresh_token
 *   4. GET  https://api.twitter.com/2/users/me -> user id + username
 *
 * Publishing: POST https://api.twitter.com/2/tweets { text }
 * Refresh tokens ROTATE: every refresh returns a new refresh_token that must
 * be stored (the old one stops working). The token service serialises refreshes
 * with a row lock so two workers never race.
 *
 * Confidential clients (X_CLIENT_SECRET set) authenticate the token endpoint
 * with HTTP Basic; public clients send client_id in the body only.
 */
const crypto = require('crypto');
const { requestJson, ExternalApiError } = require('../lib/httpClient');
const { PublishError, toPublishError } = require('./errors');
const { xWeightedLength } = require('../lib/platformRules');

const SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'offline.access'];
const REQUIRED = ['X_CLIENT_ID', 'X_REDIRECT_URI'];
const missingConfig = () => REQUIRED.filter((k) => !process.env[k]);
const isConfigured = () => missingConfig().length === 0;

const API = 'https://api.twitter.com/2';

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function createPkcePair() {
  const verifier = base64url(crypto.randomBytes(64)); // 86 chars, within 43-128
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function xMessage(status, body) {
  if (body && typeof body === 'object') {
    if (body.error_description) return body.error_description;
    if (body.detail) return body.detail;
    if (Array.isArray(body.errors) && body.errors[0]) return body.errors[0].message || body.errors[0].detail;
    if (body.title) return body.title;
    if (body.error) return String(body.error);
  }
  return `HTTP ${status}`;
}

/**
 * X answers an invalid/expired user token with 401, or with 403
 * "unsupported-authentication" (it treats an unknown bearer as app-only).
 * Both mean the user must reconnect.
 */
function isAuthError(err) {
  if (err.status === 401) return true;
  const type = err.body && typeof err.body === 'object' ? String(err.body.type || '') : '';
  return err.status === 403 && /unsupported-authentication/.test(type);
}

function tokenRequestAuth() {
  if (process.env.X_CLIENT_SECRET) {
    const basic = Buffer.from(`${process.env.X_CLIENT_ID}:${process.env.X_CLIENT_SECRET}`).toString('base64');
    return { Authorization: `Basic ${basic}` };
  }
  return {};
}

function buildAuthUrl({ state, codeChallenge }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.X_CLIENT_ID,
    redirect_uri: process.env.X_REDIRECT_URI,
    scope: SCOPES.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://twitter.com/i/oauth2/authorize?${params.toString()}`;
}

function tokenFields(data) {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || null,
    token_expiry: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
  };
}

async function exchangeCode({ code, codeVerifier }) {
  const { data } = await requestJson(`${API}/oauth2/token`, {
    method: 'POST',
    label: 'X',
    headers: tokenRequestAuth(),
    form: {
      code,
      grant_type: 'authorization_code',
      redirect_uri: process.env.X_REDIRECT_URI,
      code_verifier: codeVerifier,
      client_id: process.env.X_CLIENT_ID,
    },
    retries: 1,
    errorMessage: xMessage,
  });
  const tokens = tokenFields(data);

  const { data: me } = await requestJson(`${API}/users/me`, {
    label: 'X',
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    retries: 2,
    errorMessage: xMessage,
  });
  const user = me && me.data;
  if (!user || !user.id) throw new ExternalApiError('X: /2/users/me did not return a user.', { status: 502 });

  return [
    {
      platform: 'x',
      account_id: user.id,
      account_name: `@${user.username}`,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expiry: tokens.token_expiry,
      metadata: { username: user.username, name: user.name, scopes: data.scope || SCOPES.join(' ') },
    },
  ];
}

async function refresh({ refreshToken }) {
  const { data } = await requestJson(`${API}/oauth2/token`, {
    method: 'POST',
    label: 'X',
    headers: tokenRequestAuth(),
    form: {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: process.env.X_CLIENT_ID,
    },
    retries: 1,
    errorMessage: xMessage,
  });
  const tokens = tokenFields(data);
  // Rotation: always keep the NEW refresh token.
  return { access_token: tokens.access_token, refresh_token: tokens.refresh_token, token_expiry: tokens.token_expiry };
}

async function publish({ connection, accessToken, content }) {
  const length = xWeightedLength(content.body);
  if (length > 280) {
    throw new PublishError(`X allows 280 characters; this post counts as ${length}. Shorten it and try again.`, {
      code: 'validation',
    });
  }
  try {
    const { data } = await requestJson(`${API}/tweets`, {
      method: 'POST',
      label: 'X',
      headers: { Authorization: `Bearer ${accessToken}` },
      json: { text: content.body },
      retries: 0,
      timeoutMs: 25000,
      errorMessage: xMessage,
    });
    const id = data && data.data && data.data.id;
    if (!id) throw new ExternalApiError('X: tweet created but no id was returned.', { status: 502, body: data });
    const username = (connection.metadata && connection.metadata.username) || 'i';
    return {
      platform_post_id: id,
      post_url: username === 'i' ? `https://x.com/i/web/status/${id}` : `https://x.com/${username}/status/${id}`,
      raw: data,
    };
  } catch (err) {
    throw toPublishError(err, { isAuthError });
  }
}

module.exports = {
  key: 'x',
  label: 'X (Twitter)',
  platforms: ['x'],
  usesPkce: true,
  supportsRefresh: true,
  missingConfig,
  isConfigured,
  buildAuthUrl,
  exchangeCode,
  refresh,
  publish,
  createPkcePair,
  isAuthError,
};
