import type { BeloSession, LoginMode } from './oauth';
import { api } from './api';

export type { BeloSession, LoginMode } from './oauth';
export const MCP_URL = '/api/belo';

type ServerSession = { connected: boolean; loginMode: LoginMode; scopes: string[]; expiresAt: number | null };

let mode: LoginMode = 'redirect';

const loginMessages: Record<string, string> = {
  failed: 'belo no completó el inicio de sesión. Volvé a intentar.',
  cancelled: 'Cancelaste el inicio de sesión en belo.',
  unavailable: 'No pudimos iniciar la conexión con belo. Intentá de nuevo en un momento.',
};

export function loginNotice(): string | null {
  const params = new URLSearchParams(window.location.search);
  const result = params.get('login');
  if (!result) return null;
  params.delete('login');
  const query = params.toString();
  window.history.replaceState(window.history.state, '', window.location.pathname + (query ? '?' + query : ''));
  return loginMessages[result] ?? null;
}

export function loginMode(): LoginMode {
  return mode;
}

export async function loadBeloSession(): Promise<BeloSession | null> {
  const session: ServerSession = await api('/api/session');
  mode = session.loginMode === 'paste' ? 'paste' : 'redirect';
  if (!session.connected || !session.expiresAt) return null;
  return { remote: true, expiresAt: session.expiresAt, scopes: session.scopes };
}

export async function connectBelo(operations = false): Promise<BeloSession | null> {
  const url = '/auth/login' + (operations ? '?operations=1' : '');
  if (mode === 'paste') window.open(url, '_blank', 'noopener');
  else window.location.assign(url);
  return null;
}

export async function completePastedLogin(callback: string): Promise<BeloSession | null> {
  const result: { connected: boolean } = await api('/auth/paste', { method: 'POST', body: { url: callback } });
  return result.connected ? loadBeloSession() : null;
}

export async function saveBeloSession(_session: BeloSession) {}

export async function clearBeloSession() {
  await api('/auth/logout', { method: 'POST' });
}

export async function forgetSavedData() {
  await api('/api/forget', { method: 'POST' });
}
