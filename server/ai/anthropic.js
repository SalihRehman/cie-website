/**
 * Anthropic provider (official @anthropic-ai/sdk, Messages API).
 *
 *  - Default model: claude-opus-5-5 (override with ANTHROPIC_MODEL).
 *  - Thinking is always on for this model; depth is set with
 *    output_config.effort ("low" for classification/QC, "medium" for drafts).
 *  - Server-side refusal fallback is enabled (fallbacks: "default"), so a
 *    request declined by a safety classifier is retried on a fallback model
 *    inside the same call.
 *  - The SDK retries 429 / 5xx itself (honouring retry-after), so there is no
 *    retry loop here.
 */
const AnthropicModule = require('@anthropic-ai/sdk');
const { AiError } = require('./common');

const Anthropic = AnthropicModule.default || AnthropicModule;

const name = 'anthropic';
const label = 'Anthropic';

const model = () => process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const isConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client = null;
function getClient() {
  if (!client) {
    client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      maxRetries: 3,
      timeout: 90 * 1000,
    });
  }
  return client;
}

async function complete({ system, user, maxTokens = 1024, effort = 'low' }) {
  let response;
  try {
    response = await getClient().beta.messages.create({
      model: model(),
      // Room for adaptive thinking on top of the JSON answer.
      max_tokens: Math.max(4096, maxTokens * 4),
      system: `${system}\nRespond with a single JSON object only.`,
      messages: [{ role: 'user', content: user }],
      output_config: { effort },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      throw new AiError(`${label}: rate limited (429).`, { provider: name, code: 'rate_limited', status: 429, retryable: true });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      throw new AiError(`${label}: invalid ANTHROPIC_API_KEY.`, { provider: name, code: 'auth', status: 401 });
    }
    if (err instanceof Anthropic.APIConnectionTimeoutError) {
      throw new AiError(`${label}: request timed out.`, { provider: name, code: 'timeout', retryable: true });
    }
    if (err instanceof Anthropic.APIError) {
      const msg = (err.error && err.error.error && err.error.error.message) || err.message;
      throw new AiError(`${label}: ${msg}`, {
        provider: name,
        code: 'http_error',
        status: err.status || 0,
        retryable: (err.status || 0) >= 500,
      });
    }
    throw err;
  }

  if (response.stop_reason === 'refusal') {
    const category = response.stop_details && response.stop_details.category;
    throw new AiError(`${label} declined this request${category ? ` (${category})` : ''}.`, {
      provider: name,
      code: 'refusal',
    });
  }
  const text = (response.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
  if (!text) {
    throw new AiError(`${label} returned no text (stop_reason: ${response.stop_reason}).`, { provider: name, code: 'empty' });
  }
  return { text, model: response.model || model() };
}

module.exports = { name, label, model, isConfigured, complete };
