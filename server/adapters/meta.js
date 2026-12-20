/**
 * Meta adapter: Facebook Pages + Instagram Business (Graph API).
 *
 * OAuth (Facebook Login for Business, authorization code flow):
 *   1. https://www.facebook.com/{ver}/dialog/oauth
 *   2. code -> short-lived user token -> long-lived user token (~60 days)
 *   3. GET /me/accounts -> Pages + Page access tokens
 *   4. GET /{page-id}?fields=instagram_business_account -> linked IG account
 * One platform_connections row is stored per Page ('facebook') and per linked
 * Instagram business account ('instagram'), each holding the Page token.
 *
 * Publishing:
 *   Facebook:  POST /{page-id}/feed  { message, link? }
 *   Instagram: POST /{ig-user-id}/media { image_url, caption } -> creation_id
 *              (poll status_code until FINISHED), then
 *              POST /{ig-user-id}/media_publish { creation_id }
 *
 * Meta has no refresh token: when a token expires or is revoked (error 190)
 * the connection is flagged needs_reconnect and the UI asks to reconnect.
 *
 * META_GRAPH_VERSION defaults to v23.0. Graph versions are retired about two
 * years after release; set a current one from developers.facebook.com/docs/graph-api/changelog.
 */
const { requestJson, ExternalApiError, sleep } = require('../lib/httpClient');
const fs = require('fs');
const { PublishError, toPublishError } = require('./errors');

const SCOPES = [
  'pages_show_list',
  'pages_manage_posts',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_content_publish',
  'business_management',
];

const version = () => process.env.META_GRAPH_VERSION || 'v23.0';
const graph = (path) => `https://graph.facebook.com/${version()}${path}`;

const REQUIRED = ['META_APP_ID', 'META_APP_SECRET', 'META_REDIRECT_URI'];
const missingConfig = () => REQUIRED.filter((k) => !process.env[k]);
const isConfigured = () => missingConfig().length === 0;

function metaMessage(status, body) {
  const e = body && body.error;
  if (e && e.message) {
    const user = e.error_user_msg ? ` ${e.error_user_msg}` : '';
    return `${e.message}${user} (code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''})`;
  }
  return `HTTP ${status}`;
}

// Graph error codes: 190 = invalid/expired token, 102 = session, 10/200-299 = permission.
const graphCode = (err) => err && err.body && err.body.error && err.body.error.code;
const isAuthError = (err) => [190, 102].includes(graphCode(err));
const isRateLimit = (err) => [4, 17, 32, 613, 80001, 80002].includes(graphCode(err)) || err.status === 429;

function call(path, { method = 'GET', token, form, multipart, retries = 2, timeoutMs = 25000 } = {}) {
  return requestJson(graph(path), {
    method,
    label: 'Meta',
    // The token goes in the Authorization header, not the URL.
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    form,
    multipart,
    retries,
    timeoutMs,
    errorMessage: metaMessage,
  });
}

// ---- OAuth ----------------------------------------------------------------
function buildAuthUrl({ state }) {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID,
    redirect_uri: process.env.META_REDIRECT_URI,
    state,
    response_type: 'code',
    scope: SCOPES.join(','),
  });
  // Facebook Login for Business can use a configuration id instead of scopes.
  if (process.env.META_CONFIG_ID) {
    params.set('config_id', process.env.META_CONFIG_ID);
    params.delete('scope');
  }
  return `https://www.facebook.com/${version()}/dialog/oauth?${params.toString()}`;
}

async function debugTokenExpiry(token) {
  try {
    const appToken = `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`;
    const params = new URLSearchParams({ input_token: token });
    const { data } = await requestJson(graph(`/debug_token?${params.toString()}`), {
      label: 'Meta',
      headers: { Authorization: `Bearer ${appToken}` },
      retries: 1,
      errorMessage: metaMessage,
    });
    const expiresAt = data && data.data && data.data.expires_at;
    return expiresAt ? new Date(expiresAt * 1000) : null; // 0 = never expires
  } catch (err) {
    return null;
  }
}

async function exchangeCode({ code }) {
  // 1) code -> short-lived user token (POST keeps the secret out of URLs)
  const short = await requestJson(graph('/oauth/access_token'), {
    method: 'POST',
    label: 'Meta',
    form: {
      client_id: process.env.META_APP_ID,
      client_secret: process.env.META_APP_SECRET,
      redirect_uri: process.env.META_REDIRECT_URI,
      code,
    },
    retries: 1,
    errorMessage: metaMessage,
  });

  // 2) short-lived -> long-lived user token
  const long = await requestJson(graph('/oauth/access_token'), {
    method: 'POST',
    label: 'Meta',
    form: {
      grant_type: 'fb_exchange_token',
      client_id: process.env.META_APP_ID,
      client_secret: process.env.META_APP_SECRET,
      fb_exchange_token: short.data.access_token,
    },
    retries: 1,
    errorMessage: metaMessage,
  });
  const userToken = long.data.access_token;
  const userExpiry = long.data.expires_in ? new Date(Date.now() + long.data.expires_in * 1000) : null;

  // 3) Pages the user granted, with Page tokens
  const pages = [];
  let next = '/me/accounts?fields=id,name,access_token,tasks&limit=100';
  while (next && pages.length < 500) {
    const { data } = await call(next, { token: userToken });
    pages.push(...(data.data || []));
    const nextUrl = data.paging && data.paging.next;
    next = nextUrl ? nextUrl.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, '') : null;
  }
  if (!pages.length) {
    throw new ExternalApiError(
      'Meta: no Facebook Pages were shared. Reconnect and select at least one Page you manage.',
      { status: 400 }
    );
  }

  const connections = [];
  for (const page of pages) {
    const pageExpiry = (await debugTokenExpiry(page.access_token)) || null;
    connections.push({
      platform: 'facebook',
      account_id: page.id,
      account_name: page.name,
      access_token: page.access_token,
      refresh_token: null,
      token_expiry: pageExpiry,
      metadata: { page_id: page.id, page_name: page.name, user_token_expiry: userExpiry, graph_version: version() },
    });

    // 4) Instagram business account linked to the Page
    try {
      const { data } = await call(`/${page.id}?fields=instagram_business_account{id,username,name}`, {
        token: page.access_token,
      });
      const ig = data.instagram_business_account;
      if (ig && ig.id) {
        connections.push({
          platform: 'instagram',
          account_id: ig.id,
          account_name: ig.username ? `@${ig.username}` : ig.name || `IG ${ig.id}`,
          access_token: page.access_token,
          refresh_token: null,
          token_expiry: pageExpiry,
          metadata: { ig_user_id: ig.id, username: ig.username || null, page_id: page.id, page_name: page.name },
        });
      }
    } catch (err) {
      // A Page without IG (or without permission) is fine: Facebook still works.
    }
  }
  return connections;
}

// ---- Publishing -----------------------------------------------------------
async function publishFacebook({ connection, accessToken, content }) {
  const pageId = connection.account_id;
  try {
    // With a generated poster (and no custom media URL): upload it as a photo post.
    if (content.poster_file && !content.media_url) {
      const bytes = await fs.promises.readFile(content.poster_file);
      const formData = new FormData();
      formData.append('message', content.body);
      formData.append('source', new Blob([bytes], { type: 'image/png' }), 'poster.png');
      const { data } = await call(`/${pageId}/photos`, {
        method: 'POST',
        token: accessToken,
        multipart: formData,
        retries: 0,
        timeoutMs: 60000,
      });
      const postId = data.post_id || data.id;
      const [pid, pidPost] = String(postId).split('_');
      return {
        platform_post_id: postId,
        post_url: pidPost ? `https://www.facebook.com/${pid}/posts/${pidPost}` : `https://www.facebook.com/${data.id}`,
        raw: { ...data, attached_poster: true },
      };
    }

    const { data } = await call(`/${pageId}/feed`, {
      method: 'POST',
      token: accessToken,
      form: { message: content.body, link: content.media_url || undefined },
      retries: 0,
    });
    const [pid, postId] = String(data.id).split('_');
    return {
      platform_post_id: data.id,
      post_url: postId ? `https://www.facebook.com/${pid}/posts/${postId}` : `https://www.facebook.com/${data.id}`,
      raw: data,
    };
  } catch (err) {
    throw toPublishError(err, { isAuthError, isRateLimit });
  }
}

async function publishInstagram({ connection, accessToken, content }) {
  const igId = connection.account_id;
  if (!content.media_url && content.poster_public_url && /^https:\/\//i.test(content.poster_public_url)) {
    // Instagram fetches the image itself, so the poster must be publicly reachable over HTTPS.
    content = { ...content, media_url: content.poster_public_url };
  }
  if (!content.media_url) {
    throw new PublishError('Instagram requires media: add a public https image URL before publishing.', { code: 'validation' });
  }
  try {
    // Step 1: create the media container (safe to repeat; nothing is posted yet).
    const created = await call(`/${igId}/media`, {
      method: 'POST',
      token: accessToken,
      form: { image_url: content.media_url, caption: content.body },
      retries: 2,
    });
    const creationId = created.data.id;

    // Wait for the container to be processed (images are usually instant).
    for (let i = 0; i < 10; i += 1) {
      const { data } = await call(`/${creationId}?fields=status_code,status`, { token: accessToken });
      if (data.status_code === 'FINISHED') break;
      if (data.status_code === 'ERROR' || data.status_code === 'EXPIRED') {
        throw new PublishError(`Instagram could not process the media (${data.status || data.status_code}). Check that media_url is a public JPEG.`, {
          code: 'validation',
          raw: data,
        });
      }
      await sleep(2000);
    }

    // Step 2: publish (not retried automatically).
    const published = await call(`/${igId}/media_publish`, {
      method: 'POST',
      token: accessToken,
      form: { creation_id: creationId },
      retries: 0,
    });
    const mediaId = published.data.id;

    let permalink = null;
    try {
      const { data } = await call(`/${mediaId}?fields=permalink`, { token: accessToken });
      permalink = data.permalink || null;
    } catch (err) {
      // The post exists even if the permalink lookup fails.
    }
    return {
      platform_post_id: mediaId,
      post_url: permalink || `https://www.instagram.com/${connection.metadata && connection.metadata.username ? connection.metadata.username : ''}`,
      raw: { container: created.data, publish: published.data, permalink },
    };
  } catch (err) {
    throw toPublishError(err, { isAuthError, isRateLimit });
  }
}

function publish(args) {
  return args.connection.platform === 'instagram' ? publishInstagram(args) : publishFacebook(args);
}

module.exports = {
  key: 'meta',
  label: 'Meta (Facebook + Instagram)',
  platforms: ['facebook', 'instagram'],
  usesPkce: false,
  supportsRefresh: false,
  missingConfig,
  isConfigured,
  buildAuthUrl,
  exchangeCode,
  publish,
  isAuthError,
};
