/**
 * LinkedIn adapter: personal profile posting.
 *
 * OAuth 2.0 authorization code (scopes: openid profile w_member_social)
 *   1. https://www.linkedin.com/oauth/v2/authorization
 *   2. POST https://www.linkedin.com/oauth/v2/accessToken -> access_token (~60 days)
 *      (+ refresh_token only for apps LinkedIn enabled for refresh tokens)
 *   3. GET https://api.linkedin.com/v2/userinfo -> sub -> urn:li:person:{sub}
 *
 * Publishing: POST https://api.linkedin.com/rest/posts (Posts API).
 * The post URN comes back in the x-restli-id header.
 *
 * LINKEDIN_API_VERSION (YYYYMM). LinkedIn keeps each monthly version for about
 * a year, so the default is computed as "three months ago". Pin it once you
 * have tested against a specific version.
 */
const { requestJson, ExternalApiError } = require('../lib/httpClient');
const { toPublishError } = require('./errors');

const SCOPES = ['openid', 'profile', 'w_member_social'];
const REQUIRED = ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET', 'LINKEDIN_REDIRECT_URI'];
const missingConfig = () => REQUIRED.filter((k) => !process.env[k]);
const isConfigured = () => missingConfig().length === 0;

function apiVersion() {
  if (/^\d{6}$/.test(process.env.LINKEDIN_API_VERSION || '')) return process.env.LINKEDIN_API_VERSION;
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 3);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function liMessage(status, body) {
  if (body && typeof body === 'object') {
    if (body.message) return `${body.message}${body.serviceErrorCode ? ` (code ${body.serviceErrorCode})` : ''}`;
    if (body.error_description) return body.error_description;
    if (body.error) return String(body.error);
  }
  return `HTTP ${status}`;
}

function buildAuthUrl({ state }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: process.env.LINKEDIN_CLIENT_ID,
    redirect_uri: process.env.LINKEDIN_REDIRECT_URI,
    state,
    scope: SCOPES.join(' '),
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

function tokenFields(data) {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || null,
    token_expiry: data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000) : null,
    refresh_token_expiry: data.refresh_token_expires_in
      ? new Date(Date.now() + Number(data.refresh_token_expires_in) * 1000)
      : null,
  };
}

async function exchangeCode({ code }) {
  const { data } = await requestJson('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    label: 'LinkedIn',
    form: {
      grant_type: 'authorization_code',
      code,
      redirect_uri: process.env.LINKEDIN_REDIRECT_URI,
      client_id: process.env.LINKEDIN_CLIENT_ID,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET,
    },
    retries: 1,
    errorMessage: liMessage,
  });
  const tokens = tokenFields(data);

  const { data: me } = await requestJson('https://api.linkedin.com/v2/userinfo', {
    label: 'LinkedIn',
    headers: { Authorization: `Bearer ${tokens.access_token}` },
    retries: 2,
    errorMessage: liMessage,
  });
  if (!me || !me.sub) throw new ExternalApiError('LinkedIn: userinfo did not return a member id.', { status: 502 });

  return [
    {
      platform: 'linkedin',
      account_id: me.sub,
      account_name: me.name || [me.given_name, me.family_name].filter(Boolean).join(' ') || 'LinkedIn member',
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expiry: tokens.token_expiry,
      metadata: {
        person_urn: `urn:li:person:${me.sub}`,
        picture: me.picture || null,
        refresh_token_expiry: tokens.refresh_token_expiry,
        scopes: data.scope || SCOPES.join(' '),
      },
    },
  ];
}

async function refresh({ refreshToken }) {
  const { data } = await requestJson('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    label: 'LinkedIn',
    form: {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: process.env.LINKEDIN_CLIENT_ID,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET,
    },
    retries: 1,
    errorMessage: liMessage,
  });
  const tokens = tokenFields(data);
  return {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || refreshToken,
    token_expiry: tokens.token_expiry,
  };
}

/**
 * The Posts API "commentary" field uses LinkedIn's little-text format, where
 * these characters are reserved and must be backslash-escaped or the post
 * text can be cut off: \ | { } @ [ ] ( ) < > * _ ~
 * (# is left as-is so hashtags keep working.)
 */
function escapeCommentary(text) {
  return String(text).replace(/[\\|{}@[\]()<>*_~]/g, (ch) => `\\${ch}`);
}

async function publish({ connection, accessToken, content }) {
  const author = (connection.metadata && connection.metadata.person_urn) || `urn:li:person:${connection.account_id}`;
  try {
    const { data, headers } = await requestJson('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      label: 'LinkedIn',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'LinkedIn-Version': apiVersion(),
        'X-Restli-Protocol-Version': '2.0.0',
      },
      json: {
        author,
        commentary: escapeCommentary(content.body),
        visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      },
      retries: 0,
      timeoutMs: 25000,
      errorMessage: liMessage,
    });
    const urn = headers.get('x-restli-id') || (data && data.id);
    if (!urn) throw new ExternalApiError('LinkedIn: post created but no id was returned.', { status: 502, body: data });
    return {
      platform_post_id: urn,
      post_url: `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}/`,
      raw: { id: urn, status: 201, body: data || null, linkedin_version: apiVersion() },
    };
  } catch (err) {
    throw toPublishError(err);
  }
}

module.exports = {
  key: 'linkedin',
  label: 'LinkedIn',
  platforms: ['linkedin'],
  usesPkce: false,
  supportsRefresh: true,
  missingConfig,
  isConfigured,
  buildAuthUrl,
  exchangeCode,
  refresh,
  publish,
  apiVersion,
  escapeCommentary,
};
