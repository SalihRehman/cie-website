/**
 * Simulated AI for the demo.
 *
 * No AI provider is ever called. Classification, generation and quality
 * checks are deterministic functions of the input text so the demo behaves
 * the same on every machine. They mirror the shape of CIE's real stages:
 * ClassificationResult + RelevanceDecision -> GeneratedContent -> QualityCheck.
 */

/** Predefined categories (CIE classification maps content to fixed categories). */
const CATEGORIES = [
  {
    name: 'AI & Machine Learning',
    tags: ['#AI', '#MachineLearning', '#GenAI'],
    angle: 'teams that adopt AI responsibly ship more content with less manual effort.',
    keywords: ['ai', 'llm', 'model', 'models', 'machine learning', 'neural', 'generative', 'automation', 'json'],
  },
  {
    name: 'Social Media Trends',
    tags: ['#SocialMedia', '#ContentStrategy', '#Engagement'],
    angle: 'platform formats change fast, and the brands that adapt early win the feed.',
    keywords: ['social', 'instagram', 'linkedin', 'engagement', 'creator', 'carousel', 'feed', 'video', 'posts'],
  },
  {
    name: 'Marketing Strategy',
    tags: ['#Marketing', '#B2B', '#ContentMarketing'],
    angle: 'a consistent, always-on strategy compounds audience trust over time.',
    keywords: ['marketing', 'campaign', 'brand', 'brands', 'audience', 'strategy', 'funnel', 'content'],
  },
  {
    name: 'Product Update',
    tags: ['#ProductUpdate', '#Release', '#Launch'],
    angle: 'new capabilities open up workflows that were not practical before.',
    keywords: ['release', 'launch', 'feature', 'update', 'version', 'beta', 'rollout'],
  },
  {
    name: 'Security & Compliance',
    tags: ['#Security', '#Privacy', '#Compliance'],
    angle: 'trust is a growth lever, and secure handling of data protects it.',
    keywords: ['security', 'privacy', 'compliance', 'consent', 'encryption', 'regulation', 'tokens', 'breach'],
  },
  {
    name: 'Industry News',
    tags: ['#IndustryNews', '#MarTech', '#Trends'],
    angle: 'market shifts change which tools and channels deserve investment.',
    keywords: ['market', 'industry', 'report', 'survey', 'funding', 'acquisition', 'budgets', 'consolidate'],
  },
];

/** Platform constraints used by generation and QC. */
const PLATFORM_RULES = {
  linkedin: { label: 'LinkedIn', maxChars: 3000, requiresMedia: false },
  x: { label: 'X (Twitter)', maxChars: 280, requiresMedia: false },
  facebook: { label: 'Facebook Page', maxChars: 5000, requiresMedia: false },
  instagram: { label: 'Instagram Business', maxChars: 2200, requiresMedia: true },
};

const PLATFORMS = Object.keys(PLATFORM_RULES);

/** FNV-1a string hash: stable pseudo-randomness without Math.random(). */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function countKeyword(text, keyword) {
  const re = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'g');
  const matches = text.match(re);
  return matches ? matches.length : 0;
}

const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/**
 * Classify a source item and score its relevance.
 * @returns {{category:string, relevance_score:number, decision:string, matched_keywords:string[], model:string}}
 */
function classify(item) {
  const text = `${item.title} ${item.content}`.toLowerCase();

  let best = CATEGORIES[CATEGORIES.length - 1];
  let bestHits = 0;
  let bestMatched = [];

  for (const category of CATEGORIES) {
    const matched = category.keywords.filter((kw) => countKeyword(text, kw) > 0);
    const hits = matched.reduce((sum, kw) => sum + countKeyword(text, kw), 0);
    if (hits > bestHits) {
      best = category;
      bestHits = hits;
      bestMatched = matched;
    }
  }

  const jitter = (hash(item.title) % 10) / 100;
  const relevance = round2(clamp(0.42 + Math.min(bestHits, 6) * 0.08 + jitter, 0.3, 0.98));

  return {
    category: best.name,
    relevance_score: relevance,
    decision: relevance >= 0.6 ? 'RELEVANT' : 'LOW_RELEVANCE',
    matched_keywords: bestMatched,
    model: 'simulated-classifier-v1',
  };
}

/** Take whole sentences from `content` until `maxLen` characters. */
function summarize(content, maxLen) {
  const sentences = content.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  let out = '';
  for (const sentence of sentences) {
    if ((out + ' ' + sentence).trim().length > maxLen) break;
    out = (out + ' ' + sentence).trim();
  }
  if (!out) out = `${content.slice(0, Math.max(0, maxLen - 1)).trim()}…`;
  return out;
}

function categoryMeta(name) {
  return CATEGORIES.find((c) => c.name === name) || CATEGORIES[CATEGORIES.length - 1];
}

/**
 * Draft platform-specific content for a classified item.
 * X drafts are hard-limited to 280 characters (CIE business rule).
 */
function generate(item, platform) {
  const meta = categoryMeta(item.category);
  const tags = meta.tags;

  switch (platform) {
    case 'x': {
      const tail = ` ${tags[0]}`;
      const base = `${item.title} — ${summarize(item.content, 160)}`;
      const room = PLATFORM_RULES.x.maxChars - tail.length;
      const text = base.length > room ? `${base.slice(0, room - 1).trimEnd()}…` : base;
      return `${text}${tail}`;
    }
    case 'facebook':
      return [
        item.title,
        '',
        summarize(item.content, 280),
        '',
        `Why it matters: ${meta.angle}`,
        '',
        `Read more: ${item.url}`,
        '',
        tags.slice(0, 2).join(' '),
      ].join('\n');
    case 'instagram':
      return [
        item.title,
        '',
        summarize(item.content, 300),
        '',
        'Read more via the link in bio.',
        '',
        tags.join(' '),
      ].join('\n');
    case 'linkedin':
    default:
      return [
        item.title,
        '',
        summarize(item.content, 450),
        '',
        `Why it matters: ${meta.angle}`,
        '',
        'What is your take? Share your thoughts below.',
        '',
        tags.join(' '),
      ].join('\n');
  }
}

/**
 * Rubric-based quality check (simulated).
 * Failing QC routes content to NEEDS_REVIEW (CIE business rule).
 * Instagram drafts always fail the media check: the demo never attaches media,
 * and Instagram requires media on posts.
 */
function qualityCheck({ body, platform, relevanceScore, hasMedia = false }) {
  const rules = PLATFORM_RULES[platform];
  const checks = [
    {
      id: 'within_limit',
      label: `Within ${rules.maxChars} character limit`,
      weight: 0.25,
      critical: true,
      passed: body.length <= rules.maxChars,
    },
    {
      id: 'relevance',
      label: 'Relevance score at least 0.60',
      weight: 0.3,
      critical: false,
      passed: Number(relevanceScore) >= 0.6,
    },
    {
      id: 'hashtags',
      label: 'Includes on-topic hashtags',
      weight: 0.15,
      critical: false,
      passed: /#\w+/.test(body),
    },
    {
      id: 'call_to_action',
      label: 'Has a call to action or link',
      weight: 0.1,
      critical: false,
      passed: platform === 'x' || /(thoughts|read more|link in bio|https?:\/\/)/i.test(body),
    },
    {
      id: 'media',
      label: rules.requiresMedia ? 'Media attached (required)' : 'Media not required',
      weight: 0.2,
      critical: rules.requiresMedia,
      passed: rules.requiresMedia ? hasMedia : true,
    },
  ];

  const score = round2(checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0));
  const criticalFailed = checks.some((c) => c.critical && !c.passed);
  const passed = score >= 0.75 && !criticalFailed;

  return { score, passed, checks, rubric: 'simulated-rubric-v1' };
}

module.exports = { CATEGORIES, PLATFORM_RULES, PLATFORMS, classify, generate, qualityCheck };
