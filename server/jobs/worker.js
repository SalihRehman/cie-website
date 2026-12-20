/**
 * Publishing worker process.
 *
 *   npm run worker            (from /server)
 *   npm run worker            (from the repository root)
 *
 * Every 30 seconds (node-cron) it:
 *   1. fails jobs stuck in PUBLISHING (crashed worker, outcome unknown)
 *   2. claims due SCHEDULED jobs with FOR UPDATE SKIP LOCKED
 *   3. publishes through the real platform adapters, with retries + backoff
 *
 * Safe to run several copies: job claiming is atomic.
 */
const cron = require('node-cron');
const { pool, query } = require('../db');
const { runOnce } = require('../services/publishWorker');
const { isEncryptionConfigured } = require('../crypto');

const SCHEDULE = process.env.WORKER_CRON || '*/30 * * * * *';
const BATCH = Math.min(Math.max(Number(process.env.WORKER_BATCH_SIZE) || 5, 1), 50);

let running = false;
let stopping = false;

async function tick() {
  if (running || stopping) return; // never overlap ticks
  running = true;
  try {
    await runOnce({ limit: BATCH });
  } catch (err) {
    if (err.code === '42P01') console.error('[worker] Tables missing: run `npm run db:setup`.');
    else console.error('[worker] Tick failed:', err.message);
  } finally {
    running = false;
  }
}

async function main() {
  if (!cron.validate(SCHEDULE)) {
    console.error(`[worker] Invalid WORKER_CRON "${SCHEDULE}".`);
    process.exit(1);
  }
  try {
    await query('SELECT 1');
  } catch (err) {
    console.error('[worker] Cannot reach PostgreSQL:', err.message);
    process.exit(1);
  }
  if (!isEncryptionConfigured()) {
    console.warn('[worker] ENCRYPTION_KEY is not set: jobs will fail until it is configured.');
  }

  console.log(`[worker] Publishing worker started (schedule "${SCHEDULE}", batch ${BATCH}).`);
  const task = cron.schedule(SCHEDULE, tick);
  tick();

  const shutdown = (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`[worker] ${signal} received, finishing current tick...`);
    task.stop();
    const wait = setInterval(() => {
      if (!running) {
        clearInterval(wait);
        pool.end().finally(() => process.exit(0));
      }
    }, 200);
    setTimeout(() => process.exit(1), 30000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
