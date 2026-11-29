import { fetch } from 'expo/fetch';
import { BeloSessionExpired, createMcpCore } from '../../shared/belo-mcp.mjs';
import { type BeloSession, MCP_URL } from './connection';

export { BeloSessionExpired };
export type BeloTool = { name: string };

export async function listBeloTools(session: BeloSession, signal: AbortSignal): Promise<BeloTool[]> {
  const core = createMcpCore({
    fetch: fetch as unknown as typeof globalThis.fetch,
    url: MCP_URL,
    timeout: 20_000,
    token: () => {
      if (!session.accessToken || session.expiresAt <= Date.now()) throw new BeloSessionExpired();
      return session.accessToken;
    },
  });
  const abort = () => core.close();
  signal.addEventListener('abort', abort);
  try {
    return await core.list();
  } finally {
    signal.removeEventListener('abort', abort);
    core.close();
  }
}
