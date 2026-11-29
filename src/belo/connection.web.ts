import { finishBeloLogin, oauthRandomHex, prepareBeloLogin, type BeloLogin, type BeloSession } from './oauth';

export type { BeloSession } from './oauth';
export const MCP_URL = '/praxis/belo/catalog';
const PENDING_KEY = 'praxis.belo.login';
const LOGIN_TIMEOUT = 15 * 60 * 1000;
type PendingLogin = BeloLogin & { startedAt: number };

let session: BeloSession | null = null;
let completing: Promise<BeloSession | null> | null = null;

export async function connectBelo(operations = false): Promise<BeloSession | null> {
  const { hostname, origin, protocol } = window.location;
  if (protocol !== 'http:' || (hostname !== '127.0.0.1' && hostname !== 'localhost')) {
    throw new Error('Abrí Praxis desde la dirección local de Expo para conectar belo.');
  }

  const { url, attempt } = await prepareBeloLogin(`${origin}/`, await oauthRandomHex(), operations);
  const pending: PendingLogin = { ...attempt, startedAt: Date.now() };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  window.location.assign(url);
  return null;
}

export async function loadBeloSession(): Promise<BeloSession | null> {
  if (completing) return completing;
  const callback = new URL(window.location.href);
  if (!callback.searchParams.has('code') && !callback.searchParams.has('error')) {
    return session && session.expiresAt > Date.now() ? session : null;
  }

  window.history.replaceState(null, '', '/');
  const stored = sessionStorage.getItem(PENDING_KEY);
  sessionStorage.removeItem(PENDING_KEY);
  const pending: PendingLogin | null = stored ? JSON.parse(stored) : null;
  if (!pending || pending.redirect !== `${window.location.origin}/` || !Number.isFinite(pending.startedAt) ||
      Date.now() - pending.startedAt >= LOGIN_TIMEOUT) {
    throw new Error('El intento de conexión venció. Volvé a conectar belo.');
  }

  completing = finishBeloLogin(callback.toString(), pending).then(connected => {
    session = connected;
    return connected;
  }).finally(() => { completing = null; });
  return completing;
}

export async function saveBeloSession(connection: BeloSession) {
  session = connection;
}

export async function clearBeloSession() {
  session = null;
  sessionStorage.removeItem(PENDING_KEY);
}
