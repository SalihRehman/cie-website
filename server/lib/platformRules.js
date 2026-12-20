/**
 * Hard platform rules enforced before anything is sent to a platform API.
 * These are deterministic, so they also drive the critical QC checks.
 */
const { PLATFORM_RULES } = require('./simulatedAi');

const X_URL_LENGTH = 23; // t.co wraps every URL to 23 characters.
const URL_RE = /https?:\/\/[^\s]+/gi;

/**
 * Weighted length as X counts it: most Latin/Greek/Cyrillic/punctuation code
 * points count 1, everything else (CJK, emoji, ...) counts 2, URLs count 23.
 */
function xWeightedLength(text) {
  let length = 0;
  const withoutUrls = String(text).replace(URL_RE, () => {
    length += X_URL_LENGTH;
    return '';
  });
  for (const ch of withoutUrls) {
    const cp = ch.codePointAt(0);
    const light =
      (cp >= 0 && cp <= 4351) ||
      (cp >= 8192 && cp <= 8205) ||
      (cp >= 8208 && cp <= 8223) ||
      (cp >= 8242 && cp <= 8247);
    length += light ? 1 : 2;
  }
  return length;
}

function platformLength(platform, text) {
  return platform === 'x' ? xWeightedLength(text) : [...String(text)].length;
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch (err) {
    return false;
  }
}

/**
 * @returns {{ok:boolean, errors:string[], length:number, maxChars:number}}
 */
function validateForPlatform(platform, { body, mediaUrl }) {
  const rules = PLATFORM_RULES[platform];
  const errors = [];
  if (!rules) return { ok: false, errors: [`Unsupported platform "${platform}".`], length: 0, maxChars: 0 };

  const text = String(body || '').trim();
  const length = platformLength(platform, text);
  if (!text) errors.push('Post text is empty.');
  if (length > rules.maxChars) {
    errors.push(`${rules.label} allows ${rules.maxChars} characters; this post is ${length}.`);
  }
  if (platform === 'instagram') {
    if (!mediaUrl) errors.push('Instagram requires media: add a public https image URL (media_url) before publishing.');
    else if (!isHttpsUrl(mediaUrl)) errors.push('Instagram media_url must be a public https:// URL.');
    const hashtags = (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    if (hashtags > 30) errors.push(`Instagram allows at most 30 hashtags; this caption has ${hashtags}.`);
  }
  if (mediaUrl && platform !== 'instagram' && !isHttpsUrl(mediaUrl)) {
    errors.push('media_url must be an https:// URL.');
  }
  return { ok: errors.length === 0, errors, length, maxChars: rules.maxChars };
}

/**
 * The image a platform can fetch: the custom media_url, or the generated
 * poster when it is publicly reachable over HTTPS (Instagram downloads it).
 */
function effectiveMediaUrl(content) {
  if (!content) return null;
  if (content.media_url) return content.media_url;
  return isHttpsUrl(content.poster_url) ? content.poster_url : null;
}

module.exports = {
  effectiveMediaUrl, validateForPlatform, platformLength, xWeightedLength, isHttpsUrl };
