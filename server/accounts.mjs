import { depositRows } from '../shared/belo-receive.mjs';
import { unwrap } from '../shared/belo-consultor.mjs';
import { MAX_SETTINGS_BYTES, settingsFrom } from '../shared/praxis-settings.mjs';
import { digest } from './secrets.mjs';

export class ConflictError extends Error {
  constructor(current) {
    super('Los datos cambiaron en otra pestaña o dispositivo.');
    this.name = 'ConflictError';
    this.current = current;
  }
}

export class AccountUnknownError extends Error {
  constructor() {
    super('Praxis todavía no identificó tu cuenta para leer tus reglas. Abrí Recibir cripto para reintentar.');
    this.name = 'AccountUnknownError';
  }
}

function tokenSubject(accessToken, issuer) {
  const [, payload] = accessToken.split('.');
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return claims?.iss === issuer && typeof claims.sub === 'string' && claims.sub ? claims.sub : null;
  } catch {
    return null;
  }
}

const routeText = (route) => JSON.stringify([route.currency, route.network, route.address, route.memo ?? '']);

export function createAccounts({ db, config }) {
  async function ensure(id) {
    await db.query('insert into accounts (id) values ($1) on conflict (id) do nothing', [id]);
    return id;
  }

  async function fromRoutes(core) {
    const routes = depositRows(unwrap(await core.call('get_deposit_addresses')));
    if (!routes.length) return null;
    const aliases = routes.map((route) => digest('route:' + routeText(route)));
    const known = await db.query(
      'select account_id, count(*)::int as votes from route_aliases where digest = any($1) group by account_id order by votes desc',
      [aliases],
    );
    const id = known[0]?.account_id ?? 'routes:' + digest(routes.map(routeText).sort().join('\n'));
    await ensure(id);
    for (const alias of aliases) {
      await db.query('insert into route_aliases (digest, account_id) values ($1, $2) on conflict (digest) do nothing', [
        alias,
        id,
      ]);
    }
    return id;
  }

  async function settingsRow(query, id) {
    const [row] = await query('select data, version from settings where account_id = $1', [id]);
    return row ? { data: settingsFrom(row.data), version: row.version } : { data: settingsFrom(null), version: 0 };
  }

  function serialized(data) {
    const text = JSON.stringify(data);
    if (Buffer.byteLength(text) > MAX_SETTINGS_BYTES)
      throw new Error('Los datos guardados superan el tamaño permitido.');
    return text;
  }

  async function lockedRow(tx, id) {
    await tx.query(
      'insert into settings (account_id, data, version) values ($1, $2::jsonb, 0) on conflict (account_id) do nothing',
      [id, serialized(settingsFrom(null))],
    );
    await tx.query('select 1 from settings where account_id = $1 for update', [id]);
    return settingsRow(tx.query, id);
  }

  return {
    async identify({ accessToken, core }) {
      const subject = tokenSubject(accessToken, config.beloIssuer);
      if (subject) return ensure('belo:' + subject);
      return fromRoutes(core).catch(() => null);
    },

    read(id) {
      return settingsRow((sql, params) => db.query(sql, params), id);
    },

    async save(id, incoming, version) {
      const proposed = settingsFrom(incoming);
      return db.transaction(async (tx) => {
        const current = await lockedRow(tx, id);
        if (current.version !== version) throw new ConflictError(current);
        const next = { ...proposed, decisions: current.data.decisions };
        const [row] = await tx.query(
          'update settings set data = $2::jsonb, version = version + 1, updated_at = now() where account_id = $1 returning version',
          [id, serialized(next)],
        );
        return { data: next, version: row.version };
      });
    },

    async update(id, change) {
      return db.transaction(async (tx) => {
        const current = await lockedRow(tx, id);
        const next = await change(current.data);
        if (next === current.data) return current;
        const [row] = await tx.query(
          'update settings set data = $2::jsonb, version = version + 1, updated_at = now() where account_id = $1 returning version',
          [id, serialized(settingsFrom(next))],
        );
        return { data: settingsFrom(next), version: row.version };
      });
    },

    async forget(id) {
      await db.query('delete from accounts where id = $1', [id]);
    },
  };
}
