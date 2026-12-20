/**
 * Google Gemini provider:
 *   POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
 * The key goes in the x-goog-api-key header (never in the URL), and
 * responseMimeType asks for JSON output.
 */
const { requestJson, ExternalApiError } = require('../lib/httpClient');
const { AiError } = require('./common');

const name = 'gemini';
const label = 'Gemini';

// Google retires model ids for new keys over time; override with GEMINI_MODEL
// (e.g. gemini-3.5-flash for higher quality but ~20 s per call).
const model = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const isConfigured = () => Boolean(process.env.GEMINI_API_KEY);

async function complete({ system, user, maxTokens = 1024 }) {
  const modelId = model();
  if (!/^[A-Za-z0-9._-]+$/.test(modelId)) {
    throw new AiError('GEMINI_MODEL contains invalid characters.', { provider: name, code: 'config' });
  }
  try {
    const { data } = await requestJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
      {
        method: 'POST',
        label,
        timeoutMs: 60000,
        retries: 2,
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY },
        json: {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            // Thinking models spend part of the budget on reasoning; leave room.
            maxOutputTokens: Math.max(maxTokens * 4, 2048),
          },
        },
      }
    );

    const candidate = data && data.candidates && data.candidates[0];
    if (!candidate) {
      const blocked = data && data.promptFeedback && data.promptFeedback.blockReason;
      throw new AiError(
        blocked ? `${label} blocked the prompt (${blocked}).` : `${label} returned no candidates.`,
        { provider: name, code: blocked ? 'blocked' : 'empty' }
      );
    }
    const text = ((candidate.content && candidate.content.parts) || [])
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');
    if (!text) {
      throw new AiError(`${label} returned an empty response (finishReason: ${candidate.finishReason || 'unknown'}).`, {
        provider: name,
        code: 'empty',
      });
    }
    return { text, model: data.modelVersion || modelId };
  } catch (err) {
    if (err instanceof ExternalApiError) {
      throw new AiError(err.message, { provider: name, code: err.code || 'http_error', status: err.status, retryable: err.retryable });
    }
    throw err;
  }
}

module.exports = { name, label, model, isConfigured, complete };
