/**
 * Access-token lifecycle for platform connections.
 *
 *  - Decrypts tokens only in memory, right before an API call.
 *  - Refreshes LinkedIn / X tokens that expire within 5 minutes. The
 *    connection row is locked (SELECT ... FOR UPDATE) during the refresh so
 *    two workers never race. Important for X, whose refresh tokens rotate.
 *  - Meta has no refresh token: an expired token flags needs_reconnect.
 */
const { query, withTransaction } = require('../db');
const { encrypt, decrypt } = require('../crypto');
const { adapterForPlatform } = require('../adapters');
const { PublishError } = require('../adapters/errors');
const { ExternalApiError } = require('../lib/httpClient');

const REFRESH_WINDOW_MS = 5 * 60 * 1000;

async function markNeedsReconnect(connectionId, reason) {
  await query(
    `UPDATE platform_connections
     SET needs_reconnect = TRUE,
         metadata = metadata || jsonb_build_object('reconnect_reason', $2::text),
         updated_at = NOW()
     WHERE id = $1`,
    [connectionId, String(reason || 'Token expired or revoked').slice(0, 300)]
  );
}

/**
 * @returns {Promise<{connection: object, accessToken: string}>}
 * @throws PublishError(code 'reconnect')
 */
async function getAccessToken(connectionId) {
  let reconnectReason = null;

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM platform_connections WHERE id = $1 FOR UPDATE', [connectionId]);
    const row = rows[0];
    if (!row) throw new PublishError('The connected account was removed. Reconnect it and try again.', { code: 'reconnect' });
    if (row.needs_reconnect) {
      throw new PublishError(
        `${row.account_name || row.platform} needs to be reconnected (${(row.metadata && row.metadata.reconnect_reason) || 'token expired'}).`,
        { code: 'reconnect' }
      );
    }

    const adapter = adapterForPlatform(row.platform);
    const connection = {
      id: row.id,
      brand_id: row.brand_id,
      platform: row.platform,
      account_id: row.account_id,
      account_name: row.account_name,
      metadata: row.metadata || {},
    };
    const expiryMs = row.token_expiry ? new Date(row.token_expiry).getTime() : null;
    const expired = expiryMs !== null && expiryMs <= Date.now();
    const expiringSoon = expiryMs !== null && expiryMs - Date.now() < REFRESH_WINDOW_MS;

    if (expiringSoon && adapter.supportsRefresh && row.refresh_token_encrypted) {
      try {
        const refreshed = await adapter.refresh({ refreshToken: decrypt(row.refresh_token_encrypted) });
        await client.query(
          `UPDATE platform_connections
           SET access_token_encrypted = $2,
               refresh_token_encrypted = COALESCE($3, refresh_token_encrypted),
               token_expiry = $4, needs_reconnect = FALSE, updated_at = NOW()
           WHERE id = $1`,
          [row.id, encrypt(refreshed.access_token), encrypt(refreshed.refresh_token), refreshed.token_expiry]
        );
        return { connection, accessToken: refreshed.access_token };
      } catch (err) {
        if (err instanceof ExternalApiError && err.status >= 400 && err.status < 500) {
          reconnectReason = `Token refresh was rejected: ${err.message}`;
          return null;
        }
        // Network / 5xx: let the worker retry later.
        throw new PublishError(`Could not refresh the ${adapter.label} token: ${err.message}`, {
          code: 'platform',
          retryable: true,
        });
      }
    }

    if (expired) {
      reconnectReason = adapter.supportsRefresh
        ? 'Access token expired and no refresh token is available'
        : 'Access token expired (Meta tokens cannot be refreshed)';
      return null;
    }

    return { connection, accessToken: decrypt(row.access_token_encrypted) };
  });

  if (!result) {
    await markNeedsReconnect(connectionId, reconnectReason);
    throw new PublishError(`${reconnectReason}. Reconnect the account and try again.`, { code: 'reconnect' });
  }
  return result;
}

module.exports = { getAccessToken, markNeedsReconnect };
