/**
 * Poster / thumbnail generator.
 *
 *   generatePoster({ text, platform, brand, template, colors, logo, kicker })
 *     -> { filePath, publicUrl, path, fileName, width, height, template, bytes, renderer }
 *
 * Builds a parameterized SVG (5 "viral" templates), rasterizes it to PNG with
 * sharp (fallback: node-canvas, if installed) and saves it as
 * {POSTER_DIR}/{uuid}.png. The API serves POSTER_DIR at /uploads/posters.
 *
 * Text is fitted, not clipped: the headline is word-wrapped inside a safe area
 * and the font shrinks until every line fits; if even the minimum size cannot
 * fit, words are dropped from the end and an ellipsis is added.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_PREFIX = '/uploads/posters';
const FILE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/;

const SIZES = {
  youtube: { width: 1280, height: 720, label: 'YouTube thumbnail' },
  instagram: { width: 1080, height: 1080, label: 'Instagram post' },
  linkedin: { width: 1200, height: 627, label: 'LinkedIn post' },
  x: { width: 1200, height: 675, label: 'X post' },
  facebook: { width: 1200, height: 630, label: 'Facebook post' },
};

const TEMPLATES = [
  { id: 'bold', label: 'Bold Headline', description: 'Dark background, huge uppercase headline, one highlighted word.' },
  { id: 'gradient', label: 'Gradient Split', description: 'Diagonal two-tone gradient split with a bright headline.' },
  { id: 'glass', label: 'Glass Card', description: 'Frosted card over soft colour blobs.' },
  { id: 'stripe', label: 'Stripe', description: 'Breaking-news style with hazard stripes and a label bar.' },
  { id: 'minimal', label: 'Minimal', description: 'Light, editorial, lots of whitespace.' },
];
const TEMPLATE_IDS = TEMPLATES.map((t) => t.id);

// Bright accents that read well on dark and light backgrounds.
const ACCENTS = ['#FFD60A', '#FF3D7F', '#22D3EE', '#A3E635', '#FB923C', '#A78BFA', '#34D399', '#F472B6'];

const FONT = `'Segoe UI', 'Helvetica Neue', Arial, 'Liberation Sans', 'DejaVu Sans', sans-serif`;

// ---- paths -----------------------------------------------------------------
function posterDir() {
  const configured = process.env.POSTER_DIR || 'server/uploads/posters';
  return path.resolve(REPO_ROOT, configured);
}

function ensurePosterDir() {
  const dir = posterDir();
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function publicBase() {
  return (process.env.APP_BASE_URL || `http://localhost:${process.env.PORT || 4000}`).replace(/\/+$/, '');
}

/** Delete a poster file we created (ignores anything that is not one of ours). */
function deletePosterFile(fileName) {
  if (!fileName || !FILE_RE.test(fileName)) return false;
  try {
    fs.unlinkSync(path.join(posterDir(), fileName));
    return true;
  } catch {
    return false;
  }
}

// ---- text measuring + fitting ---------------------------------------------
// Approximate advance widths (in em) for a bold sans-serif. Deliberately a
// little generous so real fonts (Segoe UI, Arial, DejaVu) never overflow.
function charWidth(ch) {
  if (ch === ' ') return 0.3;
  if ('iIl.,:;!|\'`'.includes(ch)) return 0.32;
  if ('fjrt()[]-'.includes(ch)) return 0.42;
  if ('MW'.includes(ch)) return 1.02;
  if ('mw'.includes(ch)) return 0.94;
  if (/[A-Z]/.test(ch)) return 0.76;
  if (/[a-z]/.test(ch)) return 0.6;
  if (/[0-9]/.test(ch)) return 0.62;
  if (/[\u00C0-\u024F]/.test(ch)) return 0.72; // accented Latin
  if (ch.charCodeAt(0) < 128) return 0.55;
  return 1.12; // CJK, emoji, symbols
}

function measure(text, size) {
  let em = 0;
  for (const ch of Array.from(text)) em += charWidth(ch);
  return em * size * 1.04;
}

/** Break one word that is wider than the line into pieces with hyphens. */
function splitLongWord(word, size, maxWidth) {
  const parts = [];
  let current = '';
  for (const ch of Array.from(word)) {
    if (current && measure(`${current}${ch}-`, size) > maxWidth) {
      parts.push(`${current}-`);
      current = ch;
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function wrap(text, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const raw of words) {
    const pieces = measure(raw, size) > maxWidth ? splitLongWord(raw, size, maxWidth) : [raw];
    for (const word of pieces) {
      const candidate = line ? `${line} ${word}` : word;
      if (!line || measure(candidate, size) <= maxWidth) line = candidate;
      else {
        lines.push(line);
        line = word;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Largest font size at which `text` fits the box.
 * @returns {{size:number, lines:string[], lineHeight:number, truncated:boolean}}
 */
function fitText(text, { maxWidth, maxHeight, maxSize, minSize, lineHeight = 1.1, maxLines = 5 }) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim() || ' ';
  for (let size = Math.round(maxSize); size >= minSize; size -= 2) {
    const lines = wrap(clean, size, maxWidth);
    const height = lines.length * size * lineHeight;
    if (lines.length <= maxLines && height <= maxHeight) return { size, lines, lineHeight, truncated: false };
  }
  // Still too long at the minimum size: drop words from the end, add an ellipsis.
  const size = minSize;
  const fitLines = Math.max(1, Math.min(maxLines, Math.floor(maxHeight / (size * lineHeight))));
  const words = clean.split(' ');
  while (words.length > 1) {
    words.pop();
    const lines = wrap(`${words.join(' ')}…`, size, maxWidth);
    if (lines.length <= fitLines) return { size, lines, lineHeight, truncated: true };
  }
  return { size, lines: wrap(words[0], size, maxWidth).slice(0, fitLines), lineHeight, truncated: true };
}

// ---- svg helpers -----------------------------------------------------------
function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function initials(name) {
  const words = String(name || 'CIE').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || 'C').slice(0, 2);
  return letters.toUpperCase();
}

/** The word to colour with the accent: the longest word of 4+ letters. */
function highlightWord(lines) {
  const words = lines.join(' ').split(' ').map((w) => w.replace(/[^\p{L}\p{N}'-]/gu, ''));
  const candidates = words.filter((w) => w.length >= 4);
  if (!candidates.length) return null;
  return candidates.reduce((best, w) => (w.length > best.length ? w : best));
}

/**
 * Render fitted lines as <text> elements. `highlight` words get the accent fill.
 * anchor: 'start' | 'middle'
 */
function textBlock({ fit, x, top, anchor = 'start', fill, accent, highlight, weight = 800, uppercase = false, shadow = false, letterSpacing = 0 }) {
  const { size, lines, lineHeight } = fit;
  let done = false;
  const rows = lines.map((line, i) => {
    const y = Math.round(top + size * 0.92 + i * size * lineHeight);
    const words = line.split(' ');
    const spans = words
      .map((word, wi) => {
        const bare = word.replace(/[^\p{L}\p{N}'-]/gu, '');
        const isHi = !done && highlight && bare.toLowerCase() === highlight.toLowerCase();
        if (isHi) done = true;
        const content = esc(uppercase ? word.toUpperCase() : word) + (wi < words.length - 1 ? ' ' : '');
        return isHi ? `<tspan fill="${accent}">${content}</tspan>` : `<tspan>${content}</tspan>`;
      })
      .join('');
    return `<text x="${Math.round(x)}" y="${y}" text-anchor="${anchor}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" letter-spacing="${letterSpacing}" fill="${fill}"${shadow ? ' filter="url(#shadow)"' : ''} xml:space="preserve">${spans}</text>`;
  });
  return rows.join('\n');
}

function blockHeight(fit) {
  return fit.lines.length * fit.size * fit.lineHeight;
}

/** Brand row: logo (image or monogram circle) + brand name. */
function brandRow({ x, y, size, brandName, logo, fg, circleFill, circleText }) {
  const r = Math.round(size / 2);
  const mark = logo
    ? `<image href="${logo}" x="${x}" y="${y}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`
    : `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${circleFill}"/>
       <text x="${x + r}" y="${y + r + Math.round(size * 0.17)}" text-anchor="middle" font-family="${FONT}" font-size="${Math.round(size * 0.42)}" font-weight="800" fill="${circleText}">${esc(initials(brandName))}</text>`;
  const name = String(brandName || '').slice(0, 40);
  return `${mark}
    <text x="${x + size + Math.round(size * 0.35)}" y="${y + r + Math.round(size * 0.18)}" font-family="${FONT}" font-size="${Math.round(size * 0.5)}" font-weight="700" fill="${fg}">${esc(name)}</text>`;
}

function pill({ x, y, text, size, fill, color, anchor = 'start', W }) {
  if (!text) return '';
  const label = String(text).toUpperCase().slice(0, 28);
  const padX = Math.round(size * 0.9);
  const w = Math.round(measure(label, size) * 0.92 + padX * 2 + label.length * size * 0.08);
  const h = Math.round(size * 2.1);
  const left = anchor === 'middle' ? Math.round((W - w) / 2) : x;
  return `<rect x="${left}" y="${y}" width="${w}" height="${h}" rx="${Math.round(h / 2)}" fill="${fill}"/>
    <text x="${left + Math.round(w / 2)}" y="${y + Math.round(h * 0.66)}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="800" letter-spacing="${(size * 0.08).toFixed(1)}" fill="${color}">${esc(label)}</text>`;
}

function defs(extra = '') {
  return `<defs>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="140%">
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000" flood-opacity="0.35"/>
    </filter>
    ${extra}
  </defs>`;
}

// ---- templates -------------------------------------------------------------
// Each template receives a layout context and returns a complete SVG string.

function tplBold(c) {
  const { W, H, m, colors } = c;
  const bg = colors.bg || '#0B0B12';
  const accent = colors.accent;
  const text = colors.text || '#FFFFFF';
  const square = H >= W * 0.9;
  const brandSize = Math.round(Math.min(W, H) * (square ? 0.075 : 0.085));
  const pillSize = Math.round(Math.min(W, H) * 0.028);
  const top = m + (c.kicker ? pillSize * 2.1 + m * 0.5 : 0);
  const bottom = H - m - brandSize - m * 0.6;
  const fit = fitText(c.headline.toUpperCase(), {
    maxWidth: W - m * 2,
    maxHeight: bottom - top - m * 0.4,
    maxSize: Math.min(W, H) * (square ? 0.13 : 0.15),
    minSize: Math.min(W, H) * 0.045,
    lineHeight: 1.04,
    maxLines: square ? 6 : 4,
  });
  const textTop = top + (bottom - top - blockHeight(fit) - m * 0.4) / 2;
  const barY = Math.round(textTop + blockHeight(fit) + m * 0.25);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(`<radialGradient id="glow" cx="85%" cy="10%" r="70%"><stop offset="0" stop-color="${accent}" stop-opacity="0.28"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>`)}
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect x="0" y="0" width="${Math.round(m * 0.18)}" height="${H}" fill="${accent}"/>
  ${pill({ x: m, y: m, text: c.kicker, size: pillSize, fill: accent, color: '#0B0B12' })}
  ${textBlock({ fit, x: m, top: textTop, fill: text, accent, highlight: c.highlight, weight: 900, uppercase: true })}
  <rect x="${m}" y="${barY}" width="${Math.round(W * 0.12)}" height="${Math.round(m * 0.12)}" rx="${Math.round(m * 0.06)}" fill="${accent}"/>
  ${brandRow({ x: m, y: H - m - brandSize, size: brandSize, brandName: c.brandName, logo: c.logo, fg: text, circleFill: accent, circleText: '#0B0B12' })}
</svg>`;
}

function tplGradient(c) {
  const { W, H, m, colors } = c;
  const a = colors.bg || '#6D28D9';
  const b = colors.bg2 || '#DB2777';
  const accent = colors.accent;
  const text = colors.text || '#FFFFFF';
  const square = H >= W * 0.9;
  const brandSize = Math.round(Math.min(W, H) * 0.075);
  const pillSize = Math.round(Math.min(W, H) * 0.028);
  // Headline sits in the left 64% (landscape) or the top 70% (square).
  const boxW = square ? W - m * 2 : W * 0.64 - m;
  const top = m + (c.kicker ? pillSize * 2.1 + m * 0.5 : 0);
  const bottom = H - m - brandSize - m * 0.6;
  const fit = fitText(c.headline, {
    maxWidth: boxW,
    maxHeight: bottom - top,
    maxSize: Math.min(W, H) * (square ? 0.12 : 0.13),
    minSize: Math.min(W, H) * 0.045,
    lineHeight: 1.06,
    maxLines: square ? 6 : 5,
  });
  const textTop = top + (bottom - top - blockHeight(fit)) / 2;
  const split = square
    ? `<polygon points="0,${H * 0.72} ${W},${H * 0.52} ${W},${H} 0,${H}" fill="#000" fill-opacity="0.22"/>`
    : `<polygon points="${W * 0.66},0 ${W},0 ${W},${H} ${W * 0.52},${H}" fill="#000" fill-opacity="0.22"/>`;
  const orbX = square ? W * 0.84 : W * 0.84;
  const orbY = square ? H * 0.86 : H * 0.5;
  const orbR = Math.min(W, H) * (square ? 0.12 : 0.24);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(`<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`)}
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  ${split}
  <circle cx="${orbX}" cy="${orbY}" r="${orbR}" fill="none" stroke="${accent}" stroke-width="${Math.round(m * 0.14)}" stroke-opacity="0.9"/>
  <circle cx="${orbX}" cy="${orbY}" r="${orbR * 0.62}" fill="${accent}" fill-opacity="0.18"/>
  ${pill({ x: m, y: m, text: c.kicker, size: pillSize, fill: '#FFFFFF', color: a })}
  ${textBlock({ fit, x: m, top: textTop, fill: text, accent, highlight: c.highlight, weight: 900, shadow: true })}
  ${brandRow({ x: m, y: H - m - brandSize, size: brandSize, brandName: c.brandName, logo: c.logo, fg: text, circleFill: '#FFFFFF', circleText: a })}
</svg>`;
}

function tplGlass(c) {
  const { W, H, m, colors } = c;
  const bg = colors.bg || '#0F172A';
  const accent = colors.accent;
  const b2 = colors.bg2 || '#6366F1';
  const text = colors.text || '#FFFFFF';
  const square = H >= W * 0.9;
  const cardX = m;
  const cardY = m;
  const cardW = W - m * 2;
  const cardH = H - m * 2;
  const pad = Math.round(m * 0.9);
  const brandSize = Math.round(Math.min(W, H) * 0.07);
  const pillSize = Math.round(Math.min(W, H) * 0.026);
  const top = cardY + pad + (c.kicker ? pillSize * 2.1 + pad * 0.4 : 0);
  const bottom = cardY + cardH - pad - brandSize - pad * 0.5;
  const fit = fitText(c.headline, {
    maxWidth: cardW - pad * 2,
    maxHeight: bottom - top,
    maxSize: Math.min(W, H) * (square ? 0.11 : 0.12),
    minSize: Math.min(W, H) * 0.042,
    lineHeight: 1.1,
    maxLines: square ? 6 : 4,
  });
  const textTop = top + (bottom - top - blockHeight(fit)) / 2;
  const blur = Math.round(Math.min(W, H) * 0.09);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(`<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${blur}"/></filter>
    <linearGradient id="card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.20"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0.06"/></linearGradient>`)}
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <g filter="url(#blur)">
    <circle cx="${W * 0.18}" cy="${H * 0.22}" r="${Math.min(W, H) * 0.34}" fill="${accent}" fill-opacity="0.85"/>
    <circle cx="${W * 0.86}" cy="${H * 0.78}" r="${Math.min(W, H) * 0.38}" fill="${b2}" fill-opacity="0.9"/>
    <circle cx="${W * 0.62}" cy="${H * 0.12}" r="${Math.min(W, H) * 0.2}" fill="#EC4899" fill-opacity="0.6"/>
  </g>
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="${Math.round(m * 0.7)}" fill="url(#card)" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2"/>
  ${pill({ x: cardX + pad, y: cardY + pad, text: c.kicker, size: pillSize, fill: '#FFFFFF', color: '#0F172A' })}
  ${textBlock({ fit, x: cardX + pad, top: textTop, fill: text, accent, highlight: c.highlight, weight: 800, shadow: true })}
  ${brandRow({ x: cardX + pad, y: cardY + cardH - pad - brandSize, size: brandSize, brandName: c.brandName, logo: c.logo, fg: text, circleFill: '#FFFFFF', circleText: '#0F172A' })}
</svg>`;
}

function tplStripe(c) {
  const { W, H, m, colors } = c;
  const bg = colors.bg || '#FFF8E7';
  const ink = colors.text || '#0B0B0B';
  const accent = colors.accent === '#FFFFFF' ? '#FFD60A' : colors.accent;
  const square = H >= W * 0.9;
  const band = Math.round(Math.min(W, H) * 0.11);
  const stripeW = Math.round(band * 0.5);
  const brandSize = Math.round(Math.min(W, H) * 0.07);
  const labelSize = Math.round(band * 0.36);
  const top = band + m * 0.8;
  const bottom = H - band * 0.5 - m - brandSize - m * 0.5;
  const fit = fitText(c.headline.toUpperCase(), {
    maxWidth: W - m * 2,
    maxHeight: bottom - top,
    maxSize: Math.min(W, H) * (square ? 0.12 : 0.135),
    minSize: Math.min(W, H) * 0.045,
    lineHeight: 1.04,
    maxLines: square ? 6 : 4,
  });
  const textTop = top + (bottom - top - blockHeight(fit)) / 2;
  const label = String(c.kicker || 'Breaking').toUpperCase().slice(0, 24);
  const labelW = Math.round(measure(label, labelSize) + labelSize * 2.4 + label.length * labelSize * 0.1);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs(`<pattern id="hazard" width="${stripeW * 2}" height="${stripeW * 2}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="${stripeW}" height="${stripeW * 2}" fill="${ink}"/><rect x="${stripeW}" width="${stripeW}" height="${stripeW * 2}" fill="${accent}"/>
    </pattern>`)}
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <rect x="0" y="0" width="${W}" height="${band}" fill="url(#hazard)"/>
  <rect x="${m}" y="${Math.round(band * 0.18)}" width="${labelW}" height="${Math.round(band * 0.64)}" fill="${ink}"/>
  <text x="${m + Math.round(labelW / 2)}" y="${Math.round(band * 0.18 + band * 0.64 * 0.68)}" text-anchor="middle" font-family="${FONT}" font-size="${labelSize}" font-weight="900" letter-spacing="${(labelSize * 0.12).toFixed(1)}" fill="${accent}">${esc(label)}</text>
  ${textBlock({ fit, x: m, top: textTop, fill: ink, accent: ink, highlight: null, weight: 900, uppercase: true })}
  <rect x="0" y="${H - Math.round(band * 0.5)}" width="${W}" height="${Math.round(band * 0.5)}" fill="url(#hazard)"/>
  ${brandRow({ x: m, y: H - Math.round(band * 0.5) - m * 0.6 - brandSize, size: brandSize, brandName: c.brandName, logo: c.logo, fg: ink, circleFill: ink, circleText: accent })}
</svg>`;
}

function tplMinimal(c) {
  const { W, H, m, colors } = c;
  const bg = colors.bg || '#F7F5F0';
  const ink = colors.text || '#111111';
  const accent = colors.accent === '#FFD60A' ? '#E11D48' : colors.accent;
  const square = H >= W * 0.9;
  const brandSize = Math.round(Math.min(W, H) * 0.06);
  const kickerSize = Math.round(Math.min(W, H) * 0.03);
  const mm = Math.round(m * 1.3);
  const top = mm + (c.kicker ? kickerSize * 2 : 0) + mm * 0.3;
  const bottom = H - mm - brandSize - mm * 0.5;
  const fit = fitText(c.headline, {
    maxWidth: (square ? W : W * 0.82) - mm * 2,
    maxHeight: bottom - top,
    maxSize: Math.min(W, H) * (square ? 0.1 : 0.11),
    minSize: Math.min(W, H) * 0.042,
    lineHeight: 1.14,
    maxLines: square ? 7 : 4,
  });
  const textTop = top + (bottom - top - blockHeight(fit)) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  ${defs()}
  <rect width="${W}" height="${H}" fill="${bg}"/>
  <rect x="${mm}" y="${mm}" width="${Math.round(m * 0.9)}" height="${Math.round(m * 0.09)}" fill="${accent}"/>
  ${c.kicker ? `<text x="${mm}" y="${mm + kickerSize * 1.9}" font-family="${FONT}" font-size="${kickerSize}" font-weight="700" letter-spacing="${(kickerSize * 0.14).toFixed(1)}" fill="${accent}">${esc(String(c.kicker).toUpperCase().slice(0, 32))}</text>` : ''}
  ${textBlock({ fit, x: mm, top: textTop, fill: ink, accent, highlight: c.highlight, weight: 700, letterSpacing: -1 })}
  <line x1="${mm}" y1="${H - mm - brandSize - mm * 0.25}" x2="${W - mm}" y2="${H - mm - brandSize - mm * 0.25}" stroke="${ink}" stroke-opacity="0.12" stroke-width="2"/>
  ${brandRow({ x: mm, y: H - mm - brandSize, size: brandSize, brandName: c.brandName, logo: c.logo, fg: ink, circleFill: ink, circleText: bg })}
</svg>`;
}

const RENDERERS = { bold: tplBold, gradient: tplGradient, glass: tplGlass, stripe: tplStripe, minimal: tplMinimal };

// ---- public api ------------------------------------------------------------
function pickTemplate(template, seed) {
  if (template && TEMPLATE_IDS.includes(template)) return template;
  return TEMPLATE_IDS[hash(seed) % TEMPLATE_IDS.length];
}

/**
 * Build the SVG only (no file). Exposed for tests and previews.
 */
function buildSvg({ text, platform = 'facebook', brand, template, colors = {}, logo = null, kicker = null }) {
  const size = SIZES[platform] || SIZES.facebook;
  const brandName = typeof brand === 'string' ? brand : (brand && brand.name) || 'CIE';
  const headline = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120) || brandName;
  const id = pickTemplate(template, `${headline}|${platform}`);
  const accent = colors.accent || ACCENTS[hash(brandName) % ACCENTS.length];
  const W = size.width;
  const H = size.height;
  const m = Math.round(Math.min(W, H) * 0.075);
  const ctx = {
    W,
    H,
    m,
    headline,
    brandName,
    kicker: kicker ? String(kicker).slice(0, 32) : null,
    logo: typeof logo === 'string' && /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo) ? logo : null,
    colors: { ...colors, accent },
  };
  // Highlight is chosen from the wrapped words (case-insensitive match in textBlock).
  ctx.highlight = highlightWord([headline]);
  return { svg: RENDERERS[id](ctx), template: id, width: W, height: H };
}

async function rasterize(svg) {
  try {
    // eslint-disable-next-line global-require
    const sharp = require('sharp');
    const buffer = await sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 9 }).toBuffer();
    return { buffer, renderer: 'sharp' };
  } catch (sharpErr) {
    if (sharpErr && sharpErr.code !== 'MODULE_NOT_FOUND' && !/Could not load the "sharp" module/i.test(sharpErr.message)) {
      throw sharpErr;
    }
    try {
      // Optional fallback: `npm install canvas` (not a default dependency).
      // eslint-disable-next-line global-require, import/no-unresolved
      const { createCanvas, loadImage } = require('canvas');
      const image = await loadImage(Buffer.from(svg));
      const canvas = createCanvas(image.width, image.height);
      canvas.getContext('2d').drawImage(image, 0, 0);
      return { buffer: canvas.toBuffer('image/png'), renderer: 'canvas' };
    } catch (canvasErr) {
      const err = new Error('No image renderer available: install "sharp" (npm install --prefix server) or "canvas".');
      err.code = 'NO_RENDERER';
      throw err;
    }
  }
}

/**
 * Generate and save a poster PNG.
 * @param {{text:string, platform?:string, brand?:object|string, template?:string,
 *          colors?:{bg?,bg2?,accent?,text?}, logo?:string, kicker?:string}} opts
 */
async function generatePoster(opts) {
  const { svg, template, width, height } = buildSvg(opts);
  const { buffer, renderer } = await rasterize(svg);
  const dir = ensurePosterDir();
  const fileName = `${crypto.randomUUID()}.png`;
  const filePath = path.join(dir, fileName);
  await fs.promises.writeFile(filePath, buffer);
  const urlPath = `${PUBLIC_PREFIX}/${fileName}`;
  return {
    filePath,
    fileName,
    path: urlPath,
    publicUrl: `${publicBase()}${urlPath}`,
    width,
    height,
    template,
    bytes: buffer.length,
    renderer,
  };
}

/** Absolute path of a stored poster, or null if it is not one of ours / missing. */
function resolvePosterFile(fileName) {
  if (!fileName || !FILE_RE.test(fileName)) return null;
  const full = path.join(posterDir(), fileName);
  return fs.existsSync(full) ? full : null;
}

module.exports = {
  generatePoster,
  buildSvg,
  fitText,
  deletePosterFile,
  resolvePosterFile,
  ensurePosterDir,
  posterDir,
  SIZES,
  TEMPLATES,
  TEMPLATE_IDS,
  PUBLIC_PREFIX,
};
