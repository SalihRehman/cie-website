/**
 * /api/generated-contents
 *
 *   GET  /              list generated drafts (newest first)
 *   POST /:id/approve   human review: DRAFT | NEEDS_REVIEW -> APPROVED
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler, logEvent } = require('../lib/http');
const { fetchItem } = require('./sourceItems');

const router = express.Router();

const APPROVABLE = ['DRAFT', 'NEEDS_REVIEW'];

// GET /api/generated-contents?limit=50
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const { rows } = await query(
      `SELECT g.id, g.source_item_id, g.platform, g.body, g.status,
              g.qc_score::float AS qc_score, g.qc_passed, g.created_at, g.updated_at,
              s.title AS source_title
       FROM generated_contents g
       JOIN source_items s ON s.id = g.source_item_id
       ORDER BY g.created_at DESC, g.id DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ data: rows, count: rows.length });
  })
);

// POST /api/generated-contents/:id/approve
router.post(
  '/:id/approve',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT id, source_item_id, platform, status FROM generated_contents WHERE id = $1 FOR UPDATE`,
        [id]
      );
      const current = rows[0];
      if (!current) throw new HttpError(404, `Generated content ${id} not found.`);
      if (!APPROVABLE.includes(current.status)) {
        throw new HttpError(
          409,
          `Generated content ${id} is ${current.status}; only ${APPROVABLE.join(' or ')} content can be approved.`
        );
      }

      const updated = await client.query(
        `UPDATE generated_contents SET status = 'APPROVED', updated_at = NOW()
         WHERE id = $1
         RETURNING id, source_item_id, platform, body, status,
                   qc_score::float AS qc_score, qc_passed, created_at, updated_at`,
        [id]
      );

      await client.query(
        `UPDATE source_items SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`,
        [current.source_item_id]
      );

      const event = await logEvent(client, current.source_item_id, 'APPROVED', {
        generated_content_id: id,
        platform: current.platform,
        previous_status: current.status,
        reviewer: 'demo-user',
      });

      return { content: updated.rows[0], event };
    });

    const item = await fetchItem({ query }, result.content.source_item_id);
    res.json({ data: result.content, item, event: result.event });
  })
);

module.exports = router;
