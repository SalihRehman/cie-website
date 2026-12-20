/**
 * CIE website API — Express + PostgreSQL.
 *
 * Serves the public demo API (Pipeline Simulator), the authenticated product
 * API (brands, sources, review, OAuth connections, publishing) and, when a
 * production build of the client exists, the React app itself.
 *
 * Scheduled publishing runs in a separate process: `npm run worker`.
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
const authRouter = require('./routes/auth');
const brandsRouter = require('./routes/brands');
const oauthRouter = require('./routes/oauth');
const publishRouter = require('./routes/publish');
const postersRouter = require('./routes/posters');
const { ensurePosterDir, PUBLIC_PREFIX } = require('./lib/posterGenerator');
const { describeProviders } = require('./ai/factory');
const { describeAdapters } = require('./adapters');
const { isEncryptionConfigured } = require('./crypto');
const { isAuthConfigured } = require('./auth');

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const startedAt = Date.now();

const allowedOrigins = [process.env.CLIENT_ORIGIN || 'http://localhost:3000', process.env.FRONTEND_URL || '']
  .join(',')
  .split(',')
  .map((o) => o.trim())
  .filter((o, i, all) => o && all.indexOf(o) === i);

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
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

// --- Generated posters (PNG files, random UUID names) ------------------------
// ?download=1 makes the browser save the file instead of opening it.
app.use(
  PUBLIC_PREFIX,
  express.static(ensurePosterDir(), {
    index: false,
    dotfiles: 'deny',
    maxAge: '30d',
    immutable: true,
    setHeaders(res, filePath) {
      res.set('Cross-Origin-Resource-Policy', 'cross-origin');
      if (res.req && res.req.query && res.req.query.download) {
        res.set('Content-Disposition', `attachment; filename="cie-poster-${path.basename(filePath)}"`);
      }
    },
  })
);
app.use(PUBLIC_PREFIX, (req, res) => res.status(404).json({ error: 'Poster not found.' }));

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
    const ai = describeProviders();
    res.json({
      ...base,
      status: 'ok',
      database: 'connected',
      ...rows[0],
      demo_ai: { provider: ai.demo, live: ai.demo !== 'simulated' },
      features: {
        auth: isAuthConfigured(),
        encryption: isEncryptionConfigured(),
        ai_default: ai.default,
        platforms: describeAdapters().map((a) => ({ key: a.key, configured: a.configured })),
      },
    });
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
app.use('/api/auth', authRouter);
app.use('/api', oauthRouter);
app.use('/api', publishRouter);
app.use('/api', postersRouter);
app.use('/api', brandsRouter);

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
    return res.status(err.status).json({ error: err.message, details: err.details || null });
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
  const ai = describeProviders();
  console.log(`[api] AI default: ${ai.default} | demo: ${ai.demo} | auth: ${isAuthConfigured() ? 'on' : 'JWT_SECRET missing'} | encryption: ${isEncryptionConfigured() ? 'on' : 'ENCRYPTION_KEY missing'}`);
  const platforms = describeAdapters().map((a) => `${a.key}=${a.configured ? 'ready' : 'not configured'}`);
  console.log(`[api] Platforms: ${platforms.join(', ')}`);
  if (process.env.RUN_WORKER_IN_API === 'true') {
    // Convenience for single-process deployments; normally run `npm run worker`.
    require('./jobs/inProcessWorker').start();
  }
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
