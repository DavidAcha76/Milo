import { BeloSessionExpired } from '../shared/belo-mcp.mjs';
import { digest, randomToken } from './secrets.mjs';

const SESSION_DAYS = 30;
const REFRESH_MARGIN_MS = 60_000;

export function createSessions({ db, secrets, oauth }) {
  const refreshing = new Map();
  const latest = new Map();

  async function remove(idHash) {
    latest.delete(idHash);
    await db.query('delete from sessions where id_hash = $1', [idHash]);
  }

  async function refresh(session) {
    if (!session.refreshToken) {
      await remove(session.idHash);
      throw new BeloSessionExpired();
    }
    let tokens;
    try {
      tokens = await oauth.refresh({ clientId: session.clientId, refreshToken: session.refreshToken });
    } catch {
      await remove(session.idHash);
      throw new BeloSessionExpired();
    }
    const refreshToken = tokens.refreshToken ?? session.refreshToken;
    await db.query(
      `update sessions set access_token = $2, refresh_token = $3, access_expires_at = $4, scopes = coalesce($5, scopes)
       where id_hash = $1`,
      [
        session.idHash,
        secrets.encrypt(tokens.accessToken),
        secrets.encrypt(refreshToken),
        tokens.accessExpiresAt,
        tokens.scopes,
      ],
    );
    Object.assign(session, { accessToken: tokens.accessToken, refreshToken, accessExpiresAt: tokens.accessExpiresAt });
    if (latest.size > 5000) latest.clear();
    latest.set(session.idHash, {
      accessToken: tokens.accessToken,
      refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
    return session.accessToken;
  }

  return {
    async create(tokens, accountId) {
      const id = randomToken();
      const expiresAt = tokens.refreshToken
        ? new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000)
        : tokens.accessExpiresAt;
      await db.query(
        `insert into sessions (id_hash, account_id, client_id, access_token, refresh_token, access_expires_at, scopes, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          digest(id),
          accountId,
          tokens.clientId,
          secrets.encrypt(tokens.accessToken),
          tokens.refreshToken ? secrets.encrypt(tokens.refreshToken) : null,
          tokens.accessExpiresAt,
          tokens.scopes,
          expiresAt,
        ],
      );
      return { id, expiresAt };
    },

    async load(id) {
      if (typeof id !== 'string' || id.length < 20 || id.length > 100) return null;
      const idHash = digest(id);
      const [row] = await db.query(
        `update sessions set last_seen_at = now() where id_hash = $1 and expires_at > now()
         returning account_id, client_id, access_token, refresh_token, access_expires_at, scopes, expires_at`,
        [idHash],
      );
      if (!row) return null;
      try {
        return {
          idHash,
          accountId: row.account_id,
          clientId: row.client_id,
          accessToken: secrets.decrypt(row.access_token),
          refreshToken: row.refresh_token ? secrets.decrypt(row.refresh_token) : null,
          accessExpiresAt: new Date(row.access_expires_at),
          scopes: row.scopes,
          expiresAt: new Date(row.expires_at),
        };
      } catch {
        await remove(idHash);
        return null;
      }
    },

    async accessToken(session) {
      const newer = latest.get(session.idHash);
      if (newer && newer.accessExpiresAt > session.accessExpiresAt) Object.assign(session, newer);
      if (session.accessExpiresAt.getTime() - REFRESH_MARGIN_MS > Date.now()) return session.accessToken;
      if (!refreshing.has(session.idHash)) {
        refreshing.set(
          session.idHash,
          refresh(session).finally(() => refreshing.delete(session.idHash)),
        );
      }
      return refreshing.get(session.idHash);
    },

    async setAccount(session, accountId) {
      session.accountId = accountId;
      await db.query('update sessions set account_id = $2 where id_hash = $1', [session.idHash, accountId]);
    },

    destroy: remove,

    async cleanup() {
      await db.query('delete from sessions where expires_at < now()');
      await db.query('delete from login_attempts where expires_at < now()');
    },
  };
}
