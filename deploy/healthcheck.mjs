// Exits 0 when the app and its database answer, 1 when they do not (three tries).
//   node deploy/healthcheck.mjs
import { loadConfig } from '../server/src/config.js';

const config = loadConfig();
const url = `http://127.0.0.1:${config.port}${config.basePath}/api/health`;

async function healthy() {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      await res.arrayBuffer();
      if (res.ok) return true;
      console.error(`health check ${attempt}: the app answered ${res.status}`);
    } catch (error) {
      console.error(`health check ${attempt}: ${error.cause?.code ?? error.message}`);
    }
    if (attempt < 3) await new Promise((done) => setTimeout(done, 3000));
  }
  return false;
}

// The exit code is set, not forced: ending the program at once can crash Node on Windows.
process.exitCode = (await healthy()) ? 0 : 1;
