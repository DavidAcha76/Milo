import { Platform } from 'react-native';
import { CAPABILITIES } from '../shared/belo-consultor.mjs';

const paths = { home: '/', consultor: '/consultor', connection: '/conexion', guide: '/guia' };
const tools = new Set([...Object.keys(CAPABILITIES), 'agent']);
const web = Platform.OS === 'web' && typeof window !== 'undefined';

export function readRoute() {
  if (!web) return { page: 'home', tool: null };
  const [, first = '', second = ''] = window.location.pathname.split('/');
  if (first === 'consultor') return { page: 'consultor', tool: tools.has(second) ? second : null };
  if (first === 'conexion') return { page: 'connection', tool: null };
  if (first === 'guia') return { page: 'guide', tool: null };
  return { page: 'home', tool: null };
}

function pathFor(page, tool) {
  return page === 'consultor' && tool && tool !== 'dashboard' && tools.has(tool)
    ? `/consultor/${tool}`
    : (paths[page] ?? '/');
}

export function writeRoute(page, tool, replace = false) {
  if (!web) return;
  const next = pathFor(page, tool);
  if (window.location.pathname === next) return;
  if (replace) window.history.replaceState(null, '', next);
  else window.history.pushState(null, '', next);
}

export function onRouteChange(listener) {
  if (!web) return () => {};
  const handle = () => listener(readRoute());
  window.addEventListener('popstate', handle);
  return () => window.removeEventListener('popstate', handle);
}
