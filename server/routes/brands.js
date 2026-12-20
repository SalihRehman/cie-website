/**
 * Brands, sources and brand-scoped lists (all JWT-protected, user-scoped).
 *
 *   GET    /api/brands
 *   POST   /api/brands                          { name, tone?, audience?, ai_provider? }
 *   PATCH  /api/brands/:id                      { name?, tone?, audience?, ai_provider? }
 *   DELETE /api/brands/:id
 *
 *   GET    /api/brands/:brandId/sources
 *   POST   /api/brands/:brandId/sources         { type: 'rss'|'html', url, name? }
 *   DELETE /api/sources/:id
 *   POST   /api/sources/:id/fetch
 *
 *   GET    /api/brands/:brandId/source-items?status=
 *   GET    /api/brands/:brandId/generated-contents?status=
 *   GET    /api/ai/providers
 */
const express = require('express');
const { query, withTransaction } = require('../db');
const { HttpError, parseId, asyncHandler } = require('../lib/http');
const { requireAuth } = require('../auth');
const { loadOwnedBrand } = require('../lib/access');
const { audit } = require('../lib/audit');
const { assertPublicUrl } = require('../lib/safeFetch');
const { describeProviders, PROVIDER_NAMES } = require('../ai/factory');
const { fetchSource } = require('../services/monitor');
const { listItems } = require('./sourceItems');

const router = express.Router();

const CONTENT_STATUSES = ['DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'FAILED'];

function readBrandInput(body, { partial }) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name || name.length > 120) throw new HttpError(400, 'Brand name is required (max 120 characters).');
    out.name = name;
  }
  for (const field of ['tone', 'audience']) {
    if (body[field] !== undefined) {
      const value = String(body[field] || '').trim();
      if (value.length > 1000) throw new HttpError(400, `${field} is too long (max 1000 characters).`);
      out[field] = value;
    }
  }
  if (body.ai_provider !== undefined) {
    const provider = body.ai_provider === null || body.ai_provider === '' ? null : String(body.ai_provider).toLowerCase();
    if (provider !== null && !PROVIDER_NAMES.includes(provider)) {
      throw new HttpError(400, `ai_provider must be one of: ${PROVIDER_NAMES.join(', ')} (or null for the default).`);
    }
    out.ai_provider = provider;
  }
  return out;
}

const BRAND_STATS = `
  SELECT b.id, b.name, b.tone, b.audience, b.ai_provider, b.created_at, b.updated_at,
    (SELECT COUNT(*)::int FROM platform_connections c WHERE c.brand_id = b.id) AS connection_count,
    (SELECT COUNT(*)::int FROM sources so WHERE so.brand_id = b.id) AS source_count,
    (SELECT COUNT(*)::int FROM source_items si WHERE si.brand_id = b.id) AS item_count,
    (SELECT COUNT(*)::int FROM generated_contents g JOIN source_items si ON si.id = g.source_item_id
       WHERE si.brand_id = b.id AND g.status IN ('DRAFT','NEEDS_REVIEW')) AS review_count,
    (SELECT COUNT(*)::int FROM generated_contents g JOIN source_items si ON si.id = g.source_item_id
       WHERE si.brand_id = b.id AND g.status = 'PUBLISHED') AS published_count
  FROM brands b`;

// ---- AI providers (safe summary, no keys) ---------------------------------
router.get('/ai/providers', requireAuth, (req, res) => {
  res.json(describeProviders());
});

// ---- Brands ---------------------------------------------------------------
router.get(
  '/brands',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows } = await query(`${BRAND_STATS} WHERE b.user_id = $1 ORDER BY b.created_at`, [req.user.id]);
    res.json({ data: rows, count: rows.length });
  })
);

router.post(
  '/brands',
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = readBrandInput(req.body || {}, { partial: false });
    const { rows } = await query(
      `INSERT INTO brands (user_id, name, tone, audience, ai_provider)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.user.id, input.name, input.tone || '', input.audience || '', input.ai_provider || null]
    );
    await audit({ query }, { userId: req.user.id, action: 'brand.created', entity: 'brand', entityId: rows[0].id, payload: input });
    const { rows: full } = await query(`${BRAND_STATS} WHERE b.id = $1`, [rows[0].id]);
    res.status(201).json({ data: full[0] });
  })
);

router.patch(
  '/brands/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    await loadOwnedBrand({ query }, id, req.user.id);
    const input = readBrandInput(req.body || {}, { partial: true });
    const fields = Object.keys(input);
    if (!fields.length) throw new HttpError(400, 'Nothing to update.');
    const sets = fields.map((f, i) => `${f} = $${i + 2}`); // field names come from a fixed whitelist
    await query(`UPDATE brands SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, [id, ...fields.map((f) => input[f])]);
    await audit({ query }, { userId: req.user.id, action: 'brand.updated', entity: 'brand', entityId: id, payload: input });
    const { rows } = await query(`${BRAND_STATS} WHERE b.id = $1`, [id]);
    res.json({ data: rows[0] });
  })
);

router.delete(
  '/brands/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const brand = await loadOwnedBrand({ query }, id, req.user.id);
    await withTransaction(async (client) => {
      await client.query('DELETE FROM brands WHERE id = $1', [id]);
      await audit(client, { userId: req.user.id, action: 'brand.deleted', entity: 'brand', entityId: id, payload: { name: brand.name } });
    });
    res.status(204).end();
  })
);

// ---- Sources --------------------------------------------------------------
router.get(
  '/brands/:brandId/sources',
  requireAuth,
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);
    const { rows } = await query(
      `SELECT so.id, so.brand_id, so.type, so.url, so.name, so.last_fetched_at, so.last_error, so.created_at,
              (SELECT COUNT(*)::int FROM source_items si WHERE si.source_id = so.id) AS item_count
       FROM sources so WHERE so.brand_id = $1 ORDER BY so.created_at`,
      [brandId]
    );
    res.json({ data: rows, count: rows.length });
  })
);

router.post(
  '/brands/:brandId/sources',
  requireAuth,
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);
    const body = req.body || {};
    const type = String(body.type || 'rss').toLowerCase();
    if (!['rss', 'html'].includes(type)) throw new HttpError(400, 'type must be "rss" or "html".');
    const url = String(body.url || '').trim();
    if (!url || url.length > 2000) throw new HttpError(400, 'url is required.');
    await assertPublicUrl(url);
    const name = String(body.name || '').trim().slice(0, 120);

    let row;
    try {
      const { rows } = await query(
        `INSERT INTO sources (brand_id, type, url, name) VALUES ($1, $2, $3, $4)
         RETURNING id, brand_id, type, url, name, last_fetched_at, last_error, created_at`,
        [brandId, type, url, name]
      );
      row = rows[0];
    } catch (err) {
      if (err.code === '23505') throw new HttpError(409, 'This source is already added to the brand.');
      throw err;
    }
    await audit({ query }, { userId: req.user.id, action: 'source.created', entity: 'source', entityId: row.id, payload: { type, url } });
    res.status(201).json({ data: { ...row, item_count: 0 } });
  })
);

async function loadOwnedSource(id, userId) {
  const { rows } = await query(
    `SELECT so.* FROM sources so JOIN brands b ON b.id = so.brand_id WHERE so.id = $1 AND b.user_id = $2`,
    [id, userId]
  );
  if (!rows[0]) throw new HttpError(404, `Source ${id} not found.`);
  return rows[0];
}

router.delete(
  '/sources/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const source = await loadOwnedSource(id, req.user.id);
    await query('DELETE FROM sources WHERE id = $1', [id]);
    await audit({ query }, { userId: req.user.id, action: 'source.deleted', entity: 'source', entityId: id, payload: { url: source.url } });
    res.status(204).end();
  })
);

router.post(
  '/sources/:id/fetch',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const source = await loadOwnedSource(id, req.user.id);
    const result = await fetchSource({ query }, source);
    await audit({ query }, {
      userId: req.user.id,
      action: 'source.fetched',
      entity: 'source',
      entityId: id,
      payload: { found: result.found, inserted: result.inserted },
    });
    res.json({ data: result });
  })
);

// ---- Brand-scoped lists ---------------------------------------------------
router.get(
  '/brands/:brandId/source-items',
  requireAuth,
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);
    const rows = await listItems({ query }, { brandId, status: req.query.status });
    res.json({ data: rows, count: rows.length });
  })
);

router.get(
  '/brands/:brandId/generated-contents',
  requireAuth,
  asyncHandler(async (req, res) => {
    const brandId = parseId(req.params.brandId);
    await loadOwnedBrand({ query }, brandId, req.user.id);
    const params = [brandId];
    let statusFilter = '';
    if (req.query.status) {
      const statuses = String(req.query.status).toUpperCase().split(',');
      if (statuses.some((s) => !CONTENT_STATUSES.includes(s))) {
        throw new HttpError(400, `Invalid status. Use: ${CONTENT_STATUSES.join(', ')}.`);
      }
      params.push(statuses);
      statusFilter = 'AND g.status = ANY($2)';
    }
    const { rows } = await query(
      `SELECT g.id, g.source_item_id, g.platform, g.body, g.status, g.media_url,
              g.qc_score::float AS qc_score, g.qc_passed, g.qc_details, g.ai_provider, g.ai_model,
              g.review_reason, g.created_at, g.updated_at,
              g.poster_url, g.poster_template, g.poster_metadata,
              s.title AS source_title, s.url AS source_url, s.category,
              s.relevance_score::float AS relevance_score,
              j.id AS job_id, j.status AS job_status, j.scheduled_at, j.next_attempt_at, j.attempts,
              j.last_error, j.platform_connection_id,
              r.post_url, r.platform_post_id
       FROM generated_contents g
       JOIN source_items s ON s.id = g.source_item_id
       LEFT JOIN LATERAL (
         SELECT * FROM publish_jobs pj WHERE pj.generated_content_id = g.id ORDER BY pj.id DESC LIMIT 1
       ) j ON TRUE
       LEFT JOIN LATERAL (
         SELECT post_url, platform_post_id FROM publish_results pr
         WHERE pr.generated_content_id = g.id AND pr.status = 'SUCCESS' ORDER BY pr.id DESC LIMIT 1
       ) r ON TRUE
       WHERE s.brand_id = $1 ${statusFilter}
       ORDER BY g.updated_at DESC, g.id DESC
       LIMIT 300`,
      params
    );
    res.json({ data: rows, count: rows.length });
  })
);

module.exports = router;
