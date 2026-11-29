import { Platform } from 'react-native';
import { CAPABILITIES } from '../shared/belo-consultor.mjs';

const paths = { home: '/', consultor: '/consultor', connection: '/conexion', guide: '/guia' };
const tools = new Set([...Object.keys(CAPABILITIES), 'agent']);
const web = Platform.OS === 'web' && typeof window !== 'undefined';
const connectionReturnKey = 'praxis.connection.return';
const isOrigin = (value) => value === 'home' || value === 'guide';

export function readConnectionReturn() {
  if (!web) return null;
  try {
    const stored = window.sessionStorage.getItem(connectionReturnKey);
    if (!stored) return null;
    const [target, source] = stored.split(':');
    if (target !== 'home' && target !== 'pix' && !tools.has(target)) return null;
    return { target, origin: isOrigin(source) ? source : undefined };
  } catch {
    return null;
  }
}

export function saveConnectionReturn(target) {
  if (!web) return;
  try {
    if (target)
      window.sessionStorage.setItem(
        connectionReturnKey,
        target.origin ? target.target + ':' + target.origin : target.target,
      );
    else window.sessionStorage.removeItem(connectionReturnKey);
  } catch {
    // Native and storage-restricted browsers can still resume in the current screen.
  }
}

export function readRoute() {
  if (!web) return { page: 'home', tool: null };
  const [, first = '', second = ''] = window.location.pathname.split('/');
  if (first === 'consultor') {
    const tool = tools.has(second) ? second : null;
    const source = window.history.state?.miloOrigin;
    return {
      page: 'consultor',
      tool,
      ...(tool === 'pay' && new URLSearchParams(window.location.search).get('canal') === 'pix' && { pix: true }),
      ...(tool && isOrigin(source) && { origin: source }),
    };
  }
  if (first === 'conexion') return { page: 'connection', tool: null };
  if (first === 'guia') return { page: 'guide', tool: null };
  return { page: 'home', tool: null };
}

function pathFor(page, tool) {
  return page === 'consultor' && tool && tool !== 'dashboard' && tools.has(tool)
    ? `/consultor/${tool}`
    : (paths[page] ?? '/');
}

/** @param {string} page @param {string | null} tool @param {{replace?: boolean, pix?: boolean, origin?: string}} options */
export function writeRoute(page, tool, { replace = false, pix = false, origin } = {}) {
  if (!web) return;
  const next = pathFor(page, tool) + (tool === 'pay' && pix ? '?canal=pix' : '');
  if (window.location.pathname + window.location.search === next) return;
  const state = isOrigin(origin)
    ? { miloOrigin: origin, miloCanBack: !replace && window.location.pathname === paths[origin] }
    : null;
  if (replace) window.history.replaceState(state, '', next);
  else window.history.pushState(state, '', next);
}

export function backToOrigin(origin) {
  if (!web || !origin || window.history.state?.miloOrigin !== origin || !window.history.state.miloCanBack) return false;
  window.history.back();
  return true;
}

export function onRouteChange(listener) {
  if (!web) return () => {};
  const handle = () => listener(readRoute());
  window.addEventListener('popstate', handle);
  return () => window.removeEventListener('popstate', handle);
}
