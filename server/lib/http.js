/**
 * Small HTTP helpers shared by the route modules.
 */

/** An error that carries an HTTP status code to the error middleware. */
class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Parse a route `:id` into a positive integer or throw a 400. */
function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    throw new HttpError(400, `Invalid id "${raw}". Expected a positive integer.`);
  }
  return id;
}

/** Wrap an async route handler so rejections reach the error middleware. */
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/** Insert a row into pipeline_events using the given client or pool. */
async function logEvent(db, sourceItemId, eventType, payload = {}) {
  const { rows } = await db.query(
    `INSERT INTO pipeline_events (source_item_id, event_type, payload)
     VALUES ($1, $2, $3::jsonb)
     RETURNING id, source_item_id, event_type, payload, created_at`,
    [sourceItemId, eventType, JSON.stringify(payload)]
  );
  return rows[0];
}

module.exports = { HttpError, parseId, asyncHandler, logEvent };
