/**
 * Publish error model shared by all adapters and the worker.
 *
 *   retryable       worker may try again (429, 5xx before anything was created)
 *   code
 *     'validation'      content breaks a platform rule; fix the draft
 *     'reconnect'       token expired/revoked; user must reconnect the account
 *     'rate_limited'    429; retry after retryAfterMs
 *     'unknown_outcome' timeout/network error after the request was sent: the
 *                       post MAY exist, so we never retry automatically
 *     'platform'        any other platform error (message shown to the user)
 */
const { ExternalApiError } = require('../lib/httpClient');

class PublishError extends Error {
  constructor(message, { code = 'platform', retryable = false, retryAfterMs = null, status = 0, raw = null } = {}) {
    super(message);
    this.name = 'PublishError';
    this.code = code;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.status = status;
    this.raw = raw;
  }
}

/**
 * Convert an ExternalApiError from a *publish* request into a PublishError.
 * @param {Error} err
 * @param {{isAuthError?:(err)=>boolean, isRateLimit?:(err)=>boolean}} hooks
 */
function toPublishError(err, hooks = {}) {
  if (err instanceof PublishError) return err;
  if (!(err instanceof ExternalApiError)) {
    return new PublishError(err.message || 'Unexpected publishing error.', { code: 'platform' });
  }
  const base = { status: err.status, raw: err.body, retryAfterMs: err.retryAfterMs };

  if (err.status === 0) {
    return new PublishError(
      `${err.message} The post may or may not have been created: check the account before retrying.`,
      { ...base, code: 'unknown_outcome', retryable: false }
    );
  }
  if ((hooks.isAuthError && hooks.isAuthError(err)) || err.status === 401) {
    return new PublishError(`${err.message} Reconnect the account and try again.`, { ...base, code: 'reconnect' });
  }
  if ((hooks.isRateLimit && hooks.isRateLimit(err)) || err.status === 429) {
    return new PublishError(err.message, { ...base, code: 'rate_limited', retryable: true });
  }
  if (err.status >= 500) {
    return new PublishError(err.message, { ...base, code: 'platform', retryable: true });
  }
  return new PublishError(err.message, { ...base, code: 'platform', retryable: false });
}

module.exports = { PublishError, toPublishError };
