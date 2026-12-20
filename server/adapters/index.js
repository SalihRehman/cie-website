/**
 * Adapter registry.
 *   OAuth keys:  meta | linkedin | x
 *   Platforms:   facebook | instagram (meta), linkedin, x
 */
const meta = require('./meta');
const linkedin = require('./linkedin');
const x = require('./x');

const BY_KEY = { meta, linkedin, x };
const BY_PLATFORM = { facebook: meta, instagram: meta, linkedin, x };

function adapterForKey(key) {
  return BY_KEY[key] || null;
}

function adapterForPlatform(platform) {
  return BY_PLATFORM[platform] || null;
}

/** Safe summary for the UI: which integrations are configured (no secrets). */
function describeAdapters() {
  return Object.values(BY_KEY).map((a) => ({
    key: a.key,
    label: a.label,
    platforms: a.platforms,
    configured: a.isConfigured(),
    missing: a.missingConfig(),
    pkce: a.usesPkce,
    refresh: a.supportsRefresh,
  }));
}

module.exports = { adapterForKey, adapterForPlatform, describeAdapters, OAUTH_KEYS: Object.keys(BY_KEY) };
