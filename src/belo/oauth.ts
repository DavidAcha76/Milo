import * as Crypto from 'expo-crypto';
import { fetch } from 'expo/fetch';

const BELO_RESOURCE = 'https://b2b.belo.app';
const BELO_ISSUER = 'https://bifrost.belo.app';
const OPERATION_SCOPES = ['transfers:initiate', 'pix:write', 'swaps:execute'];
const READ_SCOPES = [
  'account:read',
  'deposits:read',
  'transactions:read',
  'contacts:read',
  'vaults:read',
  'transfers:read',
  'pix:read',
];

export type BeloSession = { accessToken?: string; expiresAt: number; scopes?: string[]; remote?: boolean };
export type LoginMode = 'redirect' | 'paste';
export type BeloLogin = {
  state: string;
  verifier: string;
  redirect: string;
  clientId: string;
  tokenEndpoint: string;
  scopes?: string[];
};

export async function oauthRandomHex() {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function jsonRequest(url: string, errorMessage: string, init?: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, { ...init, redirect: 'error', signal: controller.signal }).catch(() => {
      throw new Error(errorMessage);
    });
    if (response.status === 429) {
      throw new Error('belo recibió demasiados intentos. Esperá un minuto y volvé a intentar.');
    }
    if (!response.ok) throw new Error(errorMessage);
    return await response.json().catch(() => {
      throw new Error(errorMessage);
    });
  } finally {
    clearTimeout(timeout);
  }
}

function issuerEndpoint(value: unknown): string {
  if (typeof value === 'string') {
    const url = new URL(value);
    if (url.origin === BELO_ISSUER && !url.username && !url.password && !url.hash) return value;
  }
  throw new Error('No pudimos verificar los datos de conexión de belo.');
}

async function discoverOAuth() {
  const message = 'No pudimos verificar los datos de conexión de belo. Revisá tu conexión e intentá de nuevo.';
  const [resource, metadata] = await Promise.all([
    jsonRequest(`${BELO_RESOURCE}/.well-known/oauth-protected-resource`, message),
    jsonRequest(`${BELO_ISSUER}/.well-known/oauth-authorization-server`, message),
  ]);
  if (
    resource?.resource !== BELO_RESOURCE ||
    !Array.isArray(resource.authorization_servers) ||
    !resource.authorization_servers.includes(BELO_ISSUER) ||
    metadata?.issuer !== BELO_ISSUER ||
    !Array.isArray(metadata.code_challenge_methods_supported) ||
    !metadata.code_challenge_methods_supported.includes('S256')
  ) {
    throw new Error(message);
  }
  return {
    authorize: issuerEndpoint(metadata.authorization_endpoint),
    token: issuerEndpoint(metadata.token_endpoint),
    register: issuerEndpoint(metadata.registration_endpoint),
  };
}

export async function prepareBeloLogin(redirect: string, state: string, operations = false) {
  const scopes = [...READ_SCOPES, ...(operations ? OPERATION_SCOPES : [])];
  const [oauth, verifier] = await Promise.all([discoverOAuth(), oauthRandomHex()]);
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  const registration = await jsonRequest(oauth.register, 'belo no pudo registrar Praxis para el inicio de sesión.', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Praxis',
      application_type: 'native',
      redirect_uris: [redirect],
      grant_types: ['authorization_code'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  const clientId = registration?.client_id;
  if (typeof clientId !== 'string' || !clientId) {
    throw new Error('belo no pudo registrar Praxis para el inicio de sesión.');
  }

  const authorization = new URL(oauth.authorize);
  authorization.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirect,
    resource: BELO_RESOURCE,
    scope: scopes.join(' '),
    code_challenge: digest.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
    code_challenge_method: 'S256',
    state,
  }).toString();

  const attempt: BeloLogin = { state, verifier, redirect, clientId, tokenEndpoint: oauth.token, scopes };
  return { url: authorization.toString(), attempt };
}

export async function finishBeloLogin(target: string, attempt: BeloLogin): Promise<BeloSession | null> {
  const { state, verifier, redirect, clientId, tokenEndpoint } = attempt;
  const callback = new URL(target, redirect);
  if (
    `${callback.origin}${callback.pathname}` !== redirect ||
    callback.searchParams.getAll('state').length !== 1 ||
    callback.searchParams.get('state') !== state
  ) {
    throw new Error('No pudimos verificar el inicio de sesión. Volvé a intentar.');
  }
  const oauthError = callback.searchParams.get('error');
  if (oauthError === 'access_denied') return null;
  const code = callback.searchParams.get('code');
  if (oauthError || callback.searchParams.getAll('code').length !== 1 || !code) {
    throw new Error('belo no completó el inicio de sesión. Volvé a intentar.');
  }

  const token = await jsonRequest(
    issuerEndpoint(tokenEndpoint),
    'belo no pudo completar la conexión. Volvé a iniciar sesión.',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        code,
        code_verifier: verifier,
        redirect_uri: redirect,
        resource: BELO_RESOURCE,
      }).toString(),
    },
  );
  if (
    typeof token?.access_token !== 'string' ||
    !token.access_token ||
    typeof token.token_type !== 'string' ||
    token.token_type.toLowerCase() !== 'bearer'
  ) {
    throw new Error('belo devolvió una sesión inválida. Volvé a iniciar sesión.');
  }
  const seconds = token.expires_in ?? 900;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    throw new Error('belo devolvió una sesión vencida. Volvé a iniciar sesión.');
  }
  const scopes = typeof token.scope === 'string' ? token.scope.split(/\s+/) : (attempt.scopes ?? READ_SCOPES);
  return { accessToken: token.access_token, expiresAt: Date.now() + seconds * 1000, scopes };
}
