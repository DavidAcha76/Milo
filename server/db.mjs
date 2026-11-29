import { mkdir } from 'node:fs/promises';

const migrations = [
  `create table accounts (
    id text primary key,
    created_at timestamptz not null default now()
  )`,
  `create table settings (
    account_id text primary key references accounts(id) on delete cascade,
    data jsonb not null,
    version integer not null default 1,
    updated_at timestamptz not null default now()
  )`,
  `create table route_aliases (
    digest text primary key,
    account_id text not null references accounts(id) on delete cascade
  )`,
  `create table oauth_clients (
    redirect_uri text primary key,
    client_id text not null,
    created_at timestamptz not null default now()
  )`,
  `create table login_attempts (
    state_hash text primary key,
    browser_hash text not null,
    verifier text not null,
    client_id text not null,
    redirect_uri text not null,
    operations boolean not null,
    expires_at timestamptz not null
  )`,
  `create table sessions (
    id_hash text primary key,
    account_id text references accounts(id) on delete set null,
    client_id text not null,
    access_token text not null,
    refresh_token text,
    access_expires_at timestamptz not null,
    scopes text[] not null,
    expires_at timestamptz not null,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
  )`,
  `create index sessions_expires_at on sessions (expires_at)`,
  `create index login_attempts_expires_at on login_attempts (expires_at)`,
];

function fromPool(pool) {
  return {
    async query(sql, params = []) {
      return (await pool.query(sql, params)).rows;
    },
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const result = await work({ query: async (sql, params = []) => (await client.query(sql, params)).rows });
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

function fromPglite(pglite) {
  return {
    async query(sql, params = []) {
      return (await pglite.query(sql, params)).rows;
    },
    transaction(work) {
      return pglite.transaction((tx) =>
        work({ query: async (sql, params = []) => (await tx.query(sql, params)).rows }),
      );
    },
    close: () => pglite.close(),
  };
}

export async function openDatabase(url) {
  let db;
  if (url === 'memory://' || url.startsWith('pglite://')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const dir = url === 'memory://' ? undefined : url.slice('pglite://'.length);
    if (dir) await mkdir(dir, { recursive: true });
    db = fromPglite(new PGlite(dir));
  } else {
    const { default: pg } = await import('pg');
    db = fromPool(
      new pg.Pool({ connectionString: url, max: 10, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 }),
    );
  }
  await migrate(db);
  return db;
}

async function migrate(db) {
  await db.query('create table if not exists schema_migrations (version integer primary key)');
  await db.transaction(async (tx) => {
    await tx.query('lock table schema_migrations in exclusive mode');
    const done = new Set((await tx.query('select version from schema_migrations')).map((row) => row.version));
    for (const [index, sql] of migrations.entries()) {
      if (done.has(index + 1)) continue;
      await tx.query(sql);
      await tx.query('insert into schema_migrations (version) values ($1)', [index + 1]);
    }
  });
}
