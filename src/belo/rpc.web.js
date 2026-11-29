import { READ_SCOPES } from '../../shared/belo-actions.mjs';
import { api } from './api';

export function createMcpClient(session) {
  const requests = new Set();
  async function send(path, body) {
    const controller = new AbortController();
    requests.add(controller);
    try {
      return await api(path, { method: 'POST', body, signal: controller.signal });
    } finally {
      requests.delete(controller);
    }
  }
  return {
    live: true,
    remote: true,
    scopes: session.scopes ?? READ_SCOPES,
    session,
    close() {
      for (const controller of requests) controller.abort();
    },
    async call(name, args = {}) {
      return (await send('/api/belo/call', { name, args })).data;
    },
    async check(review, { reserved = {}, context } = {}) {
      return (await send('/api/belo/check', { review, reserved, context })).verdict;
    },
  };
}
