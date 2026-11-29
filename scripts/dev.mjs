import { spawn } from 'node:child_process';

const port = process.env.EXPO_PORT || '8081';
const env = {
  ...process.env,
  PUBLIC_URL: process.env.PUBLIC_URL || `http://localhost:${port}`,
  DATABASE_URL: process.env.DATABASE_URL || 'pglite://.data/praxis',
  PORT: process.env.PORT || '8787',
};

const children = [
  spawn(process.execPath, ['--watch-path=server', '--watch-path=shared', 'server/index.mjs'], {
    env,
    stdio: 'inherit',
  }),
  spawn('npx', ['expo', 'start', '--web', '--localhost', '--port', port], { env, stdio: 'inherit', shell: true }),
];

function stop(code = 0) {
  for (const child of children) child.kill();
  process.exit(code);
}

for (const child of children) child.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
