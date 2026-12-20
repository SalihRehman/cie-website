/**
 * Poster creation for generated content: headline + PNG + the DB fields.
 * No database access here; routes persist the returned fields.
 */
const { generatePoster, deletePosterFile, TEMPLATE_IDS } = require('../lib/posterGenerator');
const { HttpError } = require('../lib/http');

/** Validate an optional template id from a request body. */
function readTemplate(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = String(value).toLowerCase();
  if (!TEMPLATE_IDS.includes(id)) {
    throw new HttpError(400, `Invalid poster template "${value}". Use one of: ${TEMPLATE_IDS.join(', ')}.`);
  }
  return id;
}

/** Validate an optional custom headline (1-12 words, max 100 characters). */
function readHeadline(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  const words = text.split(' ').filter(Boolean).length;
  if (!text || text.length > 100 || words > 12) {
    throw new HttpError(400, 'Poster headline must be 1-12 words and at most 100 characters.');
  }
  return text;
}

/**
 * Render a poster and return the columns to store.
 * @returns {Promise<{poster_url:string, poster_template:string, poster_metadata:object}>}
 */
async function renderPoster({ item, brand, platform, headlineInfo, template }) {
  const poster = await generatePoster({
    text: headlineInfo.headline,
    platform,
    brand: brand || { name: 'CIE' },
    template,
    kicker: item && item.category ? item.category : null,
  });
  return {
    poster_url: poster.publicUrl,
    poster_template: poster.template,
    poster_metadata: {
      file: poster.fileName,
      path: poster.path,
      width: poster.width,
      height: poster.height,
      bytes: poster.bytes,
      renderer: poster.renderer,
      platform,
      headline: headlineInfo.headline,
      headline_source: headlineInfo.source,
      headline_provider: headlineInfo.provider || null,
      headline_model: headlineInfo.model || null,
      headline_note: headlineInfo.reason || null,
      generated_at: new Date().toISOString(),
    },
  };
}

/** Remove the file behind a stored poster (safe no-op for anything else). */
function removePosterFile(metadata) {
  return deletePosterFile(metadata && metadata.file);
}

module.exports = { renderPoster, removePosterFile, readTemplate, readHeadline };
