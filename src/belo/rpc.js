import { fetch } from 'expo/fetch';
import { READ_SCOPES } from '../../shared/belo-actions.mjs';
import { createMcpCore } from '../../shared/belo-mcp.mjs';
import { MCP_URL } from './connection';

export function createMcpClient(session) {
  const core = createMcpCore({
    fetch,
    url: MCP_URL,
    token: () => {
      if (session.expiresAt <= Date.now()) throw new Error('La sesión de belo venció. Volvé a conectar.');
      return session.accessToken;
    },
  });
  return {
    live: true,
    scopes: session.scopes ?? READ_SCOPES,
    session,
    close: core.close,
    call: core.call,
  };
}
