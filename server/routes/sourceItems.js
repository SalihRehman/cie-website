/**
 * /api/source-items
 *
 *   GET  /                 list source items with their generated drafts
 *   POST /:id/classify     simulated classification + relevance scoring
 *   POST /:id/generate     simulated draft generation + rubric QC
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler, logEvent } = require('../lib/http');
const { classify, generate, qualityCheck, PLATFORMS, PLATFORM_RULES } = require('../lib/simulatedAi');

const router = express.Router();

const SOURCE_STATUSES = ['NEW', 'CLASSIFIED', 'GENERATED', 'APPROVED'];

/** One source item plus a JSON array of its generated contents. */
const SELECT_ITEMS = `
  SELECT
    s.id, s.title, s.url, s.source_name, s.content, s.status,
    s.category, s.relevance_score::float AS relevance_score,
    s.created_at, s.updated_at,
    COALESCE(
      json_agg(
        json_build_object(
          'id', g.id,
          'source_item_id', g.source_item_id,
          'platform', g.platform,
          'body', g.body,
          'status', g.status,
          'qc_score', g.qc_score::float,
          'qc_passed', g.qc_passed,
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

/** Lock a source item row for the rest of the transaction, or 404. */
async function lockItem(client, id) {
  const { rows } = await client.query(
    `SELECT id, title, url, content, status, category, relevance_score::float AS relevance_score
     FROM source_items WHERE id = $1 FOR UPDATE`,
    [id]
  );
  if (!rows[0]) throw new HttpError(404, `Source item ${id} not found.`);
  return rows[0];
}

// GET /api/source-items?status=NEW
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { status } = req.query;
    const params = [];
    let where = '';

    if (status !== undefined) {
      const normalized = String(status).toUpperCase();
      if (!SOURCE_STATUSES.includes(normalized)) {
        throw new HttpError(400, `Invalid status filter. Use one of: ${SOURCE_STATUSES.join(', ')}.`);
      }
      params.push(normalized);
      where = 'WHERE s.status = $1';
    }

    const { rows } = await query(
      `${SELECT_ITEMS} ${where} GROUP BY s.id ORDER BY s.created_at DESC, s.id DESC`,
      params
    );
    res.json({ data: rows, count: rows.length });
  })
);

// POST /api/source-items/:id/classify
router.post(
  '/:id/classify',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);

    const result = await withTransaction(async (client) => {
      const item = await lockItem(client, id);
      if (item.status !== 'NEW') {
        throw new HttpError(409, `Source item ${id} is already ${item.status}; only NEW items can be classified.`);
      }

      const classification = classify(item);

      await client.query(
        `UPDATE source_items
         SET status = 'CLASSIFIED', category = $2, relevance_score = $3, updated_at = NOW()
         WHERE id = $1`,
        [id, classification.category, classification.relevance_score]
      );

      const event = await logEvent(client, id, 'CLASSIFIED', classification);
      return { classification, event };
    });

    const item = await fetchItem({ query }, id);
    res.json({ data: item, classification: result.classification, event: result.event });
  })
);

// POST /api/source-items/:id/generate   body: { "platform": "linkedin" | "x" | "facebook" | "instagram" }
router.post(
  '/:id/generate',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const platform = String((req.body && req.body.platform) || 'linkedin').toLowerCase();

    if (!PLATFORMS.includes(platform)) {
      throw new HttpError(400, `Invalid platform "${platform}". Use one of: ${PLATFORMS.join(', ')}.`);
    }

    const result = await withTransaction(async (client) => {
      const item = await lockItem(client, id);
      if (item.status === 'NEW') {
        throw new HttpError(409, `Source item ${id} must be classified before content can be generated.`);
      }

      const body = generate(item, platform);
      const qc = qualityCheck({ body, platform, relevanceScore: item.relevance_score, hasMedia: false });
      // Failed QC automatically moves content to NEEDS_REVIEW.
      const status = qc.passed ? 'DRAFT' : 'NEEDS_REVIEW';

      const { rows } = await client.query(
        `INSERT INTO generated_contents (source_item_id, platform, body, status, qc_score, qc_passed)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, source_item_id, platform, body, status,
                   qc_score::float AS qc_score, qc_passed, created_at, updated_at`,
        [id, platform, body, status, qc.score, qc.passed]
      );
      const content = rows[0];

      if (item.status === 'CLASSIFIED') {
        await client.query(
          `UPDATE source_items SET status = 'GENERATED', updated_at = NOW() WHERE id = $1`,
          [id]
        );
      }

      await logEvent(client, id, 'GENERATED', {
        generated_content_id: content.id,
        platform,
        platform_label: PLATFORM_RULES[platform].label,
        characters: body.length,
        model: 'simulated-generator-v1',
      });
      const qcEvent = await logEvent(client, id, qc.passed ? 'QC_PASSED' : 'QC_FAILED', {
        generated_content_id: content.id,
        platform,
        score: qc.score,
        status,
        checks: qc.checks,
        rubric: qc.rubric,
      });

      return { content, qc, event: qcEvent };
    });

    const item = await fetchItem({ query }, id);
    res.status(201).json({ data: result.content, item, qc: result.qc, event: result.event });
  })
);

module.exports = router;
module.exports.fetchItem = fetchItem;
