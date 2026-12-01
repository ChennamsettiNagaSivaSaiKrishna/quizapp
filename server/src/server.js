import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { format } from 'node:util';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';

const config = loadConfig();

// Where nothing else collects the messages (a Windows task), LOG_FILE keeps them, with the time.
if (process.env.LOG_FILE) {
  mkdirSync(dirname(process.env.LOG_FILE), { recursive: true });
  for (const level of ['log', 'error']) {
    console[level] = (...parts) => appendFileSync(process.env.LOG_FILE, `${new Date().toISOString()} ${format(...parts)}
`);
  }
}
const db = createPool(config);
const app = createApp({ config, db });
const server = app.listen(...[config.port, config.host || undefined].filter(Boolean), () => {
  console.log(`quiz server listening on port ${config.port}${config.basePath}`);
});

// Idle connections are kept longer than the exam page's 5 second check-in, and longer than a proxy
// in front keeps its own, so no request is sent down a connection that is just closing.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

// Photos and screenshots past their keeping time are removed at start and every six hours.
const purge = () => {
  app.locals.purgePhotos().catch((error) => console.error('photo clean-up failed:', error.code || error.message));
  app.locals.purgeShots().catch((error) => console.error('screenshot clean-up failed:', error.code || error.message));
  app.locals.sweepLabs().catch((error) => console.error('lab screenshot clean-up failed:', error.code || error.message));
};
purge();
setInterval(purge, 6 * 3_600_000).unref();

// Codeforces solves are looked up every hour (CODEFORCES_EVERY_MIN=0 turns this off).
// One round at a time: a big class takes some minutes at one request every two seconds.
if (config.codeforcesEveryMin > 0) {
  let checking = false;
  setInterval(async () => {
    if (checking) return;
    checking = true;
    await app.locals.checkCodeforces().catch((error) => console.error('Codeforces check failed:', error.code || error.message));
    checking = false;
  }, config.codeforcesEveryMin * 60_000).unref();
}

// Railway sends SIGTERM on redeploy: finish open requests, then close the pool.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    server.close(() => db.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
