/**
 * Publishing engine shared by the API ("publish now") and the worker process.
 *
 * Job lifecycle:
 *   SCHEDULED --claim--> PUBLISHING --success--> PUBLISHED
 *                                   --retryable error, attempts < max--> SCHEDULED (next_attempt_at = backoff)
 *                                   --otherwise--> FAILED
 *   SCHEDULED --cancel--> CANCELLED
 *
 * Guarantees:
 *   - Jobs are claimed with FOR UPDATE SKIP LOCKED, so several workers never
 *     process the same job.
 *   - Idempotency: a content row can have only one live/successful job (unique
 *     index) and one SUCCESS result (unique index). Before calling a platform
 *     the worker checks for an existing SUCCESS result and skips if found.
 *   - A request that timed out after being sent is never retried automatically
 *     (outcome unknown), and jobs stuck in PUBLISHING are failed, not re-run.
 *   - Every attempt is written to publish_results and audit_log with the raw
 *     platform response (tokens are never part of it).
 */
const { query, withTransaction } = require('../db');
const { logEvent, HttpError } = require('../lib/http');
const { audit } = require('../lib/audit');
const { validateForPlatform, effectiveMediaUrl } = require('../lib/platformRules');
const { resolvePosterFile } = require('../lib/posterGenerator');
const { adapterForPlatform } = require('../adapters');
const { PublishError, toPublishError } = require('../adapters/errors');
const tokenService = require('./tokenService');

const BASE_BACKOFF_MS = 60 * 1000;
const MAX_BACKOFF_MS = 60 * 60 * 1000;
const STALE_PUBLISHING_MINUTES = 10;

function backoffMs(attempts, retryAfterMs) {
  const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
  const jitter = Math.floor(Math.random() * 5000);
  return Math.max(exp + jitter, retryAfterMs || 0);
}

/** Pick the connection for a content row: explicit id or the brand's newest usable one. */
async function resolveConnection(db, { brandId, platform, connectionId }) {
  if (connectionId) {
    const { rows } = await db.query(
      `SELECT id, platform, account_name, needs_reconnect FROM platform_connections WHERE id = $1 AND brand_id = $2`,
      [connectionId, brandId]
    );
    if (!rows[0]) throw new HttpError(404, `Connection ${connectionId} not found for this brand.`);
    if (rows[0].platform !== platform) {
      throw new HttpError(400, `Connection ${connectionId} is a ${rows[0].platform} account, but this draft is for ${platform}.`);
    }
    return rows[0];
  }
  const { rows } = await db.query(
    `SELECT id, platform, account_name, needs_reconnect FROM platform_connections
     WHERE brand_id = $1 AND platform = $2
     ORDER BY needs_reconnect ASC, updated_at DESC LIMIT 1`,
    [brandId, platform]
  );
  if (!rows[0]) {
    throw new HttpError(400, `No ${platform} account is connected to this brand. Connect one on the Connections page first.`);
  }
  return rows[0];
}

/**
 * Create a SCHEDULED job for approved (or previously failed) content.
 * Runs inside the caller's transaction; content must be locked by the caller.
 */
async function createJob(client, { content, connectionId, scheduledAt, userId }) {
  try {
    const { rows } = await client.query(
      `INSERT INTO publish_jobs (generated_content_id, platform_connection_id, scheduled_at, status, created_by)
       VALUES ($1, $2, $3, 'SCHEDULED', $4)
       RETURNING *`,
      [content.id, connectionId, scheduledAt, userId]
    );
    await client.query(`UPDATE generated_contents SET status = 'SCHEDULED', updated_at = NOW() WHERE id = $1`, [content.id]);
    return rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw new HttpError(409, 'This content already has a scheduled, running or successful publish job.');
    }
    throw err;
  }
}

async function claimJob(jobId) {
  const { rows } = await query(
    `UPDATE publish_jobs
     SET status = 'PUBLISHING', locked_at = NOW(), attempts = attempts + 1, updated_at = NOW()
     WHERE id = $1 AND status = 'SCHEDULED'
     RETURNING *`,
    [jobId]
  );
  return rows[0] || null;
}

async function claimDueJobs(limit) {
  const { rows } = await query(
    `UPDATE publish_jobs j
     SET status = 'PUBLISHING', locked_at = NOW(), attempts = attempts + 1, updated_at = NOW()
     WHERE j.id IN (
       SELECT id FROM publish_jobs
       WHERE status = 'SCHEDULED' AND COALESCE(next_attempt_at, scheduled_at) <= NOW()
       ORDER BY COALESCE(next_attempt_at, scheduled_at), id
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING j.*`,
    [limit]
  );
  return rows;
}

/** Jobs left in PUBLISHING by a crashed process: outcome unknown, so fail them (never re-post). */
async function recoverStaleJobs() {
  const { rows } = await query(
    `UPDATE publish_jobs
     SET status = 'FAILED', updated_at = NOW(),
         last_error = 'Publishing was interrupted (worker stopped). The post may or may not exist: check the account, then publish again if needed.'
     WHERE status = 'PUBLISHING' AND locked_at < NOW() - ($1 || ' minutes')::interval
     RETURNING id, generated_content_id`,
    [String(STALE_PUBLISHING_MINUTES)]
  );
  for (const job of rows) {
    await query(`UPDATE generated_contents SET status = 'FAILED', updated_at = NOW() WHERE id = $1 AND status = 'PUBLISHING'`, [
      job.generated_content_id,
    ]);
    await audit({ query }, {
      action: 'publish.recovered_stale',
      entity: 'publish_job',
      entityId: job.id,
      payload: { generated_content_id: job.generated_content_id },
    });
  }
  return rows.length;
}

async function loadJobContext(jobId) {
  const { rows } = await query(
    `SELECT j.id AS job_id, j.attempts, j.max_attempts, j.created_by, j.platform_connection_id,
            g.id AS content_id, g.platform, g.body, g.media_url, g.status AS content_status,
            g.poster_url, g.poster_metadata,
            s.id AS source_item_id, s.brand_id
     FROM publish_jobs j
     JOIN generated_contents g ON g.id = j.generated_content_id
     JOIN source_items s ON s.id = g.source_item_id
     WHERE j.id = $1`,
    [jobId]
  );
  return rows[0] || null;
}

async function finalizeSuccess(ctx, outcome, { skipped = false } = {}) {
  return withTransaction(async (client) => {
    let resultRow = null;
    if (!skipped) {
      const { rows } = await client.query(
        `INSERT INTO publish_results
           (publish_job_id, generated_content_id, platform, platform_post_id, post_url, status, raw_response)
         VALUES ($1, $2, $3, $4, $5, 'SUCCESS', $6::jsonb)
         RETURNING *`,
        [ctx.job_id, ctx.content_id, ctx.platform, outcome.platform_post_id, outcome.post_url, JSON.stringify(outcome.raw || {})]
      );
      resultRow = rows[0];
    }
    const { rows: jobRows } = await client.query(
      `UPDATE publish_jobs SET status = 'PUBLISHED', last_error = NULL, locked_at = NULL, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [ctx.job_id]
    );
    await client.query(`UPDATE generated_contents SET status = 'PUBLISHED', updated_at = NOW() WHERE id = $1`, [ctx.content_id]);
    await client.query(`UPDATE source_items SET published_at = COALESCE(published_at, NOW()) WHERE id = $1`, [ctx.source_item_id]);
    await logEvent(client, ctx.source_item_id, 'PUBLISHED', {
      generated_content_id: ctx.content_id,
      platform: ctx.platform,
      post_url: outcome.post_url,
      publish_job_id: ctx.job_id,
      duplicate_skipped: skipped || undefined,
    });
    await audit(client, {
      userId: ctx.created_by,
      action: skipped ? 'publish.skipped_duplicate' : 'publish.attempt',
      entity: 'publish_job',
      entityId: ctx.job_id,
      payload: {
        outcome: 'success',
        attempt: ctx.attempts,
        platform: ctx.platform,
        generated_content_id: ctx.content_id,
        platform_post_id: outcome.platform_post_id,
        post_url: outcome.post_url,
        raw_response: outcome.raw || null,
      },
    });
    return { job: jobRows[0], result: resultRow };
  });
}

async function finalizeFailure(ctx, error) {
  const canRetry = error.retryable && ctx.attempts < ctx.max_attempts;
  const delay = canRetry ? backoffMs(ctx.attempts, error.retryAfterMs) : null;

  return withTransaction(async (client) => {
    const { rows: resultRows } = await client.query(
      `INSERT INTO publish_results
         (publish_job_id, generated_content_id, platform, status, error_message, raw_response)
       VALUES ($1, $2, $3, 'ERROR', $4, $5::jsonb)
       RETURNING *`,
      [
        ctx.job_id,
        ctx.content_id,
        ctx.platform,
        error.message.slice(0, 2000),
        JSON.stringify({ code: error.code, status: error.status || null, body: error.raw || null }),
      ]
    );
    const { rows: jobRows } = await client.query(
      `UPDATE publish_jobs
       SET status = $2, last_error = $3, locked_at = NULL, updated_at = NOW(),
           next_attempt_at = CASE WHEN $4::bigint IS NULL THEN next_attempt_at
                                  ELSE NOW() + ($4::bigint * INTERVAL '1 millisecond') END
       WHERE id = $1 RETURNING *`,
      [ctx.job_id, canRetry ? 'SCHEDULED' : 'FAILED', error.message.slice(0, 2000), delay]
    );
    await client.query(`UPDATE generated_contents SET status = $2, updated_at = NOW() WHERE id = $1`, [
      ctx.content_id,
      canRetry ? 'SCHEDULED' : 'FAILED',
    ]);
    await logEvent(client, ctx.source_item_id, canRetry ? 'PUBLISH_RETRY' : 'PUBLISH_FAILED', {
      generated_content_id: ctx.content_id,
      platform: ctx.platform,
      publish_job_id: ctx.job_id,
      attempt: ctx.attempts,
      error: error.message,
      code: error.code,
      next_attempt_in_seconds: delay ? Math.round(delay / 1000) : undefined,
    });
    await audit(client, {
      userId: ctx.created_by,
      action: 'publish.attempt',
      entity: 'publish_job',
      entityId: ctx.job_id,
      payload: {
        outcome: canRetry ? 'retry_scheduled' : 'failed',
        attempt: ctx.attempts,
        max_attempts: ctx.max_attempts,
        platform: ctx.platform,
        generated_content_id: ctx.content_id,
        error: error.message,
        code: error.code,
        status: error.status || null,
        raw_response: error.raw || null,
      },
    });
    return { job: jobRows[0], result: resultRows[0], error };
  });
}

/**
 * Process one job that has already been claimed (status PUBLISHING).
 * @returns {Promise<{job, result, error?}>}
 */
async function processJob(job) {
  const ctx = await loadJobContext(job.id);
  if (!ctx) return { job, result: null };

  // Idempotency: never post the same content twice.
  const { rows: existing } = await query(
    `SELECT post_url, platform_post_id FROM publish_results WHERE generated_content_id = $1 AND status = 'SUCCESS' LIMIT 1`,
    [ctx.content_id]
  );
  if (existing[0]) {
    return finalizeSuccess(ctx, { ...existing[0], raw: { note: 'already published; skipped' } }, { skipped: true });
  }

  await query(`UPDATE generated_contents SET status = 'PUBLISHING', updated_at = NOW() WHERE id = $1`, [ctx.content_id]);

  try {
    if (!ctx.platform_connection_id) {
      throw new PublishError('The connected account for this job was removed. Reconnect and publish again.', { code: 'reconnect' });
    }
    const validation = validateForPlatform(ctx.platform, { body: ctx.body, mediaUrl: effectiveMediaUrl(ctx) });
    if (!validation.ok) throw new PublishError(validation.errors.join(' '), { code: 'validation' });

    const adapter = adapterForPlatform(ctx.platform);
    const { connection, accessToken } = await tokenService.getAccessToken(ctx.platform_connection_id);
    const outcome = await adapter.publish({
      connection,
      accessToken,
      content: {
        body: ctx.body.trim(),
        media_url: ctx.media_url,
        // Generated poster: Facebook uploads the file; Instagram needs a public https URL.
        poster_file: resolvePosterFile(ctx.poster_metadata && ctx.poster_metadata.file),
        poster_public_url: ctx.poster_url || null,
      },
    });

    try {
      return await finalizeSuccess(ctx, outcome);
    } catch (err) {
      if (err.code === '23505') {
        // A concurrent run recorded success first; record ours as duplicate-safe.
        return finalizeSuccess(ctx, outcome, { skipped: true });
      }
      throw err;
    }
  } catch (err) {
    const error = toPublishError(err);
    if (error.code === 'reconnect' && ctx.platform_connection_id) {
      await tokenService.markNeedsReconnect(ctx.platform_connection_id, error.message);
    }
    return finalizeFailure(ctx, error);
  }
}

/** One worker tick: recover stale jobs, then process due jobs. */
async function runOnce({ limit = 5, log = console } = {}) {
  const recovered = await recoverStaleJobs();
  if (recovered) log.warn(`[worker] Marked ${recovered} interrupted job(s) as FAILED.`);
  await query(`DELETE FROM oauth_states WHERE created_at < NOW() - INTERVAL '1 day'`);

  const jobs = await claimDueJobs(limit);
  const outcomes = [];
  for (const job of jobs) {
    try {
      const outcome = await processJob(job);
      const status = outcome.job ? outcome.job.status : 'UNKNOWN';
      log.log(`[worker] job ${job.id} attempt ${job.attempts}: ${status}${outcome.error ? ` (${outcome.error.message})` : ''}`);
      outcomes.push(outcome);
    } catch (err) {
      log.error(`[worker] job ${job.id} crashed:`, err.message);
    }
  }
  return { processed: jobs.length, recovered, outcomes };
}

module.exports = {
  resolveConnection,
  createJob,
  claimJob,
  claimDueJobs,
  processJob,
  recoverStaleJobs,
  runOnce,
  backoffMs,
};
