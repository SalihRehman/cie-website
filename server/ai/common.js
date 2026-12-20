/**
 * Shared AI helpers: error type, tolerant JSON parsing and a JSON call with a
 * one-shot "repair" prompt when the model returns something unparsable.
 */

class AiError extends Error {
  constructor(message, { provider, code = 'ai_error', status = 0, retryable = false } = {}) {
    super(message);
    this.name = 'AiError';
    this.provider = provider;
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

/** Parse JSON from a model reply: strips ``` fences and surrounding prose. */
function parseJsonLoose(text) {
  if (typeof text !== 'string') return null;
  let candidate = text.trim();
  const fenced = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidate = fenced[1].trim();
  try {
    return JSON.parse(candidate);
  } catch (e) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch (e2) {
        return null;
      }
    }
    return null;
  }
}

/**
 * Ask a provider for JSON. If the reply is not valid JSON, send one repair
 * prompt. Throws AiError('invalid_json') if that also fails.
 *
 * @param {object} provider  { name, complete({system, user, maxTokens, effort}) }
 * @param {{system:string, user:string, maxTokens?:number, effort?:string, validate?:Function}} req
 * @returns {Promise<{data:object, model:string}>}
 */
async function callJson(provider, { system, user, maxTokens = 1024, effort = 'low', validate }) {
  const first = await provider.complete({ system, user, maxTokens, effort });
  let data = parseJsonLoose(first.text);
  let problem = data ? (validate ? validate(data) : null) : 'not valid JSON';

  if (!problem) return { data, model: first.model };

  const repair = await provider.complete({
    system,
    user:
      `${user}\n\n---\nYour previous reply could not be used (${problem}). Previous reply:\n` +
      `${String(first.text || '').slice(0, 4000)}\n---\n` +
      'Reply again with ONLY one valid JSON object that matches the requested shape. No prose, no code fences.',
    maxTokens,
    effort,
  });
  data = parseJsonLoose(repair.text);
  problem = data ? (validate ? validate(data) : null) : 'not valid JSON';
  if (problem) {
    throw new AiError(`${provider.label} returned an unusable response (${problem}).`, {
      provider: provider.name,
      code: 'invalid_json',
    });
  }
  return { data, model: repair.model };
}

module.exports = { AiError, parseJsonLoose, callJson };
