/**
 * OpenAI provider: POST https://api.openai.com/v1/chat/completions
 * JSON mode via response_format: { type: "json_object" }.
 */
const { requestJson, ExternalApiError } = require('../lib/httpClient');
const { AiError } = require('./common');

const name = 'openai';
const label = 'OpenAI';

const model = () => process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const isConfigured = () => Boolean(process.env.OPENAI_API_KEY);

async function complete({ system, user, maxTokens = 1024 }) {
  try {
    const { data } = await requestJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      label,
      timeoutMs: 45000,
      retries: 2, // 429 / 5xx / timeouts, honouring Retry-After
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      json: {
        model: model(),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        max_completion_tokens: maxTokens,
      },
    });
    const choice = data && data.choices && data.choices[0];
    const text = choice && choice.message && choice.message.content;
    if (!text) throw new AiError(`${label} returned an empty response.`, { provider: name, code: 'empty' });
    return { text, model: data.model || model() };
  } catch (err) {
    if (err instanceof ExternalApiError) {
      throw new AiError(err.message, { provider: name, code: err.code || 'http_error', status: err.status, retryable: err.retryable });
    }
    throw err;
  }
}

module.exports = { name, label, model, isConfigured, complete };
