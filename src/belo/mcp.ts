import { fetch } from 'expo/fetch';
import { type BeloSession, MCP_URL } from './connection';

export type BeloTool = { name: string };
type RpcMessage = { jsonrpc: '2.0'; id?: number; method: string; params?: object };

export class BeloSessionExpired extends Error {}

async function readEventStream(body: ReadableStream<Uint8Array>, id: number) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      for (let boundary = /\r?\n\r?\n/.exec(buffer); boundary; boundary = /\r?\n\r?\n/.exec(buffer)) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).replace(/^ /, '')).join('\n');
        if (!data) continue;
        const packet = JSON.parse(data);
        if (packet?.id === id) return packet;
      }
      if (buffer.length > 1_000_000) break;
    }
    throw new Error('belo cerró la conexión antes de responder.');
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function listBeloTools(session: BeloSession, signal: AbortSignal): Promise<BeloTool[]> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 20_000);

  let sessionId: string | null = null;
  let version: string | null = null;
  async function send(message: RpcMessage) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (sessionId) headers['Mcp-Session-Id'] = sessionId;
    if (version) headers['MCP-Protocol-Version'] = version;

    const response = await fetch(MCP_URL, {
      method: 'POST', headers, body: JSON.stringify(message), signal: controller.signal, redirect: 'error',
    });
    if (response.status === 401) throw new BeloSessionExpired();
    if (response.status === 403) throw new Error('belo no habilitó el acceso a las herramientas de esta sesión.');
    if (response.status === 429) throw new Error('belo recibió demasiadas consultas. Esperá un minuto y reintentá.');
    if (!response.ok) throw new Error('belo no respondió a la consulta de herramientas.');
    if (message.method === 'initialize') sessionId = response.headers.get('Mcp-Session-Id');
    if (message.id === undefined) return;

    const type = response.headers.get('Content-Type');
    const packet = type?.includes('text/event-stream') && response.body
      ? await readEventStream(response.body, message.id)
      : await response.json();
    if (packet?.jsonrpc !== '2.0' || packet.id !== message.id || !packet.result || packet.error) {
      throw new Error('belo no pudo completar la consulta de herramientas.');
    }
    return packet.result;
  }

  try {
    const initialized = await send({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: {
        protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'Praxis', version: '0.1.0' },
      },
    });
    if (!['2025-11-25', '2025-06-18', '2025-03-26'].includes(initialized?.protocolVersion)) {
      throw new Error('La versión del conector de belo requiere una actualización de Praxis.');
    }
    version = initialized.protocolVersion;
    await send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    const tools = new Map<string, BeloTool>();
    const seen = new Set<string>();
    let cursor: string | undefined;
    let requestId = 2;
    do {
      const page = await send({
        jsonrpc: '2.0', id: requestId++, method: 'tools/list', params: cursor ? { cursor } : {},
      });
      if (!Array.isArray(page?.tools)) throw new Error('belo devolvió una lista de herramientas inválida.');
      for (const tool of page.tools) {
        if (typeof tool?.name === 'string' && tool.name) tools.set(tool.name, { name: tool.name });
      }
      cursor = typeof page.nextCursor === 'string' && page.nextCursor ? page.nextCursor : undefined;
      if (cursor) {
        if (seen.has(cursor)) throw new Error('belo devolvió una lista de herramientas inválida.');
        seen.add(cursor);
      }
    } while (cursor);

    return [...tools.values()];
  } finally {
    signal.removeEventListener('abort', abort);
    clearTimeout(timeout);
    controller.abort();
  }
}
