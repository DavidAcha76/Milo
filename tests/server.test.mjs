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
  await writeFile(path.join(staticDir, 'index.html'), '<!doctype html><title>Milo</title>');
  const config = loadConfig({
    NODE_ENV: 'production',
    PUBLIC_URL: ORIGIN,
    SESSION_SECRET: 'x'.repeat(40),
    DATABASE_URL: 'memory://',
    STATIC_DIR: staticDir,
    ...options.env,
  });
  const db = await openDatabase(await testDatabaseUrl());
  databases.push(db);
  const belo = fakeBelo(options);
  const { app } = createApp({ config, db, fetch: belo.fetch, anthropicFetch: options.anthropicFetch });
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

function fakeClaude({ reply, stop = 'end_turn' } = {}) {
  const requests = [];
  const fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.origin !== 'https://api.anthropic.com' || url.pathname !== '/v1/messages') {
      throw new Error('Unexpected request ' + url.href);
    }
    const body = JSON.parse(init.body);
    requests.push(body);
    const message = {
      id: 'msg_' + requests.length,
      type: 'message',
      role: 'assistant',
      model: body.model,
      content: [{ type: 'text', text: JSON.stringify(reply) }],
      stop_reason: stop,
      stop_sequence: null,
      usage: { input_tokens: 900, output_tokens: 40 },
    };
    return new Response(JSON.stringify(message), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return { fetch, requests };
}

const payReply = {
  action: 'pay',
  amount: '20',
  currency: 'USDC',
  period: null,
  person: 'Ana',
  answer: null,
  cites: [],
};
const ask = (question) => ({ method: 'POST', body: { question }, cookies: new Map() });

test('el consultor sin clave no está disponible', async () => {
  const { request } = await setup();
  assert.deepEqual(await (await request('/api/consultor')).json(), { available: false });
  const response = await request('/api/consultor', ask('Quiero pagarle 20 USDC a Ana'));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'llm_unavailable');
});

test('el consultor interpreta sin sesión', async () => {
  const claude = fakeClaude({ reply: payReply });
  const { request } = await setup({ env: { ANTHROPIC_API_KEY: 'test-key' }, anthropicFetch: claude.fetch });
  assert.deepEqual(await (await request('/api/consultor')).json(), { available: true });
  const response = await request('/api/consultor', ask('Quiero pagarle 20 USDC a Ana'));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.action, 'pay');
  assert.equal(body.filter.amount, '20');
  const sent = claude.requests[0];
  assert.equal(sent.model, 'claude-haiku-5-5');
  assert.equal(sent.output_config.format.type, 'json_schema');
  assert.equal(sent.output_config.effort, 'low');
});

test('un rechazo del modelo da 502', async () => {
  const claude = fakeClaude({ reply: payReply, stop: 'refusal' });
  const { request } = await setup({ env: { ANTHROPIC_API_KEY: 'test-key' }, anthropicFetch: claude.fetch });
  const response = await request('/api/consultor', ask('Quiero pagar'));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, 'llm_failed');
});

test('una pregunta inválida da 400', async () => {
  const claude = fakeClaude({ reply: payReply });
  const { request } = await setup({ env: { ANTHROPIC_API_KEY: 'test-key' }, anthropicFetch: claude.fetch });
  assert.equal((await request('/api/consultor', ask('   '))).status, 400);
  assert.equal((await request('/api/consultor', ask('a'.repeat(501)))).status, 400);
  assert.equal(claude.requests.length, 0);
});

test('el tope diario corta el consultor', async () => {
  const claude = fakeClaude({ reply: payReply });
  const { request } = await setup({
    env: { ANTHROPIC_API_KEY: 'test-key', MILO_LLM_DAILY_LIMIT: '2' },
    anthropicFetch: claude.fetch,
  });
  assert.equal((await request('/api/consultor', ask('pagar 1'))).status, 200);
  assert.equal((await request('/api/consultor', ask('pagar 2'))).status, 200);
  assert.equal((await request('/api/consultor', ask('pagar 3'))).status, 503);
  assert.deepEqual(await (await request('/api/consultor')).json(), { available: false });
  assert.equal(claude.requests.length, 2);
});

test('el consultor limita la frecuencia', async () => {
  const claude = fakeClaude({ reply: payReply });
  const { request } = await setup({ env: { ANTHROPIC_API_KEY: 'test-key' }, anthropicFetch: claude.fetch });
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await request('/api/consultor', ask('pagar ' + i))).status);
  assert.deepEqual(statuses.slice(0, 20), Array(20).fill(200));
  assert.equal(statuses[20], 429);
});

test('la configuración rechaza un tope diario inválido', () => {
  const base = { PUBLIC_URL: ORIGIN, SESSION_SECRET: 'x'.repeat(40) };
  assert.throws(() => loadConfig({ ...base, MILO_LLM_DAILY_LIMIT: '0' }), /MILO_LLM_DAILY_LIMIT/);
  assert.equal(loadConfig(base).llmDailyLimit, 2000);
  assert.equal(loadConfig(base).llmModel, 'claude-haiku-5-5');
});

test('el consultor pide la respuesta sin razonamiento extendido y trata un corte como falla', async () => {
  const claude = fakeClaude({ reply: payReply, stop: 'max_tokens' });
  const { request } = await setup({ env: { ANTHROPIC_API_KEY: 'test-key' }, anthropicFetch: claude.fetch });
  const response = await request('/api/consultor', ask('Quiero pagar'));
  assert.equal(response.status, 502);
  assert.deepEqual(claude.requests[0].thinking, { type: 'disabled' });
});
