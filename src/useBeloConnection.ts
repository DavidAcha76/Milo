import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  clearBeloSession,
  completePastedLogin,
  connectBelo,
  forgetSavedData,
  loadBeloSession,
  loginMode,
  loginNotice,
  saveBeloSession,
  type BeloSession,
} from './belo/connection';
import { BeloSessionExpired, listBeloTools, type BeloTool } from './belo/mcp';
import { onSessionExpired } from './belo/api';

const MAX_TIMER_MS = 2_147_483_647;

export function useBeloConnection() {
  const [session, setSession] = useState<BeloSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<BeloTool[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [awaitingPaste, setAwaitingPaste] = useState(false);
  const changingSession = useRef(false);
  const expiringSession = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    const message = loginNotice();
    if (message) setNotice(message);
    loadBeloSession()
      .then((saved) => {
        if (active) setSession(saved);
      })
      .catch(() => {
        if (active) setNotice('No pudimos recuperar tu sesión. Volvé a conectar belo.');
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });
    const stop =
      Platform.OS === 'web'
        ? onSessionExpired(() => {
            setSession(null);
            setNotice('Tu sesión terminó. Volvé a conectar belo para continuar.');
          })
        : () => {};
    return () => {
      active = false;
      stop();
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const expire = () => {
      if (controller.signal.aborted) return;
      controller.abort();
      setSession(null);
      setNotice('Tu sesión terminó. Volvé a conectar belo para continuar.');
      expiringSession.current = clearBeloSession().catch(() => undefined);
    };
    const remaining = session.expiresAt - Date.now();
    if (remaining <= 0) {
      expire();
      return;
    }
    const timer = remaining < MAX_TIMER_MS ? setTimeout(expire, remaining) : undefined;
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() >= session.expiresAt) expire();
    });

    setCatalog(null);
    setCatalogError(null);
    listBeloTools(session, controller.signal)
      .then((tools) => {
        if (!controller.signal.aborted) setCatalog(tools);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof BeloSessionExpired) expire();
        else setCatalogError('No pudimos consultar el catálogo de belo. Probá actualizar en un momento.');
      });

    return () => {
      controller.abort();
      clearTimeout(timer);
      appState.remove();
    };
  }, [session, revision]);

  async function change(task: () => Promise<void>, fallback: string) {
    if (changingSession.current || loadingSession) return;
    changingSession.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await task();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : fallback);
    } finally {
      changingSession.current = false;
      setBusy(false);
    }
  }

  function adopt(connected: BeloSession | null) {
    if (!connected) return;
    setAwaitingPaste(false);
    setCatalog(null);
    setCatalogError(null);
    setSession(connected);
  }

  return {
    session,
    connected: Boolean(session),
    loadingSession,
    busy,
    notice,
    catalog,
    catalogError,
    awaitingPaste,
    loginMode: loginMode(),
    reloadCatalog: () => setRevision((previous) => previous + 1),
    toggleConnection: (operations = false) =>
      change(async () => {
        if (session) {
          await clearBeloSession();
          setSession(null);
          return;
        }
        const connected = await connectBelo(operations);
        if (loginMode() === 'paste') setAwaitingPaste(true);
        if (connected) {
          await expiringSession.current;
          await saveBeloSession(connected);
          adopt(connected);
        }
      }, 'No pudimos cambiar la conexión con belo.'),
    completePaste: (callback: string) =>
      change(async () => adopt(await completePastedLogin(callback)), 'No pudimos completar la conexión.'),
    cancelPaste: () => setAwaitingPaste(false),
    forgetData: () =>
      change(async () => {
        await forgetSavedData();
        setNotice('Borramos los datos que Praxis tenía guardados.');
      }, 'No pudimos borrar tus datos.'),
  };
}
