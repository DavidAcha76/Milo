import { BELO_TOOLS } from './belo-actions.mjs';

export class BeloSessionExpired extends Error {
  constructor() {
    super('La sesión de belo venció. Volvé a conectar.');
    this.name = 'BeloSessionExpired';
  }
}

class SessionEnded extends Error {}

const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];

async function readJson(parse) {
  try {
    return await parse();
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new Error('belo devolvió una respuesta que Praxis no pudo leer.', { cause: error });
    throw error;
  }
}

async function streamPacket(body, id) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (!data) continue;
        const packet = await readJson(() => JSON.parse(data));
        if (packet.id === id) return packet;
      }
      if (buffer.length > 2_000_000) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  throw new Error('belo cerró la consulta antes de responder.');
}

function decodeTool(result) {
  let data = result?.structuredContent;
  if (data == null) {
    const raw = result?.content?.find((entry) => entry.type === 'text')?.text;
    if (raw)
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
  }
  if (result?.isError || data?.success === false || data?.ok === false || data?.error) {
    const code = String(data?.error?.code ?? data?.code ?? data?.type);
    if (/term|tos/i.test(code)) throw new Error('Revisá los términos de retiros Pix antes de cotizar.');
    if (/permission|forbidden|scope/i.test(code)) throw new Error('Revisá los permisos concedidos a Praxis en belo.');
    if (/expir/i.test(code)) throw new Error('La cotización venció. Prepará una nueva.');
    if (/insufficient/i.test(code)) throw new Error('El saldo informado por belo no alcanza para esta operación.');
    throw new Error('belo no pudo completar el pedido. Revisá los datos o consultá el estado de la operación.');
  }
  if (data == null) throw new Error('belo no devolvió datos utilizables para este pedido.');
  return data;
}

/**
 * @param {{ fetch: typeof globalThis.fetch, url: string, token: () => Promise<string> | string, timeout?: number }} options
 */
export function createMcpCore({ fetch, url, token, timeout = 25_000 }) {
  let version;
  let id = 0;
  let mcpSession;
  let initializing;
  let closed = false;
  const requests = new Set();

  async function send(method, params, notification = false) {
    if (closed) throw new BeloSessionExpired();
    const requestId = notification ? undefined : ++id;
    const headers = {
      Authorization: 'Bearer ' + (await token()),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (version) headers['MCP-Protocol-Version'] = version;
    if (mcpSession) headers['Mcp-Session-Id'] = mcpSession;
    const controller = new AbortController();
    requests.add(controller);
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: controller.signal,
        body: JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }),
      });
      if (response.status === 404 && headers['Mcp-Session-Id']) {
        version = mcpSession = initializing = undefined;
        throw new SessionEnded();
      }
      if (response.status === 401) throw new BeloSessionExpired();
      if (response.status === 403) throw new Error('Revisá los permisos de tu conexión con belo.');
      if (response.status === 429) throw new Error('belo recibió demasiadas consultas. Volvé a intentar en un minuto.');
      if (!response.ok) throw new Error('belo no pudo completar la consulta.');
      if (method === 'initialize') mcpSession = response.headers.get('Mcp-Session-Id');
      if (notification) return;
      const packet =
        response.headers.get('Content-Type')?.includes('text/event-stream') && response.body
          ? await streamPacket(response.body, requestId)
          : await readJson(() => response.json());
      if (packet?.id !== requestId || packet.jsonrpc !== '2.0' || !packet.result || packet.error) {
        throw new Error('belo no pudo completar la consulta.');
      }
      return packet.result;
    } catch (error) {
      if (error instanceof Object && 'name' in error && error.name === 'AbortError' && !closed) {
        throw new Error('belo tardó demasiado en responder. Consultá el estado de la operación antes de reintentar.', {
          cause: error,
        });
      }
      throw error;
    } finally {
      requests.delete(controller);
      clearTimeout(timer);
    }
  }

  async function initialize() {
    const result = await send('initialize', {
      clientInfo: { name: 'Praxis', version: '1.0.0' },
      protocolVersion: '2025-11-25',
      capabilities: {},
    });
    if (!versions.includes(result.protocolVersion)) {
      throw new Error('La conexión de belo necesita una actualización de Praxis.');
    }
    version = result.protocolVersion;
    await send('notifications/initialized', undefined, true);
  }

  async function request(method, params) {
    for (let attempt = 0; ; attempt++) {
      try {
        initializing ??= initialize().catch((error) => {
          initializing = undefined;
          throw error;
        });
        await initializing;
        return await send(method, params);
      } catch (error) {
        if (!(error instanceof SessionEnded) || attempt) {
          throw error instanceof SessionEnded
            ? new Error('belo cerró la sesión de la consulta. Volvé a intentar.')
            : error;
        }
      }
    }
  }

  return {
    close() {
      closed = true;
      for (const controller of requests) controller.abort();
    },
    async call(name, args = {}) {
      const fullName = 'belo_' + name;
      if (!BELO_TOOLS.has(fullName)) throw new Error('Herramienta fuera del catálogo de belo.');
      return decodeTool(await request('tools/call', { name: fullName, arguments: args }));
    },
    async list() {
      const tools = new Map();
      const seen = new Set();
      let cursor;
      do {
        const page = await request('tools/list', cursor ? { cursor } : {});
        if (!Array.isArray(page?.tools)) throw new Error('belo devolvió una lista de herramientas inválida.');
        for (const tool of page.tools) {
          if (typeof tool?.name === 'string' && tool.name) tools.set(tool.name, { name: tool.name });
        }
        cursor = typeof page.nextCursor === 'string' && page.nextCursor ? page.nextCursor : undefined;
        if (cursor && seen.has(cursor)) throw new Error('belo devolvió una lista de herramientas inválida.');
        if (cursor) seen.add(cursor);
      } while (cursor);
      return [...tools.values()];
    },
  };
}
