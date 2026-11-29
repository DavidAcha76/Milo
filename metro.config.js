const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const { getDefaultConfig } = require('expo/metro-config');
const { BELO_TOOLS } = require('./shared/belo-actions.mjs');

const config = getDefaultConfig(__dirname);
const upstreamUrl = 'https://b2b.belo.app/mcp';
const catalogPath = '/praxis/belo/catalog';
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const methods = new Set(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);

function reject(res, status) {
  res.writeHead(status, { 'Cache-Control': 'no-store' });
  res.end();
}

async function forwardCatalog(req, res) {
  const { host, origin, authorization } = req.headers;
  if (!loopback.has(req.socket.remoteAddress) || !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host ?? '') ||
      origin !== `http://${host}`) {
    return reject(res, 403);
  }
  if (req.method !== 'POST') return reject(res, 405);
  if (!authorization?.startsWith('Bearer ')) return reject(res, 401);
  if (req.headers['content-type'] !== 'application/json') return reject(res, 415);

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 27_000);
  const cancel = () => abort.abort();
  res.once('close', cancel);
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 16_384) return reject(res, 413);
      chunks.push(chunk);
    }
    let message;
    try {
      message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return reject(res, 400);
    }
    if (message?.jsonrpc !== '2.0' || !methods.has(message.method) ||
        (message.method === 'tools/call' && !BELO_TOOLS.has(message.params?.name))) return reject(res, 400);

    const headers = { authorization, 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    for (const key of ['mcp-session-id', 'mcp-protocol-version']) {
      if (typeof req.headers[key] === 'string') headers[key] = req.headers[key];
    }
    const upstream = await fetch(upstreamUrl, {
      method: 'POST', headers, body: JSON.stringify(message), signal: abort.signal, redirect: 'error',
    });
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const serverSession = upstream.headers.get('mcp-session-id');
    if (serverSession) res.setHeader('Mcp-Session-Id', serverSession);
    const type = upstream.headers.get('content-type')?.split(';', 1)[0];
    res.statusCode = upstream.status;
    if (upstream.body && (type === 'application/json' || type === 'text/event-stream')) {
      res.setHeader('Content-Type', `${type}; charset=utf-8`);
      await pipeline(Readable.fromWeb(upstream.body), res);
    } else {
      res.end();
      await upstream.body?.cancel();
    }
  } catch {
    if (!res.headersSent && !res.destroyed) reject(res, 502);
    else if (!res.destroyed) res.end();
  } finally {
    clearTimeout(timer);
    res.off('close', cancel);
  }
}

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const metro = enhanceMiddleware?.(middleware, server) ?? middleware;
  return (req, res, next) => {
    if (req.url === catalogPath) return void forwardCatalog(req, res);
    return metro(req, res, next);
  };
};

module.exports = config;
