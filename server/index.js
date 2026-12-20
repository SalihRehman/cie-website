/**
 * CIE website API — Express + PostgreSQL.
 *
 * Serves the REST API used by the Pipeline Simulator demo and, when a
 * production build of the client exists, the React app itself.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { pool, query } = require('./db');
const { HttpError } = require('./lib/http');

const sourceItemsRouter = require('./routes/sourceItems');
const generatedContentsRouter = require('./routes/generatedContents');
const eventsRouter = require('./routes/events');

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const startedAt = Date.now();

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use(
  cors({
    origin(origin, callback) {
      // Same-origin and non-browser requests (curl, health checks) have no Origin.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
  })
);
app.use(express.json({ limit: '100kb' }));

// --- Health -----------------------------------------------------------------
app.get('/api/health', async (req, res) => {
  const base = {
    service: 'cie-website-api',
    uptime_seconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
  };
  try {
    const { rows } = await query(
      `SELECT NOW() AS db_time,
              (SELECT COUNT(*)::int FROM source_items) AS source_items,
              (SELECT COUNT(*)::int FROM generated_contents) AS generated_contents,
              (SELECT COUNT(*)::int FROM pipeline_events) AS pipeline_events`
    );
    res.json({ ...base, status: 'ok', database: 'connected', ...rows[0] });
  } catch (err) {
    res.status(503).json({
      ...base,
      status: 'degraded',
      database: 'disconnected',
      error: err.code === '42P01' ? 'Tables missing: run `npm run db:setup`.' : err.message,
    });
  }
});

// --- API routes -------------------------------------------------------------
app.use('/api/source-items', sourceItemsRouter);
app.use('/api/generated-contents', generatedContentsRouter);
app.use('/api/pipeline-events', eventsRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ error: `No API route for ${req.method} ${req.originalUrl}` });
});

// --- Optional: serve the production client build ----------------------------
const clientBuild = path.resolve(__dirname, '..', 'client', 'build');
if (fs.existsSync(path.join(clientBuild, 'index.html'))) {
  app.use(express.static(clientBuild, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(path.join(clientBuild, 'index.html')));
}

// --- Error handling ---------------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // Malformed JSON body
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  // Connection-level PostgreSQL failures
  if (['ECONNREFUSED', 'ENOTFOUND', '57P03', '3D000', '28P01'].includes(err.code)) {
    return res.status(503).json({ error: 'Database unavailable. Is PostgreSQL running and configured?' });
  }
  if (err.code === '42P01') {
    return res.status(503).json({ error: 'Database tables missing. Run `npm run db:setup`.' });
  }
  if (err.code === '22P02' || err.code === '23514') {
    return res.status(400).json({ error: 'Invalid input.' });
  }

  console.error('[api] Unhandled error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
});

const server = app.listen(PORT, () => {
  console.log(`[api] CIE API listening on http://localhost:${PORT}`);
  console.log(`[api] CORS origins: ${allowedOrigins.join(', ')}`);
});

// --- Graceful shutdown ------------------------------------------------------
function shutdown(signal) {
  console.log(`[api] ${signal} received, shutting down...`);
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

module.exports = app;
