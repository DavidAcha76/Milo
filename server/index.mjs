import { serve } from '@hono/node-server';
import { createApp } from './app.mjs';
import { loadConfig } from './config.mjs';
import { openDatabase } from './db.mjs';

function log(level, message, fields = {}) {
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

const config = loadConfig();
const db = await openDatabase(config.databaseUrl);
const { app, sessions } = createApp({
  config,
  db,
  log: config.production ? log : (level, ...rest) => level !== 'info' && log(level, ...rest),
});

await sessions.cleanup();
const cleanup = setInterval(
  () => sessions.cleanup().catch((error) => log('warn', 'cleanup failed', { error: String(error) })),
  10 * 60 * 1000,
);
cleanup.unref();

const server = serve({ fetch: app.fetch, port: config.port, hostname: '0.0.0.0' }, () => {
  log('info', 'praxis server ready', { port: config.port, origin: config.origin, loginMode: config.loginMode });
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  log('info', 'shutting down', { signal });
  clearInterval(cleanup);
  server.close();
  await db.close().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
