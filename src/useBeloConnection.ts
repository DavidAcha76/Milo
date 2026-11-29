import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { clearBeloSession, connectBelo, loadBeloSession, saveBeloSession, type BeloSession } from './belo/connection';
import { BeloSessionExpired, listBeloTools, type BeloTool } from './belo/mcp';

export function useBeloConnection() {
  const [session, setSession] = useState<BeloSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<BeloTool[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const changingSession = useRef(false);
  const expiringSession = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    loadBeloSession().then(saved => {
      if (active) setSession(saved);
    }).catch(() => {
      if (active) setNotice('No pudimos recuperar tu sesión. Volvé a conectar belo.');
    }).finally(() => {
      if (active) setLoadingSession(false);
    });
    return () => { active = false; };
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
    const timer = setTimeout(expire, remaining);
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active' && Date.now() >= session.expiresAt) expire();
    });

    setCatalog(null);
    setCatalogError(null);
    listBeloTools(session, controller.signal).then(tools => {
      if (!controller.signal.aborted) setCatalog(tools);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof BeloSessionExpired) {
        expire();
      } else {
        setCatalogError('No pudimos consultar el catálogo de belo. Probá actualizar en un momento.');
      }
    });

    return () => {
      controller.abort();
      clearTimeout(timer);
      appState.remove();
    };
  }, [session, revision]);

  async function toggleConnection(operations = false) {
    if (changingSession.current || loadingSession) return;
    changingSession.current = true;
    setBusy(true);
    setNotice(null);
    try {
      if (session) {
        await clearBeloSession();
        setSession(null);
      } else {
        const connected = await connectBelo(operations);
        if (connected) {
          await expiringSession.current;
          await saveBeloSession(connected);
          setCatalog(null);
          setCatalogError(null);
          setSession(connected);
        }
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No pudimos cambiar la conexión con belo.');
    } finally {
      changingSession.current = false;
      setBusy(false);
    }
  }

  return {
    session, connected: Boolean(session), loadingSession, busy, notice, catalog, catalogError, toggleConnection,
    reloadCatalog: () => setRevision(previous => previous + 1),
  };
}
