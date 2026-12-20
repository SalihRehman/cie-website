/**
 * /api/generated-contents
 *
 *   GET   /              public demo drafts (newest first)
 *   PATCH /:id           edit body / media_url (brand owner)      -> DRAFT or NEEDS_REVIEW
 *   POST  /:id/approve   DRAFT | NEEDS_REVIEW -> APPROVED          (demo: public, brand: owner)
 *   POST  /:id/reject    DRAFT | NEEDS_REVIEW | APPROVED | FAILED -> REJECTED
 *   POST  /:id/poster    create / change / regenerate the poster image
 *
 * Publishing routes (publish-now, schedule) live in routes/publish.js.
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler, logEvent } = require('../lib/http');
const { optionalAuth, requireAuth } = require('../auth');
const { loadAccessibleContent } = require('../lib/access');
const { audit } = require('../lib/audit');
const { deterministicChecks, extractHeadline } = require('../services/contentService');
const posterService = require('../services/posterService');
const { fetchItem } = require('./sourceItems');

const router = express.Router();

const APPROVABLE = ['DRAFT', 'NEEDS_REVIEW'];
const EDITABLE = ['DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'FAILED'];
const REJECTABLE = ['DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'FAILED'];

const RETURNING = `RETURNING id, source_item_id, platform, body, status, media_url,
  qc_score::float AS qc_score, qc_passed, qc_details, ai_provider, review_reason,
  poster_url, poster_template, poster_metadata, created_at, updated_at`;
const POSTER_LOCKED = ['PUBLISHING', 'PUBLISHED'];

// GET /api/generated-contents?limit=50   (demo rows only)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const { rows } = await query(
      `SELECT g.id, g.source_item_id, g.platform, g.body, g.status,
              g.qc_score::float AS qc_score, g.qc_passed, g.created_at, g.updated_at,
              g.poster_url, g.poster_template, g.poster_metadata,
              s.title AS source_title
       FROM generated_contents g
       JOIN source_items s ON s.id = g.source_item_id
       WHERE s.brand_id IS NULL
       ORDER BY g.created_at DESC, g.id DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ data: rows, count: rows.length });
  })
);

// PATCH /api/generated-contents/:id   body: { body?, media_url? }
router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const input = req.body || {};
    const hasBody = typeof input.body === 'string';
    const hasMedia = Object.prototype.hasOwnProperty.call(input, 'media_url');
    if (!hasBody && !hasMedia) throw new HttpError(400, 'Provide "body" and/or "media_url".');
    if (hasBody && !input.body.trim()) throw new HttpError(400, 'Post text cannot be empty.');
    if (hasBody && input.body.length > 10000) throw new HttpError(400, 'Post text is too long.');
    const mediaUrl = hasMedia && input.media_url ? String(input.media_url).trim() : null;
    if (mediaUrl && !/^https:\/\//i.test(mediaUrl)) throw new HttpError(400, 'media_url must be an https:// URL.');

    const result = await withTransaction(async (client) => {
      const current = await loadAccessibleContent(client, id, req.user, { lock: true });
      if (current.brand_id === null) throw new HttpError(400, 'Demo drafts cannot be edited.');
      if (!EDITABLE.includes(current.status)) {
        throw new HttpError(409, `Content ${id} is ${current.status}; only ${EDITABLE.join(', ')} content can be edited.`);
      }

      const newBody = hasBody ? input.body.trim() : current.body;
      const newMedia = hasMedia ? mediaUrl : current.media_url;
      const { rows: itemRows } = await client.query(
        'SELECT relevance_score::float AS relevance_score FROM source_items WHERE id = $1',
        [current.source_item_id]
      );
      const checks = deterministicChecks(current.platform, newBody, itemRows[0].relevance_score, newMedia);
      const criticalFailed = checks.filter((c) => c.critical && !c.passed);
      // Any edit invalidates a previous approval: the exact text must be approved.
      const status = criticalFailed.length ? 'NEEDS_REVIEW' : 'DRAFT';
      const reason = criticalFailed.length
        ? `Edited: ${criticalFailed.map((c) => c.label).join('; ')}`
        : 'Edited by reviewer';

      const { rows } = await client.query(
        `UPDATE generated_contents
         SET body = $2, media_url = $3, status = $4, review_reason = $5, updated_at = NOW()
         WHERE id = $1 ${RETURNING}`,
        [id, newBody, newMedia, status, reason]
      );
      await audit(client, {
        userId: req.user.id,
        action: 'content.edited',
        entity: 'generated_content',
        entityId: id,
        payload: { previous_status: current.status, status, body_changed: hasBody, media_changed: hasMedia },
      });
      await logEvent(client, current.source_item_id, 'EDITED', { generated_content_id: id, platform: current.platform, status });
      return { content: rows[0], checks };
    });

    res.json({ data: result.content, checks: result.checks });
  })
);

// POST /api/generated-contents/:id/approve
router.post(
  '/:id/approve',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);

    const result = await withTransaction(async (client) => {
      const current = await loadAccessibleContent(client, id, req.user, { lock: true });
      if (!APPROVABLE.includes(current.status)) {
        throw new HttpError(
          409,
          `Generated content ${id} is ${current.status}; only ${APPROVABLE.join(' or ')} content can be approved.`
        );
      }

      const updated = await client.query(
        `UPDATE generated_contents SET status = 'APPROVED', updated_at = NOW() WHERE id = $1 ${RETURNING}`,
        [id]
      );
      await client.query(`UPDATE source_items SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`, [
        current.source_item_id,
      ]);

      if (req.user && current.brand_id !== null) {
        await audit(client, {
          userId: req.user.id,
          action: 'content.approved',
          entity: 'generated_content',
          entityId: id,
          payload: { previous_status: current.status, platform: current.platform },
        });
      }
      const event = await logEvent(client, current.source_item_id, 'APPROVED', {
        generated_content_id: id,
        platform: current.platform,
        previous_status: current.status,
        reviewer: req.user && current.brand_id !== null ? req.user.email : 'demo-user',
      });
      return { content: updated.rows[0], event };
    });

    const item = await fetchItem({ query }, result.content.source_item_id);
    res.json({ data: result.content, item, event: result.event });
  })
);

// POST /api/generated-contents/:id/reject   body: { reason? }
router.post(
  '/:id/reject',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const reason = req.body && req.body.reason ? String(req.body.reason).slice(0, 500) : 'Rejected by reviewer';

    const result = await withTransaction(async (client) => {
      const current = await loadAccessibleContent(client, id, req.user, { lock: true });
      if (!REJECTABLE.includes(current.status)) {
        throw new HttpError(409, `Generated content ${id} is ${current.status} and cannot be rejected.`);
      }
      const updated = await client.query(
        `UPDATE generated_contents SET status = 'REJECTED', review_reason = $2, updated_at = NOW()
         WHERE id = $1 ${RETURNING}`,
        [id, reason]
      );
      if (req.user && current.brand_id !== null) {
        await audit(client, {
          userId: req.user.id,
          action: 'content.rejected',
          entity: 'generated_content',
          entityId: id,
          payload: { previous_status: current.status, reason },
        });
      }
      const event = await logEvent(client, current.source_item_id, 'REJECTED', {
        generated_content_id: id,
        platform: current.platform,
        previous_status: current.status,
        reason,
      });
      return { content: updated.rows[0], event };
    });

    res.json({ data: result.content, event: result.event });
  })
);

// POST /api/generated-contents/:id/poster   body: { template?, regenerate?, headline? }
//   - no poster yet            -> create one (201)
//   - template only            -> re-render with the same headline (201)
//   - regenerate: true         -> new headline (AI hook) and new image (201)
//   - headline: "..."          -> re-render with a custom headline (201)
//   - poster exists, no change -> return it (200)
router.post(
  '/:id/poster',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const input = req.body || {};
    const template = posterService.readTemplate(input.template);
    const customHeadline = posterService.readHeadline(input.headline);
    const regenerate = input.regenerate === true;

    const content = await loadAccessibleContent({ query }, id, req.user);
    if (POSTER_LOCKED.includes(content.status)) {
      throw new HttpError(409, `Generated content ${id} is ${content.status}; its poster can no longer change.`);
    }
    const previous = content.poster_metadata || {};
    if (content.poster_url && !regenerate && !customHeadline && (!template || template === content.poster_template)) {
      return res.json({ data: content, created: false });
    }

    const { rows } = await query(
      `SELECT s.id, s.title, s.url, s.content, s.category, s.relevance_score::float AS relevance_score,
              b.id AS brand_id, b.name AS brand_name, b.tone, b.audience, b.ai_provider
       FROM source_items s LEFT JOIN brands b ON b.id = s.brand_id
       WHERE s.id = $1`,
      [content.source_item_id]
    );
    const item = rows[0];
    const brand = item.brand_id
      ? { id: item.brand_id, name: item.brand_name, tone: item.tone, audience: item.audience, ai_provider: item.ai_provider }
      : null;

    let headlineInfo;
    if (customHeadline) {
      headlineInfo = { headline: customHeadline, source: 'custom', provider: null, model: null, reason: null };
    } else if (!regenerate && previous.headline) {
      headlineInfo = {
        headline: previous.headline,
        source: previous.headline_source || 'fallback',
        provider: previous.headline_provider || null,
        model: previous.headline_model || null,
        reason: null,
      };
    } else {
      headlineInfo = await extractHeadline(item, brand, content.body);
    }

    const poster = await posterService.renderPoster({
      item,
      brand,
      platform: content.platform,
      headlineInfo,
      template: template || content.poster_template || null,
    });

    let updated;
    try {
      updated = await withTransaction(async (client) => {
        const current = await loadAccessibleContent(client, id, req.user, { lock: true });
        if (POSTER_LOCKED.includes(current.status)) {
          throw new HttpError(409, `Generated content ${id} is ${current.status}; its poster can no longer change.`);
        }
        const result = await client.query(
          `UPDATE generated_contents
           SET poster_url = $2, poster_template = $3, poster_metadata = $4::jsonb, updated_at = NOW()
           WHERE id = $1 ${RETURNING}`,
          [id, poster.poster_url, poster.poster_template, JSON.stringify(poster.poster_metadata)]
        );
        if (req.user && current.brand_id !== null) {
          await audit(client, {
            userId: req.user.id,
            action: content.poster_url ? 'poster.regenerated' : 'poster.created',
            entity: 'generated_content',
            entityId: id,
            payload: { template: poster.poster_template, headline_source: headlineInfo.source, platform: current.platform },
          });
        }
        await logEvent(client, current.source_item_id, 'POSTER_GENERATED', {
          generated_content_id: id,
          platform: current.platform,
          template: poster.poster_template,
          headline: headlineInfo.headline,
        });
        return result.rows[0];
      });
    } catch (err) {
      posterService.removePosterFile(poster.poster_metadata);
      throw err;
    }

    // The old image is no longer referenced.
    if (previous.file && previous.file !== poster.poster_metadata.file) posterService.removePosterFile(previous);
    res.status(201).json({ data: updated, created: true });
  })
);

module.exports = router;
