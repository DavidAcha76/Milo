import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { serveStatic } from '@hono/node-server/serve-static';
import { BELO_TOOLS } from '../shared/belo-actions.mjs';
import { rows } from '../shared/belo-consultor.mjs';
import { readConsultorInput } from '../shared/consultor-llm.mjs';
import { BeloSessionExpired, createMcpCore } from '../shared/belo-mcp.mjs';
import { guardClient } from '../shared/praxis-guard.mjs';
import { AccountUnknownError, ConflictError, createAccounts } from './accounts.mjs';
import { LoginError, createBeloOAuth } from './belo-oauth.mjs';
import { createConsultor } from './consultor.mjs';
import { createSecrets, randomToken } from './secrets.mjs';
import { createSessions } from './sessions.mjs';

const operationScopes = {
  confirm_transfer: 'transfers:initiate',
  confirm_pix_payout: 'pix:write',
  confirm_swap: 'swaps:execute',
  accept_pix_payout_terms: 'pix:write',
};

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

function rateLimiter(limit, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
      hits.set(key, { count: 1, reset: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}

const balanceError = 'belo devolvió saldos que Milo no pudo leer. Volvé a consultar.';

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

/** @param {{ config: ReturnType<typeof import("./config.mjs").loadConfig>, db: any, fetch?: typeof globalThis.fetch, anthropicFetch?: typeof globalThis.fetch, log?: (level: string, message: string, fields?: object) => void }} options */
export function createApp({ config, db, fetch = globalThis.fetch, anthropicFetch = fetch, log = () => {} }) {
  const secrets = createSecrets(config.secret);
  const oauth = createBeloOAuth({ config, db, secrets, fetch });
  const sessions = createSessions({ db, secrets, oauth });
  const accounts = createAccounts({ db, config });
  const runtimes = new Map();
  const authLimit = rateLimiter(30, 10 * 60 * 1000);
  const apiLimit = rateLimiter(300, 60 * 1000);
  const consultorLimit = rateLimiter(20, 60 * 1000);
  const consultor = createConsultor({ config, fetch: anthropicFetch });
  const sessionCookie = config.secure ? '__Host-praxis_session' : 'praxis_session';
  const loginCookie = config.secure ? '__Secure-praxis_login' : 'praxis_login';
  /** @type {Hono<{ Variables: { session: any } }>} */
  const app = new Hono();

  const clientAddress = (c) =>
    (config.trustProxy && c.req.header('x-forwarded-for')?.split(',')[0]?.trim()) ||
    c.env?.incoming?.socket?.remoteAddress ||
    'unknown';

  function runtimeFor(session) {
    const cached = runtimes.get(session.idHash);
    if (cached) {
      cached.session = session;
      cached.used = Date.now();
      return cached;
    }
    if (runtimes.size >= 1000) {
      const oldest = [...runtimes.entries()].sort((a, b) => a[1].used - b[1].used)[0];
      oldest[1].core.close();
      runtimes.delete(oldest[0]);
    }
    const runtime = { session, used: Date.now() };
    runtime.core = createMcpCore({ fetch, url: config.mcpUrl, token: () => sessions.accessToken(runtime.session) });
    const accountId = async () => {
      if (runtime.session.accountId) return runtime.session.accountId;
      const id = await accounts.identify({
        accessToken: await sessions.accessToken(runtime.session),
        core: runtime.core,
      });
      if (!id) throw new AccountUnknownError();
      await sessions.setAccount(runtime.session, id);
      return id;
    };
    runtime.accountId = accountId;
    runtime.guard = guardClient(runtime.core, {
      read: async () => (await accounts.read(await accountId())).data,
      write: async (update) => (await accounts.update(await accountId(), update)).data,
    });
    runtimes.set(session.idHash, runtime);
    return runtime;
  }

  function dropRuntime(idHash) {
    runtimes.get(idHash)?.core.close();
    runtimes.delete(idHash);
  }

  function failure(c, error) {
    if (error instanceof BeloSessionExpired) {
      deleteCookie(c, sessionCookie, { path: '/', secure: config.secure });
      return c.json({ error: 'session_expired', message: error.message }, 401);
    }
    if (error?.name === 'PraxisBlocked') return c.json({ error: 'blocked', message: error.message }, 422);
    if (error instanceof AccountUnknownError) return c.json({ error: 'account_unknown', message: error.message }, 409);
    if (error instanceof ConflictError) {
      return c.json({ error: 'conflict', message: error.message, ...error.current }, 409);
    }
    if (error instanceof LoginError) return c.json({ error: error.code, message: error.message }, 400);
    if (error?.constructor === Error) return c.json({ error: 'belo', message: error.message }, 502);
    log('error', 'unexpected failure', { path: c.req.path, error: String(error?.stack ?? error) });
    return c.json({ error: 'internal', message: 'Milo tuvo un problema inesperado. Volvé a intentar.' }, 500);
  }

  /** @returns {Promise<any>} */
  async function readJson(c) {
    if (!c.req.header('content-type')?.startsWith('application/json')) return null;
    try {
      const body = await c.req.json();
      return isPlainObject(body) ? body : null;
    } catch {
      return null;
    }
  }

  function startSession(c, created) {
    setCookie(c, sessionCookie, created.id, {
      path: '/',
      httpOnly: true,
      secure: config.secure,
      sameSite: 'Lax',
      expires: created.expiresAt,
    });
  }

  async function completeLogin(c, callback) {
    const browser = getCookie(c, loginCookie);
    if (!browser)
      throw new LoginError(
        'El intento de conexión venció o se inició en otro navegador. Volvé a conectar belo.',
        'expired',
      );
    const tokens = await oauth.finish({ callback, browser });
    deleteCookie(c, loginCookie, { path: '/auth', secure: config.secure });
    if (!tokens) return false;
    const previous = getCookie(c, sessionCookie);
    if (previous) {
      const old = await sessions.load(previous);
      if (old) {
        dropRuntime(old.idHash);
        await sessions.destroy(old.idHash);
      }
    }
    const core = createMcpCore({ fetch, url: config.mcpUrl, token: () => tokens.accessToken });
    const accountId = await accounts.identify({ accessToken: tokens.accessToken, core }).finally(() => core.close());
    startSession(c, await sessions.create(tokens, accountId));
    return true;
  }

  app.use('*', async (c, next) => {
    const started = Date.now();
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('X-Frame-Options', 'DENY');
    c.header('Cross-Origin-Opener-Policy', 'same-origin');
    c.header('Cross-Origin-Resource-Policy', 'same-origin');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    c.header('Content-Security-Policy', contentSecurityPolicy);
    if (config.secure) c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (c.req.path.startsWith('/api/') || c.req.path.startsWith('/auth/')) c.header('Cache-Control', 'no-store');
    log('info', 'request', { method: c.req.method, path: c.req.path, status: c.res.status, ms: Date.now() - started });
  });

  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET') {
      const origin = c.req.header('origin');
      if (origin ? origin !== config.origin : c.req.header('sec-fetch-site') !== 'same-origin') {
        return c.json({ error: 'forbidden', message: 'Pedido rechazado.' }, 403);
      }
    }
    const id = getCookie(c, sessionCookie);
    if (!apiLimit(id ? 's:' + id.slice(0, 16) : 'ip:' + clientAddress(c))) {
      return c.json({ error: 'rate_limited', message: 'Demasiadas consultas. Esperá un minuto.' }, 429);
    }
    c.set('session', id ? await sessions.load(id) : null);
    await next();
  });

  app.use('/auth/*', async (c, next) => {
    if (c.req.method !== 'GET') {
      const origin = c.req.header('origin');
      if (origin ? origin !== config.origin : c.req.header('sec-fetch-site') !== 'same-origin') {
        return c.json({ error: 'forbidden', message: 'Pedido rechazado.' }, 403);
      }
    }
    if (!authLimit(clientAddress(c))) {
      return c.json({ error: 'rate_limited', message: 'Demasiados intentos. Esperá unos minutos.' }, 429);
    }
    await next();
  });

  app.use('/api/settings', bodyLimit({ maxSize: 600 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));
  app.use('/api/consultor', bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));
  app.use('/api/belo/*', bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));
  app.use('/auth/*', bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }));

  const requireSession = async (c, next) => {
    if (!c.get('session')) {
      deleteCookie(c, sessionCookie, { path: '/', secure: config.secure });
      return c.json({ error: 'session_expired', message: 'Tu sesión terminó. Volvé a conectar belo.' }, 401);
    }
    await next();
  };

  app.get('/healthz', async (c) => {
    await db.query('select 1');
    return c.json({ ok: true });
  });

  app.get('/api/session', (c) => {
    const session = c.get('session');
    return c.json({
      connected: !!session,
      loginMode: config.loginMode,
      scopes: session?.scopes ?? [],
      expiresAt: session?.expiresAt.getTime() ?? null,
    });
  });

  app.get('/auth/login', async (c) => {
    try {
      const browser = randomToken();
      const url = await oauth.start({ operations: c.req.query('operations') === '1', browser });
      setCookie(c, loginCookie, browser, {
        path: '/auth',
        httpOnly: true,
        secure: config.secure,
        sameSite: 'Lax',
        maxAge: 15 * 60,
      });
      return c.redirect(url, 302);
    } catch (error) {
      log('warn', 'login start failed', { error: error instanceof Error ? error.message : String(error) });
      return c.redirect('/conexion?login=unavailable', 302);
    }
  });

  app.get('/auth/callback', async (c) => {
    if (config.loginMode !== 'redirect') return c.notFound();
    try {
      const connected = await completeLogin(c, config.redirect + new URL(c.req.url).search);
      return c.redirect(connected ? '/consultor' : '/conexion?login=cancelled', 302);
    } catch (error) {
      log('warn', 'login callback failed', { error: error instanceof Error ? error.message : String(error) });
      return c.redirect('/conexion?login=failed', 302);
    }
  });

  app.post('/auth/paste', async (c) => {
    const body = await readJson(c);
    if (typeof body?.url !== 'string' || body.url.length > 4096) {
      return c.json(
        { error: 'invalid_callback', message: 'Pegá la dirección completa que quedó en la pestaña de belo.' },
        400,
      );
    }
    try {
      const connected = await completeLogin(c, body.url);
      return c.json({ connected });
    } catch (error) {
      return failure(c, error);
    }
  });

  app.post('/auth/logout', async (c) => {
    const id = getCookie(c, sessionCookie);
    const session = id ? await sessions.load(id) : null;
    if (session) {
      dropRuntime(session.idHash);
      await sessions.destroy(session.idHash);
    }
    deleteCookie(c, sessionCookie, { path: '/', secure: config.secure });
    return c.json({ connected: false });
  });

  app.get('/api/settings', requireSession, async (c) => {
    try {
      const runtime = runtimeFor(c.get('session'));
      return c.json(await accounts.read(await runtime.accountId()));
    } catch (error) {
      return failure(c, error);
    }
  });

  app.put('/api/settings', requireSession, async (c) => {
    const body = await readJson(c);
    if (!isPlainObject(body?.data) || !Number.isInteger(body.version)) {
      return c.json({ error: 'invalid', message: 'Datos inválidos.' }, 400);
    }
    try {
      const runtime = runtimeFor(c.get('session'));
      return c.json(await accounts.save(await runtime.accountId(), body.data, body.version));
    } catch (error) {
      return failure(c, error);
    }
  });

  app.post('/api/forget', requireSession, async (c) => {
    try {
      const runtime = runtimeFor(c.get('session'));
      await accounts.forget(await runtime.accountId());
      runtime.session.accountId = null;
      return c.json({ forgotten: true });
    } catch (error) {
      return failure(c, error);
    }
  });

  app.get('/api/consultor', (c) => c.json({ available: consultor.available() }));

  app.post('/api/consultor', async (c) => {
    const id = getCookie(c, sessionCookie);
    if (!consultorLimit(id ? 's:' + id.slice(0, 16) : 'ip:' + clientAddress(c))) {
      return c.json({ error: 'rate_limited', message: 'Demasiadas consultas. Esperá un minuto.' }, 429);
    }
    const input = readConsultorInput(await readJson(c));
    if (!input) {
      return c.json({ error: 'invalid_question', message: 'Escribí una consulta de hasta 500 caracteres.' }, 400);
    }
    if (!consultor.available()) {
      return c.json({ error: 'llm_unavailable', message: 'El consultor responde sin el modelo por ahora.' }, 503);
    }
    try {
      return c.json(await consultor.ask(input));
    } catch (error) {
      const failed = /** @type {{ code?: string, name?: string, status?: number }} */ (error);
      log('warn', 'consultor failed', {
        code: failed?.code ?? failed?.name ?? 'error',
        status: failed?.status ?? null,
      });
      return c.json({ error: 'llm_failed', message: 'El modelo no pudo responder.' }, 502);
    }
  });

  app.post('/api/belo/call', requireSession, async (c) => {
    const body = await readJson(c);
    const name = body?.name;
    const args = body?.args ?? {};
    if (typeof name !== 'string' || !BELO_TOOLS.has('belo_' + name) || !isPlainObject(args)) {
      return c.json({ error: 'invalid', message: 'Herramienta fuera del catálogo de belo.' }, 400);
    }
    const session = c.get('session');
    const scope = operationScopes[name];
    if (scope && !session.scopes.includes(scope)) {
      return c.json({ error: 'forbidden', message: 'Conectá belo con permisos para operar.' }, 403);
    }
    try {
      return c.json({ data: await runtimeFor(session).guard.call(name, args) });
    } catch (error) {
      return failure(c, error);
    }
  });

  app.post('/api/belo/check', requireSession, async (c) => {
    const body = await readJson(c);
    if (!isPlainObject(body?.review) || typeof body.review.id !== 'string') {
      return c.json({ error: 'invalid', message: 'Cotización inválida.' }, 400);
    }
    try {
      const runtime = runtimeFor(c.get('session'));
      const balances = rows(await runtime.core.call('get_balances'), ['balances', 'currencies', 'items'], balanceError);
      const verdict = await runtime.guard.check(body.review, {
        balances,
        reserved: isPlainObject(body.reserved) ? body.reserved : {},
        context: isPlainObject(body.context) ? body.context : undefined,
      });
      return c.json({ verdict });
    } catch (error) {
      return failure(c, error);
    }
  });

  app.get('/api/belo/tools', requireSession, async (c) => {
    try {
      return c.json({ tools: await runtimeFor(c.get('session')).core.list() });
    } catch (error) {
      return failure(c, error);
    }
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
  app.all('/auth/*', (c) => c.json({ error: 'not_found' }, 404));

  const root = path.resolve(config.staticDir);
  app.use(
    '/_expo/*',
    async (c, next) => {
      await next();
      if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable');
    },
    serveStatic({ root }),
  );
  app.use('/assets/*', serveStatic({ root }));
  app.get('/favicon.ico', (c) => c.body(null, 204));

  let index;
  app.get('*', async (c) => {
    if (path.extname(c.req.path)) return c.notFound();
    index ??= await readFile(path.join(root, 'index.html'), 'utf8').catch(() => null);
    if (!index) return c.text('La web de Milo no está compilada. Ejecutá npm run build:web.', 503);
    c.header('Cache-Control', 'no-cache');
    return c.html(index);
  });

  app.onError((error, c) => failure(c, error));

  return { app, sessions };
}
