/**
 * Ownership checks. Every brand-scoped query goes through one of these so a
 * user can never read or change another user's data. A row that exists but
 * belongs to someone else is reported as 404 (not 403) to avoid leaking ids.
 */
const { HttpError } = require('./http');

async function loadOwnedBrand(db, brandId, userId) {
  const { rows } = await db.query(
    `SELECT id, user_id, name, tone, audience, ai_provider, created_at, updated_at
     FROM brands WHERE id = $1 AND user_id = $2`,
    [brandId, userId]
  );
  if (!rows[0]) throw new HttpError(404, `Brand ${brandId} not found.`);
  return rows[0];
}

/**
 * Load a source item and enforce access:
 *  - demo items (brand_id IS NULL) are public
 *  - brand items require req.user to own the brand
 */
async function loadAccessibleSourceItem(db, id, user) {
  const { rows } = await db.query(
    `SELECT s.id, s.brand_id, s.title, s.url, s.content, s.status, s.category,
            s.relevance_score::float AS relevance_score, b.user_id
     FROM source_items s LEFT JOIN brands b ON b.id = s.brand_id
     WHERE s.id = $1`,
    [id]
  );
  const item = rows[0];
  if (!item) throw new HttpError(404, `Source item ${id} not found.`);
  if (item.brand_id !== null) {
    if (!user) throw new HttpError(401, 'Authentication required for brand content.');
    if (item.user_id !== user.id) throw new HttpError(404, `Source item ${id} not found.`);
  }
  return item;
}

async function loadAccessibleContent(db, id, user, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT g.id, g.source_item_id, g.platform, g.body, g.status, g.media_url,
            g.qc_score::float AS qc_score, g.qc_passed, g.qc_details,
            g.poster_url, g.poster_template, g.poster_metadata,
            s.brand_id, b.user_id
     FROM generated_contents g
     JOIN source_items s ON s.id = g.source_item_id
     LEFT JOIN brands b ON b.id = s.brand_id
     WHERE g.id = $1
     ${lock ? 'FOR UPDATE OF g' : ''}`,
    [id]
  );
  const content = rows[0];
  if (!content) throw new HttpError(404, `Generated content ${id} not found.`);
  if (content.brand_id !== null) {
    if (!user) throw new HttpError(401, 'Authentication required for brand content.');
    if (content.user_id !== user.id) throw new HttpError(404, `Generated content ${id} not found.`);
  }
  return content;
}

/** Brand content only (publishing never applies to demo rows). */
async function loadOwnedContent(db, id, user, opts) {
  const content = await loadAccessibleContent(db, id, user, opts);
  if (content.brand_id === null) {
    throw new HttpError(400, 'Demo content cannot be published. Create a brand and use its review queue.');
  }
  return content;
}

async function loadOwnedConnection(db, id, userId) {
  const { rows } = await db.query(
    `SELECT c.id, c.brand_id, c.platform, c.account_id, c.account_name
     FROM platform_connections c JOIN brands b ON b.id = c.brand_id
     WHERE c.id = $1 AND b.user_id = $2`,
    [id, userId]
  );
  if (!rows[0]) throw new HttpError(404, `Connection ${id} not found.`);
  return rows[0];
}

module.exports = {
  loadOwnedBrand,
  loadAccessibleSourceItem,
  loadAccessibleContent,
  loadOwnedContent,
  loadOwnedConnection,
};
