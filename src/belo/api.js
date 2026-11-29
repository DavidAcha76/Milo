const listeners = new Set();

export class ApiError extends Error {
  constructor(message, code, status, body) {
    super(message);
    this.name = code === 'blocked' ? 'PraxisBlocked' : 'ApiError';
    this.code = code;
    this.status = status;
    this.body = body;
  }
}

export function onSessionExpired(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @param {string} path @param {{ method?: string, body?: unknown, signal?: AbortSignal }} [options] @returns {Promise<any>} */
export async function api(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      signal,
      credentials: 'same-origin',
      headers:
        body === undefined
          ? { Accept: 'application/json' }
          : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('No pudimos comunicarnos con Praxis. Revisá tu conexión.', 'network', 0, null);
  }
  const payload = await response.json().catch(() => null);
  if (response.ok) return payload;
  const code = payload?.error ?? 'unknown';
  if (response.status === 401 && code === 'session_expired') for (const listener of listeners) listener();
  throw new ApiError(
    payload?.message ?? 'Praxis no pudo completar el pedido. Volvé a intentar.',
    code,
    response.status,
    payload,
  );
}
