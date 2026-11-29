import { OPERATION_SCOPES, READ_SCOPES } from '../shared/belo-actions.mjs';
import { challengeFor, digest, randomToken } from './secrets.mjs';

const LOGIN_TTL_MS = 15 * 60 * 1000;

export class LoginError extends Error {
  constructor(message, code = 'login_failed') {
    super(message);
    this.name = 'LoginError';
    this.code = code;
    this.oauth = null;
  }
}

export function createBeloOAuth({ config, db, secrets, fetch }) {
  let metadata = null;

  async function json(url, init, message) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, { ...init, redirect: 'error', signal: controller.signal });
      const body = await response.json().catch(() => null);
      if (response.status === 429)
        throw new LoginError('belo recibió demasiados intentos. Esperá un minuto y volvé a intentar.');
      if (!response.ok) {
        const error = new LoginError(message);
        error.oauth = typeof body?.error === 'string' ? body.error : null;
        throw error;
      }
      if (!body || typeof body !== 'object') throw new LoginError(message);
      return body;
    } catch (error) {
      if (error instanceof LoginError) throw error;
      throw new LoginError(message);
    } finally {
      clearTimeout(timer);
    }
  }

  function issuerEndpoint(value) {
    if (typeof value === 'string') {
      const url = new URL(value);
      if (url.origin === config.beloIssuer && !url.username && !url.password && !url.hash) return url.href;
    }
    throw new LoginError('No pudimos verificar los datos de conexión de belo.');
  }

  async function discover() {
    if (metadata && metadata.until > Date.now()) return metadata;
    const message = 'No pudimos verificar los datos de conexión de belo. Intentá de nuevo en un momento.';
    const [resource, server] = await Promise.all([
      json(`${config.beloResource}/.well-known/oauth-protected-resource`, {}, message),
      json(`${config.beloIssuer}/.well-known/oauth-authorization-server`, {}, message),
    ]);
    if (
      resource.resource !== config.beloResource ||
      !Array.isArray(resource.authorization_servers) ||
      !resource.authorization_servers.includes(config.beloIssuer) ||
      server.issuer !== config.beloIssuer ||
      !Array.isArray(server.code_challenge_methods_supported) ||
      !server.code_challenge_methods_supported.includes('S256')
    ) {
      throw new LoginError(message);
    }
    const grants = Array.isArray(server.grant_types_supported) ? server.grant_types_supported : [];
    metadata = {
      authorize: issuerEndpoint(server.authorization_endpoint),
      token: issuerEndpoint(server.token_endpoint),
      register: issuerEndpoint(server.registration_endpoint),
      refresh: grants.includes('refresh_token'),
      until: Date.now() + 60 * 60 * 1000,
    };
    return metadata;
  }

  async function register(oauth, refresh) {
    const body = await json(
      oauth.register,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Praxis',
          application_type: 'native',
          redirect_uris: [config.redirect],
          grant_types: refresh ? ['authorization_code', 'refresh_token'] : ['authorization_code'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        }),
      },
      'belo no pudo registrar Praxis para el inicio de sesión.',
    );
    if (typeof body.client_id !== 'string' || !body.client_id) {
      throw new LoginError('belo no pudo registrar Praxis para el inicio de sesión.');
    }
    return body.client_id;
  }

  async function clientId(oauth, { renew = false } = {}) {
    if (!renew) {
      const [row] = await db.query('select client_id from oauth_clients where redirect_uri = $1', [config.redirect]);
      if (row) return row.client_id;
    }
    let id;
    try {
      id = await register(oauth, oauth.refresh);
    } catch (error) {
      if (!oauth.refresh) throw error;
      id = await register(oauth, false);
    }
    await db.query(
      `insert into oauth_clients (redirect_uri, client_id) values ($1, $2)
       on conflict (redirect_uri) do update set client_id = excluded.client_id, created_at = now()`,
      [config.redirect, id],
    );
    return id;
  }

  async function tokenRequest(oauth, params) {
    const body = await json(
      oauth.token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...params, resource: config.beloResource }).toString(),
      },
      'belo no pudo completar la conexión. Volvé a iniciar sesión.',
    );
    if (
      typeof body.access_token !== 'string' ||
      !body.access_token ||
      String(body.token_type).toLowerCase() !== 'bearer'
    ) {
      throw new LoginError('belo devolvió una sesión inválida. Volvé a iniciar sesión.');
    }
    const seconds = body.expires_in ?? 900;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
      throw new LoginError('belo devolvió una sesión vencida. Volvé a iniciar sesión.');
    }
    return {
      accessToken: body.access_token,
      refreshToken: typeof body.refresh_token === 'string' && body.refresh_token ? body.refresh_token : null,
      accessExpiresAt: new Date(Date.now() + seconds * 1000),
      scopes: typeof body.scope === 'string' ? body.scope.split(/\s+/).filter(Boolean) : null,
    };
  }

  return {
    async start({ operations, browser }) {
      const oauth = await discover();
      const client = await clientId(oauth);
      const state = randomToken();
      const verifier = randomToken();
      const scopes = [
        ...READ_SCOPES,
        ...(operations ? OPERATION_SCOPES : []),
        ...(oauth.refresh ? ['offline_access'] : []),
      ];
      await db.query('delete from login_attempts where browser_hash = $1 or expires_at < now()', [digest(browser)]);
      await db.query(
        `insert into login_attempts (state_hash, browser_hash, verifier, client_id, redirect_uri, operations, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          digest(state),
          digest(browser),
          secrets.encrypt(verifier),
          client,
          config.redirect,
          operations,
          new Date(Date.now() + LOGIN_TTL_MS),
        ],
      );
      const url = new URL(oauth.authorize);
      url.search = new URLSearchParams({
        client_id: client,
        response_type: 'code',
        redirect_uri: config.redirect,
        resource: config.beloResource,
        scope: scopes.join(' '),
        code_challenge: challengeFor(verifier),
        code_challenge_method: 'S256',
        state,
      }).toString();
      return url.href;
    },

    async finish({ callback, browser }) {
      let url;
      try {
        url = new URL(String(callback).trim());
      } catch {
        throw new LoginError('Pegá la dirección completa que quedó en la pestaña de belo.', 'invalid_callback');
      }
      const expected = new URL(config.redirect);
      const states = url.searchParams.getAll('state');
      if (url.origin !== expected.origin || url.pathname !== expected.pathname || states.length !== 1) {
        throw new LoginError('Esa dirección no corresponde a un inicio de sesión de Praxis.', 'invalid_callback');
      }
      const [attempt] = await db.query(
        'delete from login_attempts where state_hash = $1 and browser_hash = $2 returning verifier, client_id, redirect_uri, operations, expires_at',
        [digest(states[0]), digest(browser)],
      );
      if (!attempt || new Date(attempt.expires_at) < new Date()) {
        throw new LoginError(
          'El intento de conexión venció o se inició en otro navegador. Volvé a conectar belo.',
          'expired',
        );
      }
      const failure = url.searchParams.get('error');
      if (failure === 'access_denied') return null;
      const codes = url.searchParams.getAll('code');
      if (failure || codes.length !== 1 || !codes[0]) {
        throw new LoginError('belo no completó el inicio de sesión. Volvé a intentar.');
      }
      const oauth = await discover();
      const tokens = await tokenRequest(oauth, {
        grant_type: 'authorization_code',
        client_id: attempt.client_id,
        code: codes[0],
        code_verifier: secrets.decrypt(attempt.verifier),
        redirect_uri: attempt.redirect_uri,
      }).catch(async (error) => {
        if (error.oauth === 'invalid_client') await clientId(oauth, { renew: true }).catch(() => {});
        throw error;
      });
      const requested = [...READ_SCOPES, ...(attempt.operations ? OPERATION_SCOPES : [])];
      return { ...tokens, scopes: tokens.scopes ?? requested, clientId: attempt.client_id };
    },

    async refresh({ clientId: id, refreshToken }) {
      const oauth = await discover();
      return tokenRequest(oauth, { grant_type: 'refresh_token', client_id: id, refresh_token: refreshToken });
    },
  };
}
