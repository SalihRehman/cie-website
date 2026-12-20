/**
 * /api/pipeline-events
 *
 *   GET /?limit=40&since_id=123   latest public demo events, newest first
 *   (events of brand content are private and never listed here)
 */
const express = require('express');
const { query } = require('../db');
const { HttpError, asyncHandler } = require('../lib/http');

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 40, 1), 200);
    const params = [limit];
    let where = 'WHERE s.brand_id IS NULL';

    if (req.query.since_id !== undefined) {
      const sinceId = Number(req.query.since_id);
      if (!Number.isInteger(sinceId) || sinceId < 0) {
        throw new HttpError(400, 'since_id must be a non-negative integer.');
      }
      params.push(sinceId);
      where += ' AND e.id > $2';
    }

    const { rows } = await query(
      `SELECT e.id, e.source_item_id, e.event_type, e.payload, e.created_at,
              s.title AS source_title
       FROM pipeline_events e
       JOIN source_items s ON s.id = e.source_item_id
       ${where}
       ORDER BY e.created_at DESC, e.id DESC
       LIMIT $1`,
      params
    );
    res.json({ data: rows, count: rows.length });
  })
);

module.exports = router;
