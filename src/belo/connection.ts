import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { finishBeloLogin, oauthRandomHex, prepareBeloLogin, type BeloSession, type LoginMode } from './oauth';
import { forgetLocalData } from './localData';

export type { BeloSession, LoginMode } from './oauth';
export const MCP_URL = 'https://b2b.belo.app/mcp';
const CALLBACK_PATH = '/oauth/callback';
const APP_CALLBACK = 'app.praxis.belo://oauth/callback';
const SESSION_KEY = 'praxis.belo.session';

const callbackPage = `<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Volver a Praxis</title>
<style>body{font:17px system-ui;background:#f5f5ee;color:#192325;margin:0;padding:32px}main{max-width:460px;margin:15vh auto}a{display:inline-block;color:#192325;background:#def5aa;padding:14px 20px;border-radius:12px;font-weight:650;text-decoration:none}</style>
<main><h1>Volvé a Praxis</h1><p>Continuá en la app para completar la conexión.</p>
<a href="${APP_CALLBACK}">Abrir Praxis</a></main>
<script>history.replaceState(null, '', '${CALLBACK_PATH}');window.location.replace('${APP_CALLBACK}');</script></html>`;

type LocalOAuthCallback = {
  start(state: string, page: string): Promise<number>;
  getCallback(): Promise<string | null>;
  stop(): Promise<void>;
};

export async function connectBelo(operations = false): Promise<BeloSession | null> {
  const bridge = requireOptionalNativeModule<LocalOAuthCallback>('LocalOAuthCallback');
  if (!bridge) throw new Error('Instalá la compilación de desarrollo de Praxis para iniciar sesión con belo.');

  const state = await oauthRandomHex();
  const port = await bridge.start(state, callbackPage).catch(() => {
    throw new Error('No pudimos preparar el regreso a Praxis. Volvé a intentar.');
  });
  const redirect = `http://127.0.0.1:${port}${CALLBACK_PATH}`;

  try {
    const { url, attempt } = await prepareBeloLogin(redirect, state, operations);
    const result = await WebBrowser.openAuthSessionAsync(url, APP_CALLBACK).catch(() => {
      throw new Error('No pudimos abrir el navegador para entrar a belo. Volvé a intentar.');
    });
    const target = await bridge.getCallback();
    if (!target) {
      if (result.type === 'success') throw new Error('No recibimos la respuesta de belo. Volvé a intentar.');
      return null;
    }

    return await finishBeloLogin(target, attempt);
  } finally {
    await bridge.stop().catch(() => undefined);
  }
}

export async function loadBeloSession(): Promise<BeloSession | null> {
  const saved = await SecureStore.getItemAsync(SESSION_KEY);
  if (!saved) return null;

  try {
    const session = JSON.parse(saved);
    if (
      typeof session?.accessToken === 'string' &&
      session.accessToken &&
      typeof session.expiresAt === 'number' &&
      session.expiresAt > Date.now()
    )
      return session;
  } catch {}
  await clearBeloSession();
  return null;
}

export async function saveBeloSession(session: BeloSession) {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearBeloSession() {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export function loginNotice(): string | null {
  return null;
}

export function loginMode(): LoginMode {
  return 'redirect';
}

export async function completePastedLogin(_callback: string): Promise<BeloSession | null> {
  throw new Error('Esta forma de conexión solo está disponible en la web.');
}

export async function forgetSavedData() {
  await forgetLocalData();
}
