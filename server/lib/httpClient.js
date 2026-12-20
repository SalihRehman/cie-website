/**
 * Outbound HTTP for platform and AI APIs (Node 18+ global fetch).
 *
 *  - Per-request timeout (AbortController).
 *  - Optional automatic retries for 429 / 5xx with exponential backoff that
 *    honours Retry-After. Use retries ONLY for requests that are safe to
 *    repeat (token exchanges, reads, AI calls). Publishing calls pass
 *    retries: 0 and let the publish worker decide, so a timeout never turns
 *    into a duplicate post.
 *  - Errors never include the request URL, headers or body, because those can
 *    carry access tokens or client secrets.
 */

class ExternalApiError extends Error {
  /**
   * @param {string} message           human readable, safe to show in the UI
   * @param {object} opts
   * @param {number} opts.status       HTTP status (0 = network/timeout)
   * @param {*}      opts.body         parsed response body (for audit logs)
   * @param {number} [opts.retryAfterMs]
   * @param {boolean} [opts.retryable]
   * @param {string} [opts.code]       machine code, e.g. 'timeout', 'auth', 'rate_limited'
   */
  constructor(message, { status = 0, body = null, retryAfterMs = null, retryable = false, code = null } = {}) {
    super(message);
    this.name = 'ExternalApiError';
    this.status = status;
    this.body = body;
    this.retryAfterMs = retryAfterMs;
    this.retryable = retryable;
    this.code = code;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry-After is either seconds or an HTTP date. */
function parseRetryAfter(headers) {
  const raw = headers && headers.get && headers.get('retry-after');
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const date = Date.parse(raw);
    if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  }
  // X sends a unix timestamp for when the window resets.
  const reset = headers && headers.get && headers.get('x-rate-limit-reset');
  if (reset && Number.isFinite(Number(reset))) return Math.max(0, Number(reset) * 1000 - Date.now());
  return null;
}

function defaultMessage(status, body) {
  if (body && typeof body === 'object') {
    if (body.error && typeof body.error === 'object' && body.error.message) return body.error.message;
    if (typeof body.error === 'string') return body.error_description || body.error;
    if (body.message) return body.message;
    if (body.detail) return body.detail;
    if (Array.isArray(body.errors) && body.errors[0]) return body.errors[0].message || body.errors[0].detail;
  }
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 300);
  return `HTTP ${status}`;
}

/**
 * @param {string} url
 * @param {object} [opts]
 * @param {string} [opts.method]
 * @param {object} [opts.headers]
 * @param {object} [opts.json]        JSON body
 * @param {object} [opts.form]        application/x-www-form-urlencoded body
 * @param {FormData} [opts.multipart] multipart/form-data body (fetch sets the boundary)
 * @param {number} [opts.timeoutMs]   default 20000
 * @param {number} [opts.retries]     default 0
 * @param {string} [opts.label]       service name for error messages, e.g. "LinkedIn"
 * @param {Function} [opts.errorMessage] (status, body) => string
 * @returns {Promise<{status:number, data:*, headers:Headers}>}
 */
async function requestJson(url, opts = {}) {
  const {
    method = 'GET',
    headers = {},
    json,
    form,
    multipart,
    timeoutMs = 20000,
    retries = 0,
    label = 'Remote API',
    errorMessage = defaultMessage,
  } = opts;

  const finalHeaders = { Accept: 'application/json', ...headers };
  let body;
  if (json !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form !== undefined) {
    finalHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(
      Object.entries(form).filter(([, v]) => v !== undefined && v !== null)
    ).toString();
  } else if (multipart !== undefined) {
    body = multipart;
  }

  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(url, { method, headers: finalHeaders, body, signal: controller.signal });
    } catch (err) {
      clearTimeout(timer);
      const timedOut = err.name === 'AbortError';
      const error = new ExternalApiError(
        timedOut ? `${label} did not respond within ${Math.round(timeoutMs / 1000)}s.` : `Could not reach ${label}.`,
        { status: 0, retryable: true, code: timedOut ? 'timeout' : 'network' }
      );
      if (attempt < retries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw error;
    }
    clearTimeout(timer);

    const text = await response.text();
    let data = text;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        data = text;
      }
    } else {
      data = null;
    }

    if (response.ok) return { status: response.status, data, headers: response.headers };

    const retryAfterMs = parseRetryAfter(response.headers);
    const retryable = response.status === 429 || response.status >= 500;
    if (retryable && attempt < retries) {
      const backoff = Math.min(30000, 1000 * 2 ** attempt + Math.floor(Math.random() * 250));
      await sleep(Math.min(60000, retryAfterMs !== null ? Math.max(retryAfterMs, 500) : backoff));
      continue;
    }

    let code = null;
    if (response.status === 401) code = 'auth';
    else if (response.status === 429) code = 'rate_limited';
    else if (response.status === 403) code = 'forbidden';

    throw new ExternalApiError(`${label}: ${errorMessage(response.status, data)}`, {
      status: response.status,
      body: data,
      retryAfterMs,
      retryable,
      code,
    });
  }
}

module.exports = { requestJson, ExternalApiError, parseRetryAfter, sleep };
