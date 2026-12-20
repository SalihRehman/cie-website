/**
 * Content intelligence stages: classification, relevance, generation and QC.
 *
 * Each stage calls the resolved AI provider. If the provider fails (timeout,
 * 429 after retries, invalid JSON after the repair prompt, refusal...), the
 * stage falls back to the deterministic simulated implementation and flags the
 * result so the content lands in NEEDS_REVIEW for a human.
 *
 * Pure functions of their inputs: no database access here.
 */
const simulated = require('../lib/simulatedAi');
const { callJson } = require('../ai/common');
const { resolveProvider } = require('../ai/factory');
const prompts = require('../ai/prompts');
const { platformLength, validateForPlatform } = require('../lib/platformRules');

const round2 = (n) => Math.round(n * 100) / 100;

function describeFailure(err) {
  return err && err.message ? err.message : 'AI provider error';
}

/**
 * @returns {Promise<{category, relevance_score, relevance_reason, decision, matched_keywords,
 *                    provider, model, fallback:boolean, review_reason:string|null}>}
 */
async function classifyItem(item, brand) {
  const resolved = resolveProvider(brand);
  if (!resolved.provider) {
    const result = simulated.classify(item);
    return {
      ...result,
      relevance_reason: 'Keyword-based relevance (simulated).',
      provider: 'simulated',
      fallback: Boolean(resolved.fallbackReason),
      review_reason: resolved.fallbackReason,
    };
  }

  const { provider } = resolved;
  try {
    const cls = prompts.classification(item);
    const classified = await callJson(provider, cls);
    const rel = prompts.relevance(item, brand, classified.data.category);
    const scored = await callJson(provider, rel);
    const score = Math.max(0, Math.min(100, Math.round(Number(scored.data.score))));
    const relevanceScore = round2(score / 100);
    return {
      category: classified.data.category,
      relevance_score: relevanceScore,
      relevance_reason: String(scored.data.reason).slice(0, 500),
      decision: relevanceScore >= 0.6 ? 'RELEVANT' : 'LOW_RELEVANCE',
      matched_keywords: Array.isArray(classified.data.keywords) ? classified.data.keywords.slice(0, 6).map(String) : [],
      confidence: Number(classified.data.confidence) || null,
      provider: provider.name,
      model: scored.model || classified.model,
      fallback: false,
      review_reason: null,
    };
  } catch (err) {
    const result = simulated.classify(item);
    return {
      ...result,
      relevance_reason: 'Fallback keyword-based relevance (AI unavailable).',
      provider: 'simulated',
      fallback: true,
      review_reason: `AI classification failed (${describeFailure(err)}); used simulated fallback.`,
    };
  }
}

/**
 * @returns {Promise<{body, provider, model, fallback:boolean, review_reason:string|null}>}
 */
async function generateDraft(item, brand, platform) {
  const resolved = resolveProvider(brand);
  const rules = simulated.PLATFORM_RULES[platform];

  if (!resolved.provider) {
    return {
      body: simulated.generate(item, platform),
      provider: 'simulated',
      model: 'simulated-generator-v1',
      fallback: Boolean(resolved.fallbackReason),
      review_reason: resolved.fallbackReason,
    };
  }

  const { provider } = resolved;
  try {
    let result = await callJson(provider, { ...prompts.generation(item, brand, platform), effort: 'medium' });
    let body = String(result.data.body).trim();

    // One retry if the draft is over the hard limit.
    if (platformLength(platform, body) > rules.maxChars) {
      const target = Math.floor(rules.maxChars * 0.85);
      result = await callJson(provider, {
        ...prompts.generation(item, brand, platform, { shorterThan: target }),
        effort: 'medium',
      });
      body = String(result.data.body).trim();
    }
    return { body, provider: provider.name, model: result.model, fallback: false, review_reason: null };
  } catch (err) {
    return {
      body: simulated.generate(item, platform),
      provider: 'simulated',
      model: 'simulated-generator-v1',
      fallback: true,
      review_reason: `AI generation failed (${describeFailure(err)}); used template fallback.`,
    };
  }
}

/** Deterministic checks that no AI opinion can override. */
function deterministicChecks(platform, body, relevanceScore, mediaUrl) {
  const rules = simulated.PLATFORM_RULES[platform];
  const validation = validateForPlatform(platform, { body, mediaUrl });
  return [
    {
      id: 'within_limit',
      label: `Within ${rules.maxChars} character limit (${validation.length}/${rules.maxChars})`,
      weight: 0.2,
      critical: true,
      passed: validation.length <= rules.maxChars && validation.length > 0,
    },
    {
      id: 'media',
      label: rules.requiresMedia ? 'Media attached (required)' : 'Media not required',
      weight: 0.15,
      critical: rules.requiresMedia,
      passed: rules.requiresMedia ? Boolean(mediaUrl) : true,
    },
    {
      id: 'relevance',
      label: 'Relevance score at least 0.60',
      weight: 0.15,
      critical: false,
      passed: Number(relevanceScore) >= 0.6,
    },
  ];
}

function summarize(checks, extra = {}) {
  const score = round2(checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0));
  const criticalFailed = checks.filter((c) => c.critical && !c.passed);
  return {
    score,
    passed: score >= 0.75 && criticalFailed.length === 0,
    checks,
    failed: checks.filter((c) => !c.passed).map((c) => c.label),
    ...extra,
  };
}

/**
 * @returns {Promise<{score, passed, checks, failed, rubric, provider, model, fallback, review_reason}>}
 */
async function qualityCheck(item, brand, platform, body, { relevanceScore, mediaUrl } = {}) {
  const base = deterministicChecks(platform, body, relevanceScore, mediaUrl);
  const resolved = resolveProvider(brand);

  if (!resolved.provider) {
    // Simulated rubric: hashtags + call to action, same weights as the AI rubric.
    const sim = simulated.qualityCheck({ body, platform, relevanceScore, hasMedia: Boolean(mediaUrl) });
    const pick = (id) => sim.checks.find((c) => c.id === id);
    const checks = [
      ...base,
      { id: 'hashtags', label: 'Includes on-topic hashtags', weight: 0.25, critical: false, passed: pick('hashtags').passed },
      { id: 'call_to_action', label: 'Has a call to action or link', weight: 0.25, critical: false, passed: pick('call_to_action').passed },
    ];
    return summarize(checks, {
      rubric: 'simulated-rubric-v1',
      provider: 'simulated',
      model: 'simulated-rubric-v1',
      fallback: Boolean(resolved.fallbackReason),
      review_reason: resolved.fallbackReason,
    });
  }

  const { provider } = resolved;
  try {
    const { data, model } = await callJson(provider, prompts.qualityCheck(item, brand, platform, body));
    const aiChecks = prompts.QC_CHECKS.map((def) => {
      const got = data.checks.find((c) => c && c.id === def.id) || {};
      return { ...def, passed: got.passed === true, note: got.note ? String(got.note).slice(0, 300) : undefined };
    });
    return summarize([...base, ...aiChecks], {
      rubric: 'ai-rubric-v1',
      summary: data.summary ? String(data.summary).slice(0, 300) : undefined,
      provider: provider.name,
      model,
      fallback: false,
      review_reason: null,
    });
  } catch (err) {
    // Safe default: deterministic checks only, never auto-pass.
    const result = summarize(base, {
      rubric: 'deterministic-only',
      provider: 'simulated',
      model: null,
      fallback: true,
      review_reason: `AI quality check failed (${describeFailure(err)}); flagged for human review.`,
    });
    result.passed = false;
    return result;
  }
}

// ---- Poster headline ----------------------------------------------------------
const HEADLINE_MAX_WORDS = 8;

function cleanForHeadline(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/(^|\s)[#@][\p{L}\p{N}_]+/gu, ' ')
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, ' ')
    .replace(/\b(read more|link in bio)\b:?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimWords(text, max = HEADLINE_MAX_WORDS) {
  const words = cleanForHeadline(text).split(' ').filter(Boolean).slice(0, max);
  return words.join(' ').replace(/[\s,;:\-–—]+$/u, '').replace(/^["'“”‘’]+|["'“”‘’]+$/gu, '');
}

/** First sentence of the post (or the source title), trimmed to 8 words. */
function fallbackHeadline(body, item) {
  const cleaned = cleanForHeadline(body);
  const first = cleaned.split(/(?<=[.!?])\s+/)[0] || '';
  const fromBody = trimWords(first);
  if (fromBody.split(' ').length >= 3) return fromBody;
  return trimWords((item && item.title) || cleaned) || 'Fresh insight worth your time';
}

/**
 * Poster headline: AI hook (4-8 words) when a provider is available, otherwise
 * the first sentence trimmed to 8 words.
 * @returns {Promise<{headline:string, source:'ai'|'fallback', provider:string, model:string|null, reason:string|null}>}
 */
async function extractHeadline(item, brand, body) {
  const resolved = resolveProvider(brand);
  if (!resolved.provider) {
    return { headline: fallbackHeadline(body, item), source: 'fallback', provider: 'simulated', model: null, reason: resolved.fallbackReason };
  }
  try {
    const { data, model } = await callJson(resolved.provider, prompts.posterHook(item, brand, body));
    return { headline: trimWords(data.headline), source: 'ai', provider: resolved.provider.name, model, reason: null };
  } catch (err) {
    return {
      headline: fallbackHeadline(body, item),
      source: 'fallback',
      provider: 'simulated',
      model: null,
      reason: `AI headline failed (${describeFailure(err)}); used first sentence.`,
    };
  }
}

module.exports = { classifyItem, generateDraft, qualityCheck, deterministicChecks, extractHeadline, fallbackHeadline };
