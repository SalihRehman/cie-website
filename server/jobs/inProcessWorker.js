/**
 * Optional: run the publishing scheduler inside the API process
 * (RUN_WORKER_IN_API=true). Prefer the separate `npm run worker` process in
 * production so API restarts and publishing do not affect each other.
 */
const cron = require('node-cron');
const { runOnce } = require('../services/publishWorker');

let running = false;

function start() {
  const schedule = process.env.WORKER_CRON || '*/30 * * * * *';
  cron.schedule(schedule, async () => {
    if (running) return;
    running = true;
    try {
      await runOnce({ limit: 5 });
    } catch (err) {
      console.error('[worker:in-api] Tick failed:', err.message);
    } finally {
      running = false;
    }
  });
  console.log(`[worker:in-api] Publishing scheduler running inside the API (${schedule}).`);
}

module.exports = { start };
