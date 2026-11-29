import { randomBytes } from 'node:crypto';

const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

const PASTE_REDIRECT = 'http://127.0.0.1:8765/praxis/callback';

function publicUrl(value, port) {
  const url = new URL(value || `http://localhost:${port}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_URL debe ser un origen, por ejemplo https://praxis.example.com');
  }
  return url;
}

/** @param {NodeJS.ProcessEnv} env */
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const port = Number(env.PORT || 8787);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('PORT inválido');
  const origin = publicUrl(env.PUBLIC_URL || env.RENDER_EXTERNAL_URL, port);
  const local = loopbackHosts.has(origin.hostname);
  if (production && !local && origin.protocol !== 'https:') throw new Error('PUBLIC_URL debe usar https en producción');

  const secret = env.SESSION_SECRET || (production ? '' : randomBytes(32).toString('base64'));
  if (Buffer.byteLength(secret) < 32) throw new Error('SESSION_SECRET debe tener al menos 32 caracteres');

  const llmDailyLimit = Number(env.MILO_LLM_DAILY_LIMIT || 2000);
  if (!Number.isInteger(llmDailyLimit) || llmDailyLimit <= 0) throw new Error('MILO_LLM_DAILY_LIMIT inválido');

  const databaseUrl = env.DATABASE_URL || (production ? '' : 'memory://');
  if (!databaseUrl) throw new Error('DATABASE_URL es obligatoria en producción');

  const redirect = env.OAUTH_REDIRECT_URI || (local ? `${origin.origin}/auth/callback` : PASTE_REDIRECT);
  const redirectUrl = new URL(redirect);
  const loginMode =
    redirectUrl.origin === origin.origin && redirectUrl.pathname === '/auth/callback' ? 'redirect' : 'paste';

  return {
    production,
    port,
    origin: origin.origin,
    secure: origin.protocol === 'https:',
    secret,
    databaseUrl,
    redirect,
    loginMode,
    staticDir: env.STATIC_DIR || 'web-build',
    trustProxy: env.TRUST_PROXY === '1',
    beloResource: 'https://b2b.belo.app',
    beloIssuer: 'https://bifrost.belo.app',
    mcpUrl: 'https://b2b.belo.app/mcp',
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    llmModel: env.MILO_LLM_MODEL || 'claude-haiku-5-5',
    llmDailyLimit,
  };
}
