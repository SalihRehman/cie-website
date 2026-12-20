/**
 * GET /api/posters   (JWT)
 *
 * The signed-in user's generated posters (newest first) plus the available
 * templates and platform sizes. Optional filters: ?brandId=1, ?limit=1..200.
 * The PNG files themselves are served statically from /uploads/posters.
 */
const express = require('express');
const { query } = require('../db');
const { parseId, asyncHandler } = require('../lib/http');
const { requireAuth } = require('../auth');
const { loadOwnedBrand } = require('../lib/access');
const { TEMPLATES, SIZES } = require('../lib/posterGenerator');

const router = express.Router();

router.get(
  '/posters',
  requireAuth,
  asyncHandler(async (req, res) => {
    const params = [req.user.id];
    let filter = '';
    if (req.query.brandId) {
      const brandId = parseId(req.query.brandId);
      await loadOwnedBrand({ query }, brandId, req.user.id);
      params.push(brandId);
      filter = `AND b.id = $${params.length}`;
    }
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    params.push(limit);

    const { rows } = await query(
      `SELECT g.id AS generated_content_id, g.platform, g.status, g.poster_url, g.poster_template,
              g.poster_metadata, g.updated_at, s.title AS source_title, b.id AS brand_id, b.name AS brand_name
       FROM generated_contents g
       JOIN source_items s ON s.id = g.source_item_id
       JOIN brands b ON b.id = s.brand_id
       WHERE b.user_id = $1 AND g.poster_url IS NOT NULL ${filter}
       ORDER BY g.updated_at DESC, g.id DESC
       LIMIT $${params.length}`,
      params
    );
    res.json({
      data: rows,
      count: rows.length,
      templates: TEMPLATES,
      sizes: Object.entries(SIZES).map(([platform, s]) => ({ platform, ...s })),
    });
  })
);

module.exports = router;
