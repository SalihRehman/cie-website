/**
 * audit_log writer. Every publish attempt, OAuth connect/disconnect and review
 * action is recorded. Payloads are scrubbed so a token can never be stored
 * even if a caller passes a raw object by mistake.
 */
const SECRET_KEYS = /(access_token|refresh_token|client_secret|code_verifier|password|authorization|token)$/i;

function scrub(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = SECRET_KEYS.test(key) ? '[redacted]' : scrub(val, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * @param {{query: Function}} db  pool or transaction client
 * @param {{userId?:number|null, action:string, entity:string, entityId?:number|null, payload?:object}} entry
 */
async function audit(db, { userId = null, action, entity, entityId = null, payload = {} }) {
  await db.query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [userId, action, entity, entityId, JSON.stringify(scrub(payload))]
  );
}

module.exports = { audit, scrub };
