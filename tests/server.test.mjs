import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.mjs';
import { loadConfig } from '../server/config.mjs';
import { openDatabase } from '../server/db.mjs';

const ISSUER = 'https://bifrost.belo.app';
const ORIGIN = 'https://praxis.test';

function jwt(claims) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none' })}.${part(claims)}.signature`;
}

function fakeBelo({
  scope = 'account:read transactions:read pix:read transfers:read transfers:initiate offline_access',
} = {}) {
  const state = {
    balance: '1000',
    previews: 0,
    tokens: 0,
    refreshes: 0,
    confirms: [],
    registrations: 0,
    expiresIn: 900,
  };
  const json = (body, status = 200, headers = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const tool = (name, args) => {
    if (name === 'belo_get_balances') return { data: [{ currency: 'USDC', balance: state.balance }] };
    if (name === 'belo_get_deposit_addresses')
      return { data: [{ currencyCode: 'USDC', network: 'base', value: '0xabc' }] };
    if (name === 'belo_preview_transfer') {
      state.previews += 1;
      return {
        data: {
          id: 'quote-' + state.previews,
          amount: args.quoteAmount,
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          debits: [{ currency: 'USDC', amount: args.quoteAmount }],
        },
      };
    }
    if (name === 'belo_confirm_transfer') {
      state.confirms.push(args.transactionId);
      return { data: { id: args.transactionId, status: 'awaiting_approval' } };
    }
    return { data: null };
  };
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.href === 'https://b2b.belo.app/.well-known/oauth-protected-resource') {
      return json({ resource: 'https://b2b.belo.app', authorization_servers: [ISSUER] });
    }
    if (url.href === `${ISSUER}/.well-known/oauth-authorization-server`) {
      return json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/oauth/authorize`,
        token_endpoint: `${ISSUER}/oauth/token`,
        registration_endpoint: `${ISSUER}/oauth/register`,
        code_challenge_methods_supported: ['S256'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
      });
    }
    if (url.href === `${ISSUER}/oauth/register`) {
      state.registrations += 1;
      return json({ client_id: 'client-1' });
    }
    if (url.href === `${ISSUER}/oauth/token`) {
      const form = new URLSearchParams(init.body);
      if (form.get('grant_type') === 'refresh_token') state.refreshes += 1;
      else if (form.get('code') !== 'good-code' || !form.get('code_verifier'))
        return json({ error: 'invalid_grant' }, 400);
      state.tokens += 1;
      return json({
        access_token: jwt({ iss: ISSUER, sub: 'user-42', n: state.tokens }),
        token_type: 'Bearer',
        expires_in: form.get('grant_type') === 'refresh_token' ? 900 : state.expiresIn,
        refresh_token: 'refresh-' + state.tokens,
        scope,
      });
    }
    if (url.href === 'https://b2b.belo.app/mcp') {
      const message = JSON.parse(init.body);
      if (message.method === 'initialize') {
        return json({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-11-25' } }, 200, {
          'Mcp-Session-Id': 's1',
        });
      }
      if (!message.id) return new Response(null, { status: 202 });
      if (message.method === 'tools/list') {
        return json({ jsonrpc: '2.0', id: message.id, result: { tools: [{ name: 'belo_get_balances' }] } });
      }
      const data = tool(message.params.name, message.params.arguments);
      return json({ jsonrpc: '2.0', id: message.id, result: { structuredContent: data } });
    }
    throw new Error('Unexpected request ' + url.href);
  };
  return { fetch, state };
}

const databases = [];
after(() => Promise.all(databases.map((db) => db.close())));

// TEST_DATABASE_URL points at a real Postgres; each setup gets its own fresh database there.
async function testDatabaseUrl() {
  const base = process.env.TEST_DATABASE_URL;
  if (!base) return 'memory://';
  const { default: pg } = await import('pg');
  const name = 'praxis_test_' + randomBytes(6).toString('hex');
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  try {
    await admin.query(`create database ${name}`);
  } finally {
    await admin.end();
  }
  const url = new URL(base);
  url.pathname = '/' + name;
  return url.href;
}

async function setup(options = {}) {
  const staticDir = await mkdtemp(path.join(tmpdir(), 'praxis-'));
  await writeFile(path.join(staticDir, 'index.html'), '<!doctype html><title>Praxis</title>');
  const config = loadConfig({
    NODE_ENV: 'production',
    PUBLIC_URL: ORIGIN,
    SESSION_SECRET: 'x'.repeat(40),
    DATABASE_URL: 'memory://',
    STATIC_DIR: staticDir,
  });
  const db = await openDatabase(await testDatabaseUrl());
  databases.push(db);
  const belo = fakeBelo(options);
  const { app } = createApp({ config, db, fetch: belo.fetch });
  const jar = new Map();
  async function request(pathname, { method = 'GET', body, origin = ORIGIN, cookies = jar } = {}) {
    const headers = { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (origin) headers.Origin = origin;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await app.request(ORIGIN + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [name, value] = pair.split('=');
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) cookies.delete(name);
      else cookies.set(name, value);
    }
    return response;
  }
  async function login() {
    const start = await request('/auth/login?operations=1');
    const authorize = new URL(start.headers.get('location'));
    const state = authorize.searchParams.get('state');
    const pasted = await request('/auth/paste', {
      method: 'POST',
      body: { url: `http://127.0.0.1:8765/praxis/callback?code=good-code&state=${state}` },
    });
    return { authorize, pasted, state };
  }
  return { request, login, belo, db, jar, config };
}

test('la web desplegada usa el flujo de pegar la dirección y crea una sesión con cookie protegida', async () => {
  const { request, login, belo, jar, config } = await setup();
  assert.equal(config.loginMode, 'paste');
  const { authorize, pasted } = await login();
  assert.equal(authorize.searchParams.get('redirect_uri'), 'http://127.0.0.1:8765/praxis/callback');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.match(authorize.searchParams.get('scope'), /offline_access/);
  assert.equal(pasted.status, 200);
  assert.ok(jar.has('__Host-praxis_session'));
  const session = await (await request('/api/session')).json();
  assert.equal(session.connected, true);
  assert.equal(belo.state.registrations, 1);
  await login();
  assert.equal(belo.state.registrations, 1);
});

test('el código pegado solo sirve en el navegador que inició el login y una sola vez', async () => {
  const { request, belo } = await setup();
  const start = await request('/auth/login');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const url = `http://127.0.0.1:8765/praxis/callback?code=good-code&state=${state}`;
  const stranger = new Map();
  await request('/auth/login', { cookies: stranger });
  const foreign = await request('/auth/paste', { method: 'POST', body: { url }, cookies: stranger });
  assert.equal(foreign.status, 400);
  assert.equal(belo.state.tokens, 0);
  const legit = await request('/auth/paste', { method: 'POST', body: { url } });
  assert.equal(legit.status, 200);
  const replay = await request('/auth/paste', { method: 'POST', body: { url } });
  assert.equal(replay.status, 400);
  assert.equal(belo.state.tokens, 1);
});

test('los pedidos que modifican datos exigen el mismo origen', async () => {
  const { request, login } = await setup();
  await login();
  const cross = await request('/api/belo/call', {
    method: 'POST',
    body: { name: 'get_balances' },
    origin: 'https://evil.test',
  });
  assert.equal(cross.status, 403);
  const missing = await request('/api/belo/call', { method: 'POST', body: { name: 'get_balances' }, origin: null });
  assert.equal(missing.status, 403);
});

test('el servidor solo reenvía herramientas del catálogo y nunca expone el token', async () => {
  const { request, login } = await setup();
  await login();
  const ok = await request('/api/belo/call', { method: 'POST', body: { name: 'get_balances' } });
  assert.deepEqual((await ok.json()).data, { data: [{ currency: 'USDC', balance: '1000' }] });
  const unknown = await request('/api/belo/call', { method: 'POST', body: { name: 'delete_account' } });
  assert.equal(unknown.status, 400);
  const session = await (await request('/api/session')).text();
  assert.doesNotMatch(session, /eyJ|refresh-/);
});

test('sin permiso de operar el servidor rechaza confirmaciones', async () => {
  const { request, login } = await setup({ scope: 'account:read transactions:read' });
  await login();
  const response = await request('/api/belo/call', {
    method: 'POST',
    body: { name: 'confirm_transfer', args: { transactionId: 'x' } },
  });
  assert.equal(response.status, 403);
});

test('las preferencias se guardan con versión y las decisiones solo las escribe el servidor', async () => {
  const { request, login } = await setup();
  await login();
  const first = await (await request('/api/settings')).json();
  assert.equal(first.version, 0);
  const saved = await request('/api/settings', {
    method: 'PUT',
    body: { version: 0, data: { ...first.data, goals: [{ id: 'g1' }], decisions: [{ id: 'fake' }] } },
  });
  const body = await saved.json();
  assert.equal(body.version, 1);
  assert.deepEqual(body.data.decisions, []);
  const stale = await request('/api/settings', { method: 'PUT', body: { version: 0, data: first.data } });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).version, 1);
});

test('dos confirmaciones simultáneas no superan el presupuesto del mes', async () => {
  const { request, login, belo } = await setup();
  await login();
  const current = await (await request('/api/settings')).json();
  await request('/api/settings', {
    method: 'PUT',
    body: {
      version: current.version,
      data: { ...current.data, rules: { operations: { transfer: true }, limits: { USDC: { monthly: '100' } } } },
    },
  });
  const quotes = [];
  for (let i = 0; i < 2; i++) {
    await request('/api/belo/call', {
      method: 'POST',
      body: {
        name: 'preview_transfer',
        args: { address: 'ana', addressType: 'BELOTAG', currency: 'USDC', quoteAmount: '75' },
      },
    });
    const review = {
      id: 'quote-' + (i + 1),
      kind: 'transfer',
      title: 'Ana',
      args: {},
      debits: [{ currency: 'USDC', amount: '75' }],
    };
    const check = await (await request('/api/belo/check', { method: 'POST', body: { review } })).json();
    assert.equal(check.verdict.allowed, true);
    quotes.push(review.id);
  }
  const results = await Promise.all(
    quotes.map((id) =>
      request('/api/belo/call', { method: 'POST', body: { name: 'confirm_transfer', args: { transactionId: id } } }),
    ),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
  assert.equal(belo.state.confirms.length, 1);
});

test('un token vencido se renueva una sola vez aunque lleguen pedidos simultáneos', async () => {
  const { request, login, belo } = await setup();
  belo.state.expiresIn = 30;
  await login();
  const responses = await Promise.all(
    [1, 2, 3].map(() => request('/api/belo/call', { method: 'POST', body: { name: 'get_balances' } })),
  );
  assert.deepEqual(
    responses.map((r) => r.status),
    [200, 200, 200],
  );
  assert.equal(belo.state.refreshes, 1);
});

test('cerrar sesión invalida la cookie y la página tiene encabezados de seguridad', async () => {
  const { request, login } = await setup();
  await login();
  await request('/auth/logout', { method: 'POST' });
  const after = await request('/api/belo/call', { method: 'POST', body: { name: 'get_balances' } });
  assert.equal(after.status, 401);
  const page = await request('/consultor/verify');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.match(page.headers.get('strict-transport-security'), /max-age/);
});

test('olvidar los datos borra las preferencias de la cuenta', async () => {
  const { request, login } = await setup();
  await login();
  const current = await (await request('/api/settings')).json();
  await request('/api/settings', {
    method: 'PUT',
    body: { version: current.version, data: { ...current.data, goals: [{ id: 'g1' }] } },
  });
  assert.equal((await request('/api/forget', { method: 'POST' })).status, 200);
  const fresh = await (await request('/api/settings')).json();
  assert.equal(fresh.version, 0);
  assert.deepEqual(fresh.data.goals, []);
});
