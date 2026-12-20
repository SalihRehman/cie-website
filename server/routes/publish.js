/**
 * Publishing (JWT, user-scoped). Mounted at /api.
 *
 *   POST /api/generated-contents/:id/publish-now   { connection_id? }
 *   POST /api/generated-contents/:id/schedule      { scheduled_at, connection_id? }
 *   POST /api/publish-jobs/:id/cancel
 *   GET  /api/publish-jobs?brandId=&status=
 *   GET  /api/publish-results?brandId=
 *
 * publish-now creates a job and runs it immediately in this request, so the
 * response already contains the real post URL (or the platform's error).
 * Scheduled jobs are run by the worker (npm run worker).
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler, logEvent } = require('../lib/http');
const { requireAuth } = require('../auth');
const { loadOwnedContent, loadOwnedBrand } = require('../lib/access');
const { audit } = require('../lib/audit');
const { validateForPlatform, effectiveMediaUrl } = require('../lib/platformRules');
const worker = require('../services/publishWorker');

const router = express.Router();

const PUBLISHABLE = ['APPROVED', 'FAILED'];
const JOB_STATUSES = ['SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'CANCELLED'];

function optionalId(value, name) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, `${name} must be a positive integer.`);
  return id;
}

/** Lock content, check status + platform rules, resolve the connection, create the job. */
async function prepareJob(req, { scheduledAt }) {
  const id = parseId(req.params.id);
  const connectionId = optionalId(req.body && req.body.connection_id, 'connection_id');

  return withTransaction(async (client) => {
    const content = await loadOwnedContent(client, id, req.user, { lock: true });
    if (!PUBLISHABLE.includes(content.status)) {
      throw new HttpError(409, `Content ${id} is ${content.status}; approve it before publishing.`);
    }
    const validation = validateForPlatform(content.platform, { body: content.body, mediaUrl: effectiveMediaUrl(content) });
    if (!validation.ok) {
      await audit(client, {
        userId: req.user.id,
        action: 'publish.blocked',
        entity: 'generated_content',
        entityId: id,
        payload: { platform: content.platform, errors: validation.errors },
      });
      throw new HttpError(422, validation.errors.join(' '), { errors: validation.errors });
    }
    const connection = await worker.resolveConnection(client, {
      brandId: content.brand_id,
      platform: content.platform,
      connectionId,
    });
    if (connection.needs_reconnect) {
      throw new HttpError(409, `${connection.account_name || content.platform} needs to be reconnected before publishing.`);
    }
    const job = await worker.createJob(client, {
      content,
      connectionId: connection.id,
      scheduledAt,
      userId: req.user.id,
    });
    await logEvent(client, content.source_item_id, 'SCHEDULED', {
      generated_content_id: id,
      platform: content.platform,
      publish_job_id: job.id,
      scheduled_at: scheduledAt,
      account: connection.account_name,
    });
    await audit(client, {
      userId: req.user.id,
      action: 'publish.job_created',
      entity: 'publish_job',
      entityId: job.id,
      payload: { generated_content_id: id, platform: content.platform, connection_id: connection.id, scheduled_at: scheduledAt },
    });
    return { job, content };
  });
}

// POST /api/generated-contents/:id/publish-now
router.post(
  '/generated-contents/:id/publish-now',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { job } = await prepareJob(req, { scheduledAt: new Date() });
    const claimed = await worker.claimJob(job.id);
    if (!claimed) {
      // The worker picked it up first: it is being published right now.
      return res.status(202).json({ data: { job, result: null }, message: 'Publishing in progress.' });
    }
    const outcome = await worker.processJob(claimed);
    const finalJob = outcome.job;

    if (finalJob.status === 'PUBLISHED') {
      return res.status(201).json({ data: { job: finalJob, result: outcome.result } });
    }
    if (finalJob.status === 'SCHEDULED') {
      return res.status(202).json({
        data: { job: finalJob, result: outcome.result },
        message: `Temporary error, retry scheduled: ${finalJob.last_error}`,
      });
    }
    const err = outcome.error;
    const status = err && err.code === 'validation' ? 422 : err && err.code === 'reconnect' ? 409 : 502;
    return res.status(status).json({
      error: finalJob.last_error || 'Publishing failed.',
      details: { code: err ? err.code : null, job: finalJob, result: outcome.result },
    });
  })
);

// POST /api/generated-contents/:id/schedule   { scheduled_at: ISO string }
router.post(
  '/generated-contents/:id/schedule',
  requireAuth,
  asyncHandler(async (req, res) => {
    const raw = req.body && req.body.scheduled_at;
    const when = raw ? new Date(raw) : null;
    if (!when || Number.isNaN(when.getTime())) throw new HttpError(400, 'scheduled_at must be an ISO 8601 date-time.');
    if (when.getTime() < Date.now() + 30 * 1000) throw new HttpError(400, 'scheduled_at must be in the future.');
    if (when.getTime() > Date.now() + 365 * 24 * 3600 * 1000) throw new HttpError(400, 'scheduled_at must be within one year.');

    const { job } = await prepareJob(req, { scheduledAt: when });
    res.status(201).json({ data: { job } });
  })
);

// POST /api/publish-jobs/:id/cancel
router.post(
  '/publish-jobs/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const job = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT j.id, j.status, j.generated_content_id, s.id AS source_item_id
         FROM publish_jobs j
         JOIN generated_contents g ON g.id = j.generated_content_id
         JOIN source_items s ON s.id = g.source_item_id
         JOIN brands b ON b.id = s.brand_id
         WHERE j.id = $1 AND b.user_id = $2
         FOR UPDATE OF j`,
        [id, req.user.id]
      );
      const current = rows[0];
      if (!current) throw new HttpError(404, `Publish job ${id} not found.`);
      if (current.status !== 'SCHEDULED') throw new HttpError(409, `Job ${id} is ${current.status} and cannot be cancelled.`);
      const updated = await client.query(
        `UPDATE publish_jobs SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id]
      );
      await client.query(`UPDATE generated_contents SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`, [
        current.generated_content_id,
      ]);
      await logEvent(client, current.source_item_id, 'SCHEDULE_CANCELLED', { publish_job_id: id });
      await audit(client, { userId: req.user.id, action: 'publish.cancelled', entity: 'publish_job', entityId: id });
      return updated.rows[0];
    });
    res.json({ data: job });
  })
);

async function brandFilter(req, params) {
  if (!req.query.brandId) return '';
  const brandId = parseId(req.query.brandId);
  await loadOwnedBrand({ query }, brandId, req.user.id);
  params.push(brandId);
  return `AND b.id = $${params.length}`;
}

// GET /api/publish-jobs?brandId=1&status=FAILED
router.get(
  '/publish-jobs',
  requireAuth,
  asyncHandler(async (req, res) => {
    const params = [req.user.id];
    let filter = await brandFilter(req, params);
    if (req.query.status) {
      const status = String(req.query.status).toUpperCase();
      if (!JOB_STATUSES.includes(status)) throw new HttpError(400, `status must be one of: ${JOB_STATUSES.join(', ')}.`);
      params.push(status);
      filter += ` AND j.status = $${params.length}`;
    }
    const { rows } = await query(
      `SELECT j.id, j.generated_content_id, j.platform_connection_id, j.scheduled_at, j.next_attempt_at,
              j.status, j.attempts, j.max_attempts, j.last_error, j.created_at, j.updated_at,
              g.platform, g.body, g.status AS content_status, s.title AS source_title, b.id AS brand_id,
              c.account_name, c.needs_reconnect,
              r.post_url, r.platform_post_id
       FROM publish_jobs j
       JOIN generated_contents g ON g.id = j.generated_content_id
       JOIN source_items s ON s.id = g.source_item_id
       JOIN brands b ON b.id = s.brand_id
       LEFT JOIN platform_connections c ON c.id = j.platform_connection_id
       LEFT JOIN LATERAL (
         SELECT post_url, platform_post_id FROM publish_results pr
         WHERE pr.publish_job_id = j.id AND pr.status = 'SUCCESS' ORDER BY pr.id DESC LIMIT 1
       ) r ON TRUE
       WHERE b.user_id = $1 ${filter}
       ORDER BY j.updated_at DESC, j.id DESC
       LIMIT 200`,
      params
    );
    res.json({ data: rows, count: rows.length });
  })
);

// GET /api/publish-results?brandId=1
router.get(
  '/publish-results',
  requireAuth,
  asyncHandler(async (req, res) => {
    const params = [req.user.id];
    const filter = await brandFilter(req, params);
    const { rows } = await query(
      `SELECT r.id, r.publish_job_id, r.generated_content_id, r.platform, r.platform_post_id, r.post_url,
              r.status, r.error_message, r.raw_response, r.created_at,
              j.attempts, g.body, s.title AS source_title, c.account_name
       FROM publish_results r
       JOIN publish_jobs j ON j.id = r.publish_job_id
       JOIN generated_contents g ON g.id = r.generated_content_id
       JOIN source_items s ON s.id = g.source_item_id
       JOIN brands b ON b.id = s.brand_id
       LEFT JOIN platform_connections c ON c.id = j.platform_connection_id
       WHERE b.user_id = $1 ${filter}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 200`,
      params
    );
    res.json({ data: rows, count: rows.length });
  })
);

module.exports = router;
