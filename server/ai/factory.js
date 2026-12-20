/**
 * AI provider factory.
 *
 * Provider resolution order for brand content:
 *   brand.ai_provider  ->  AI_PROVIDER env  ->  'simulated'
 * A provider whose API key is missing falls back to 'simulated' (the result is
 * flagged so the UI can say so).
 *
 * Public demo rows (/demo) always use 'simulated' unless DEMO_USE_REAL_AI=true,
 * so anonymous visitors cannot spend your API credits by default.
 */
const openai = require('./openai');
const anthropic = require('./anthropic');
const gemini = require('./gemini');

const PROVIDERS = { openai, anthropic, gemini };
const PROVIDER_NAMES = ['openai', 'anthropic', 'gemini', 'simulated'];

function getProvider(name) {
  return PROVIDERS[name] || null;
}

function envDefault() {
  const value = String(process.env.AI_PROVIDER || 'simulated').toLowerCase();
  return PROVIDER_NAMES.includes(value) ? value : 'simulated';
}

/**
 * @param {{ai_provider?:string}|null} brand  null for demo rows
 * @returns {{name:string, provider:object|null, requested:string, fallbackReason:string|null}}
 */
function resolveProvider(brand) {
  let requested;
  if (!brand) {
    requested = process.env.DEMO_USE_REAL_AI === 'true' ? envDefault() : 'simulated';
  } else {
    requested = brand.ai_provider || envDefault();
  }
  if (requested === 'simulated') return { name: 'simulated', provider: null, requested, fallbackReason: null };

  const provider = getProvider(requested);
  if (!provider || !provider.isConfigured()) {
    return {
      name: 'simulated',
      provider: null,
      requested,
      fallbackReason: `${requested} selected but its API key is not set; used simulated AI.`,
    };
  }
  return { name: requested, provider, requested, fallbackReason: null };
}

/** Safe summary for the UI (never includes keys). */
function describeProviders() {
  return {
    default: envDefault(),
    demo: resolveProvider(null).name,
    providers: [
      ...Object.values(PROVIDERS).map((p) => ({
        name: p.name,
        label: p.label,
        configured: p.isConfigured(),
        model: p.model(),
      })),
      { name: 'simulated', label: 'Simulated (no API calls)', configured: true, model: 'simulated-v1' },
    ],
  };
}

module.exports = { getProvider, resolveProvider, describeProviders, PROVIDER_NAMES };
