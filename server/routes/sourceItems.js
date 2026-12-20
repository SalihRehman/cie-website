/**
 * /api/source-items
 *
 *   GET  /                 public demo items (brand_id IS NULL) with drafts
 *   POST /:id/classify     classification + relevance (real AI or simulated)
 *   POST /:id/generate     platform drafts + QC        (real AI or simulated)
 *
 * Demo items are public. Brand items require the owner's JWT. AI calls run
 * before the row is locked, then the result is written in a short
 * transaction that re-checks the status (409 if it changed meanwhile).
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler, logEvent } = require('../lib/http');
const { PLATFORMS, PLATFORM_RULES } = require('../lib/simulatedAi');
const { optionalAuth } = require('../auth');
const { loadAccessibleSourceItem } = require('../lib/access');
const { audit } = require('../lib/audit');
const contentService = require('../services/contentService');
const posterService = require('../services/posterService');
const { effectiveMediaUrl } = require('../lib/platformRules');

const router = express.Router();

const SOURCE_STATUSES = ['NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED'];

/** One source item plus a JSON array of its generated contents. */
const SELECT_ITEMS = `
  SELECT
    s.id, s.brand_id, s.source_id, s.title, s.url, s.source_name, s.content, s.status,
    s.category, s.relevance_score::float AS relevance_score, s.relevance_reason,
    s.ai_provider, s.needs_review_reason, s.created_at, s.updated_at,
    COALESCE(
      json_agg(
        json_build_object(
          'id', g.id,
          'source_item_id', g.source_item_id,
          'platform', g.platform,
          'body', g.body,
          'status', g.status,
          'media_url', g.media_url,
          'qc_score', g.qc_score::float,
          'qc_passed', g.qc_passed,
          'qc_details', g.qc_details,
          'ai_provider', g.ai_provider,
          'review_reason', g.review_reason,
          'poster_url', g.poster_url,
          'poster_template', g.poster_template,
          'poster_metadata', g.poster_metadata,
          'created_at', g.created_at,
          'updated_at', g.updated_at
        ) ORDER BY g.created_at, g.id
      ) FILTER (WHERE g.id IS NOT NULL),
      '[]'::json
    ) AS generated_contents
  FROM source_items s
  LEFT JOIN generated_contents g ON g.source_item_id = s.id
`;

async function fetchItem(db, id) {
  const { rows } = await db.query(`${SELECT_ITEMS} WHERE s.id = $1 GROUP BY s.id`, [id]);
  return rows[0] || null;
}

async function listItems(db, { brandId = null, status } = {}) {
  const params = [];
  const where = [];
  if (brandId === null) {
    where.push('s.brand_id IS NULL');
  } else {
    params.push(brandId);
    where.push(`s.brand_id = $${params.length}`);
  }
  if (status !== undefined) {
    const normalized = String(status).toUpperCase();
    if (!SOURCE_STATUSES.includes(normalized)) {
      throw new HttpError(400, `Invalid status filter. Use one of: ${SOURCE_STATUSES.join(', ')}.`);
    }
    params.push(normalized);
    where.push(`s.status = $${params.length}`);
  }
  const { rows } = await db.query(
    `${SELECT_ITEMS} WHERE ${where.join(' AND ')} GROUP BY s.id ORDER BY s.created_at DESC, s.id DESC LIMIT 200`,
    params
  );
  return rows;
}

async function loadBrandForItem(db, item) {
  if (item.brand_id === null) return null;
  const { rows } = await db.query('SELECT id, name, tone, audience, ai_provider FROM brands WHERE id = $1', [item.brand_id]);
  return rows[0] || null;
}

/** Lock a source item row for the rest of the transaction, or 404. */
async function lockItem(client, id) {
  const { rows } = await client.query(
    `SELECT id, status, relevance_score::float AS relevance_score FROM source_items WHERE id = $1 FOR UPDATE`,
    [id]
  );
  if (!rows[0]) throw new HttpError(404, `Source item ${id} not found.`);
  return rows[0];
}

// GET /api/source-items?status=NEW   (public demo rows only)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await listItems({ query }, { brandId: null, status: req.query.status });
    res.json({ data: rows, count: rows.length });
  })
);

// POST /api/source-items/:id/classify
router.post(
  '/:id/classify',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const item = await loadAccessibleSourceItem({ query }, id, req.user);
    if (item.status !== 'NEW') {
      throw new HttpError(409, `Source item ${id} is already ${item.status}; only NEW items can be classified.`);
    }

    const brand = await loadBrandForItem({ query }, item);
    const classification = await contentService.classifyItem(item, brand);

    const event = await withTransaction(async (client) => {
      const locked = await lockItem(client, id);
      if (locked.status !== 'NEW') {
        throw new HttpError(409, `Source item ${id} was classified by another request.`);
      }
      await client.query(
        `UPDATE source_items
         SET status = 'CLASSIFIED', category = $2, relevance_score = $3, relevance_reason = $4,
             ai_provider = $5, needs_review_reason = $6, updated_at = NOW()
         WHERE id = $1`,
        [
          id,
          classification.category,
          classification.relevance_score,
          classification.relevance_reason,
          classification.provider,
          classification.review_reason,
        ]
      );
      if (req.user) {
        await audit(client, {
          userId: req.user.id,
          action: 'content.classified',
          entity: 'source_item',
          entityId: id,
          payload: { provider: classification.provider, category: classification.category, relevance: classification.relevance_score },
        });
      }
      return logEvent(client, id, 'CLASSIFIED', classification);
    });

    const updated = await fetchItem({ query }, id);
    res.json({ data: updated, classification, event });
  })
);

// POST /api/source-items/:id/generate
//   body: { "platform": "x" }  or  { "platforms": ["linkedin","x"], "media_url": "https://..." }
//   optional: "poster": false (skip the poster), "poster_template": "bold|gradient|glass|stripe|minimal"
router.post(
  '/:id/generate',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const body = req.body || {};
    const single = !Array.isArray(body.platforms);
    const requested = single ? [body.platform || 'linkedin'] : body.platforms;
    const platforms = [...new Set(requested.map((p) => String(p).toLowerCase()))];

    if (!platforms.length || platforms.length > PLATFORMS.length) {
      throw new HttpError(400, `Choose between 1 and ${PLATFORMS.length} platforms.`);
    }
    const invalid = platforms.find((p) => !PLATFORMS.includes(p));
    if (invalid) throw new HttpError(400, `Invalid platform "${invalid}". Use one of: ${PLATFORMS.join(', ')}.`);
    const mediaUrl = body.media_url ? String(body.media_url).trim() : null;
    if (mediaUrl && !/^https:\/\//i.test(mediaUrl)) throw new HttpError(400, 'media_url must be an https:// URL.');
    const wantPoster = body.poster !== false;
    const posterTemplate = posterService.readTemplate(body.poster_template);

    const item = await loadAccessibleSourceItem({ query }, id, req.user);
    if (item.status === 'NEW') {
      throw new HttpError(409, `Source item ${id} must be classified before content can be generated.`);
    }
    const brand = await loadBrandForItem({ query }, item);

    // AI + poster work first (no locks held).
    const drafts = [];
    let headlineInfo = null;
    for (const platform of platforms) {
      const draft = await contentService.generateDraft(item, brand, platform);

      // One poster headline per request (from the first draft), one poster per platform size.
      let poster = null;
      let posterError = null;
      if (wantPoster) {
        try {
          if (!headlineInfo) headlineInfo = await contentService.extractHeadline(item, brand, draft.body);
          poster = await posterService.renderPoster({ item, brand, platform, headlineInfo, template: posterTemplate });
        } catch (err) {
          posterError = err.message;
          console.error(`[poster] generation failed for item ${id} (${platform}):`, err.message);
        }
      }

      const qc = await contentService.qualityCheck(item, brand, platform, draft.body, {
        relevanceScore: item.relevance_score,
        mediaUrl: effectiveMediaUrl({ media_url: mediaUrl, poster_url: poster && poster.poster_url }),
      });
      const reviewReason = draft.review_reason || qc.review_reason || (qc.passed ? null : `QC failed: ${qc.failed.join('; ')}`);
      drafts.push({ platform, draft, qc, poster, posterError, status: qc.passed && !draft.fallback ? 'DRAFT' : 'NEEDS_REVIEW', reviewReason });
    }
    const cleanupPosters = () => drafts.forEach((d) => d.poster && posterService.removePosterFile(d.poster.poster_metadata));

    const result = await withTransaction(async (client) => {
      const locked = await lockItem(client, id);
      if (locked.status === 'NEW') throw new HttpError(409, `Source item ${id} is no longer classified.`);

      const contents = [];
      let lastEvent = null;
      for (const d of drafts) {
        const { rows } = await client.query(
          `INSERT INTO generated_contents
             (source_item_id, platform, body, status, qc_score, qc_passed, qc_details, media_url,
              ai_provider, ai_model, review_reason, poster_url, poster_template, poster_metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14::jsonb)
           RETURNING id, source_item_id, platform, body, status, media_url,
                     qc_score::float AS qc_score, qc_passed, qc_details, ai_provider, review_reason,
                     poster_url, poster_template, poster_metadata, created_at, updated_at`,
          [
            id,
            d.platform,
            d.draft.body,
            d.status,
            d.qc.score,
            d.qc.passed,
            JSON.stringify({ checks: d.qc.checks, rubric: d.qc.rubric, summary: d.qc.summary || null }),
            mediaUrl,
            d.draft.provider,
            d.draft.model || null,
            d.reviewReason,
            d.poster ? d.poster.poster_url : null,
            d.poster ? d.poster.poster_template : null,
            d.poster ? JSON.stringify(d.poster.poster_metadata) : d.posterError ? JSON.stringify({ error: d.posterError }) : null,
          ]
        );
        const content = rows[0];
        contents.push(content);

        await logEvent(client, id, 'GENERATED', {
          generated_content_id: content.id,
          platform: d.platform,
          platform_label: PLATFORM_RULES[d.platform].label,
          characters: d.draft.body.length,
          provider: d.draft.provider,
          model: d.draft.model,
          poster_template: d.poster ? d.poster.poster_template : undefined,
        });
        lastEvent = await logEvent(client, id, d.qc.passed ? 'QC_PASSED' : 'QC_FAILED', {
          generated_content_id: content.id,
          platform: d.platform,
          score: d.qc.score,
          status: d.status,
          checks: d.qc.checks,
          rubric: d.qc.rubric,
          reason: d.reviewReason || undefined,
        });
      }

      if (locked.status === 'CLASSIFIED') {
        await client.query(`UPDATE source_items SET status = 'GENERATED', updated_at = NOW() WHERE id = $1`, [id]);
      }
      if (req.user) {
        await audit(client, {
          userId: req.user.id,
          action: 'content.generated',
          entity: 'source_item',
          entityId: id,
          payload: { platforms, content_ids: contents.map((c) => c.id), provider: drafts[0].draft.provider },
        });
      }
      return { contents, event: lastEvent };
    }).catch((err) => {
      cleanupPosters();
      throw err;
    });

    const updated = await fetchItem({ query }, id);
    if (single) {
      res.status(201).json({ data: result.contents[0], item: updated, qc: drafts[0].qc, event: result.event });
    } else {
      res.status(201).json({ data: result.contents, item: updated, qc: drafts.map((d) => d.qc), event: result.event });
    }
  })
);

module.exports = router;
module.exports.fetchItem = fetchItem;
module.exports.listItems = listItems;
