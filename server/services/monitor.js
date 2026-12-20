/**
 * Source monitoring: fetch an RSS/Atom feed or an HTML page and turn it into
 * source_items for the brand. Real HTTP fetches (SSRF-guarded), no mocks.
 *
 *  - RSS 2.0 <item> and Atom <entry> are parsed with a small tolerant parser
 *  - HTML pages become one item (title + description + paragraph text)
 *  - items are de-duplicated per brand by URL (unique index)
 */
const { safeFetchText } = require('../lib/safeFetch');
const { logEvent, HttpError } = require('../lib/http');

const MAX_ITEMS_PER_FETCH = 20;
const MAX_CONTENT_CHARS = 8000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

function decodeEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (m, dec) => safeFromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z0-9#]+);/gi, (m, name) => (ENTITIES[name.toLowerCase()] !== undefined ? ENTITIES[name.toLowerCase()] : m));
}

function safeFromCodePoint(cp) {
  try {
    return String.fromCodePoint(cp);
  } catch (err) {
    return '';
  }
}

function stripCdata(text) {
  return String(text || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

function htmlToText(html) {
  return decodeEntities(
    stripCdata(html)
      .replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function tag(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i');
  const m = block.match(re);
  return m ? stripCdata(m[1]).trim() : '';
}

function atomLink(block) {
  const links = block.match(/<link\b[^>]*>/gi) || [];
  const pick = links.find((l) => /rel=["']alternate["']/i.test(l)) || links.find((l) => !/rel=/i.test(l)) || links[0];
  const m = pick && pick.match(/href=["']([^"']+)["']/i);
  return m ? decodeEntities(m[1]) : '';
}

function absoluteUrl(href, base) {
  try {
    const url = new URL(href, base);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null;
  } catch (err) {
    return null;
  }
}

function parseFeed(xml, baseUrl) {
  const items = [];
  const rss = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const atom = rss.length ? [] : xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];

  for (const block of rss) {
    const link = absoluteUrl(decodeEntities(tag(block, 'link') || tag(block, 'guid')), baseUrl);
    const body = tag(block, 'content:encoded') || tag(block, 'description');
    items.push({ title: htmlToText(tag(block, 'title')), url: link, content: htmlToText(body), published: tag(block, 'pubDate') });
  }
  for (const block of atom) {
    const link = absoluteUrl(atomLink(block), baseUrl);
    const body = tag(block, 'content') || tag(block, 'summary');
    items.push({ title: htmlToText(tag(block, 'title')), url: link, content: htmlToText(body), published: tag(block, 'updated') || tag(block, 'published') });
  }
  const feedTitle = htmlToText(tag(xml.replace(/<(item|entry)\b[\s\S]*$/i, ''), 'title'));
  return { feedTitle, items: items.filter((i) => i.title && i.url) };
}

function meta(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, 'i');
  const tagMatch = html.match(re);
  const content = tagMatch && tagMatch[0].match(/content=["']([^"']*)["']/i);
  return content ? decodeEntities(content[1]).trim() : '';
}

function parseHtml(html, pageUrl) {
  const title = meta(html, 'og:title') || htmlToText(tag(html, 'title')) || pageUrl;
  const description = meta(html, 'og:description') || meta(html, 'description');
  const main = tag(html, 'article') || tag(html, 'main') || tag(html, 'body') || html;
  const paragraphs = (main.match(/<p\b[\s\S]*?<\/p>/gi) || []).map(htmlToText).filter((p) => p.length > 40);
  const content = [description, ...paragraphs].filter(Boolean).join('\n\n') || htmlToText(main);
  const siteName = meta(html, 'og:site_name');
  return { feedTitle: siteName, items: [{ title: title.slice(0, 300), url: pageUrl, content }] };
}

function looksLikeFeed(contentType, text) {
  if (/(rss|atom|xml)/i.test(contentType)) return true;
  const head = text.slice(0, 1000).toLowerCase();
  return head.includes('<rss') || head.includes('<feed') || head.includes('<rdf:rdf');
}

/**
 * Fetch one source and insert new items.
 * @returns {Promise<{inserted:number, found:number, items:object[]}>}
 */
async function fetchSource(db, source) {
  try {
    const { url, contentType, text } = await safeFetchText(source.url);
    const parsed =
      source.type === 'rss' || (source.type !== 'html' && looksLikeFeed(contentType, text))
        ? parseFeed(text, url)
        : parseHtml(text, url);

    if (source.type === 'rss' && !parsed.items.length) {
      throw new HttpError(422, 'No RSS/Atom items found at this URL. Is it a feed?');
    }

    const sourceName = (source.name || parsed.feedTitle || new URL(url).hostname).slice(0, 120);
    const inserted = [];
    for (const item of parsed.items.slice(0, MAX_ITEMS_PER_FETCH)) {
      const content = (item.content || item.title).slice(0, MAX_CONTENT_CHARS);
      const { rows } = await db.query(
        `INSERT INTO source_items (brand_id, source_id, title, url, source_name, content, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'NEW')
         ON CONFLICT (brand_id, url) WHERE brand_id IS NOT NULL DO NOTHING
         RETURNING id, title, url`,
        [source.brand_id, source.id, item.title.slice(0, 300), item.url, sourceName, content]
      );
      if (rows[0]) {
        inserted.push(rows[0]);
        await logEvent(db, rows[0].id, 'SOURCE_DISCOVERED', {
          source: sourceName,
          source_id: source.id,
          feed_type: source.type.toUpperCase(),
          worker: 'services/monitor.js',
        });
      }
    }

    await db.query('UPDATE sources SET last_fetched_at = NOW(), last_error = NULL WHERE id = $1', [source.id]);
    return { inserted: inserted.length, found: parsed.items.length, items: inserted };
  } catch (err) {
    await db.query('UPDATE sources SET last_fetched_at = NOW(), last_error = $2 WHERE id = $1', [
      source.id,
      String(err.message).slice(0, 500),
    ]);
    throw err;
  }
}

module.exports = { fetchSource, parseFeed, parseHtml, htmlToText };
