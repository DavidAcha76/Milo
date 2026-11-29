import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// rpc.js imports Expo-only modules; swap them for stubs so the real client runs under node --test.
const stubs = {
  'expo/fetch': 'export const fetch = (...args) => globalThis.rpcFetch(...args);',
  './connection': "export const MCP_URL = 'https://mcp.test/mcp';",
};
register('data:text/javascript,' + encodeURIComponent(`
const stubs = ${JSON.stringify(stubs)};
export async function resolve(specifier, context, next) {
  if (Object.hasOwn(stubs, specifier)) {
    return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), format: 'module', shortCircuit: true };
  }
  const resolved = await next(specifier, context);
  return resolved.url.endsWith('/src/belo/rpc.js') ? { ...resolved, format: 'module' } : resolved;
}`));
const { createMcpClient } = await import('../src/belo/rpc.js');

const session = () => ({ accessToken: 'token', expiresAt: Date.now() + 60_000 });
const json = (body, headers = {}) => new Response(JSON.stringify(body), {
  status: 200, headers: { 'Content-Type': 'application/json', ...headers },
});

// Fake belo MCP server: hands out a new session id on each initialize and answers tools/call through `tool`.
function fakeServer(tool) {
  const requests = [];
  let sessions = 0;
  globalThis.rpcFetch = async (url, init) => {
    const message = JSON.parse(init.body);
    const sessionId = init.headers['Mcp-Session-Id'];
    requests.push({ method: message.method, sessionId });
    if (message.method === 'initialize') {
      return json({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-11-25' } },
        { 'Mcp-Session-Id': 's' + ++sessions });
    }
    if (message.method === 'notifications/initialized') return new Response(null, { status: 202 });
    return tool(message, sessionId, init);
  };
  return requests;
}

test('el cliente abre una sesión MCP nueva cuando belo da por terminada la anterior', async () => {
  // Each MCP session serves one tools/call and then expires, as belo does after its session TTL.
  const expired = new Set();
  const requests = fakeServer((message, sessionId) => {
    if (expired.has(sessionId)) return new Response(null, { status: 404 });
    expired.add(sessionId);
    return json({ jsonrpc: '2.0', id: message.id, result: { structuredContent: { balances: [], session: sessionId } } });
  });
  const client = createMcpClient(session());

  assert.equal((await client.call('get_balances')).session, 's1');
  assert.equal((await client.call('get_balances')).session, 's2');
  assert.deepEqual(requests.filter((r) => r.method === 'initialize').map((r) => r.sessionId), [undefined, undefined]);
});

test('si belo termina la sesión al iniciarla, el cliente reintenta una vez y después informa el corte', async () => {
  const requests = fakeServer(() => new Response(null, { status: 404 }));
  const notified = globalThis.rpcFetch;
  globalThis.rpcFetch = async (url, init) => JSON.parse(init.body).method === 'notifications/initialized'
    ? (requests.push({ method: 'notifications/initialized' }), new Response(null, { status: 404 }))
    : notified(url, init);

  await assert.rejects(createMcpClient(session()).call('get_balances'), { message: /cerró la sesión/ });
  assert.equal(requests.filter((r) => r.method === 'initialize').length, 2);
});

test('una consulta que excede el tiempo de espera muestra un mensaje legible en vez de cancelarse en silencio', async (t) => {
  let toolCalled;
  const waiting = new Promise((resolve) => { toolCalled = resolve; });
  fakeServer((message, sessionId, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
    toolCalled();
  }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const client = createMcpClient(session());

  const pending = client.call('confirm_transfer', { transactionId: 'q1', waitForApproval: true });
  await waiting;
  t.mock.timers.tick(25_000);
  await assert.rejects(pending, (error) => error.name !== 'AbortError' && /tardó demasiado/.test(error.message));
});

test('cerrar el cliente cancela la consulta en curso sin mostrar un error', async () => {
  let toolCalled;
  const waiting = new Promise((resolve) => { toolCalled = resolve; });
  fakeServer((message, sessionId, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
    toolCalled();
  }));
  const client = createMcpClient(session());

  const pending = client.call('get_balances');
  await waiting;
  client.close();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('un evento SSE malformado se informa con un mensaje de la app', async () => {
  fakeServer(() => new Response('data: {no es json\n\n', { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
  await assert.rejects(createMcpClient(session()).call('get_balances'),
    (error) => !(error instanceof SyntaxError) && /no pudo leer/.test(error.message));
});

test('un cuerpo JSON malformado se informa con un mensaje de la app', async () => {
  fakeServer(() => new Response('{no es json', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  await assert.rejects(createMcpClient(session()).call('get_balances'),
    (error) => !(error instanceof SyntaxError) && /no pudo leer/.test(error.message));
});
