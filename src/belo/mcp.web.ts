import { BeloSessionExpired } from '../../shared/belo-mcp.mjs';
import type { BeloSession } from './connection';
import { ApiError, api } from './api';

export { BeloSessionExpired };
export type BeloTool = { name: string };

export async function listBeloTools(_session: BeloSession, signal: AbortSignal): Promise<BeloTool[]> {
  try {
    const result: { tools: BeloTool[] } = await api('/api/belo/tools', { signal });
    return result.tools;
  } catch (error) {
    if (error instanceof ApiError && error.code === 'session_expired') throw new BeloSessionExpired();
    throw error;
  }
}
