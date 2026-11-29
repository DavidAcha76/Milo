const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const server = new URL(process.env.PRAXIS_SERVER_URL || 'http://127.0.0.1:8787');
const forwarded = /^\/(api|auth|healthz)(\/|$|\?)/;

function proxy(req, res) {
  const upstream = http.request(
    {
      hostname: server.hostname,
      port: server.port,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: req.headers.host },
    },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: 'server_unavailable',
        message: 'El servidor de Praxis no está corriendo. Usá npm run web.',
      }),
    );
  });
  req.pipe(upstream);
}

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const metro = enhanceMiddleware?.(middleware, metroServer) ?? middleware;
  return (req, res, next) => (forwarded.test(req.url ?? '') ? proxy(req, res) : metro(req, res, next));
};

module.exports = config;
