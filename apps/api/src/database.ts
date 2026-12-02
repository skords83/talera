import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';
import { librarySchema } from '@talera/domain';
import type { Actor } from '@talera/domain';

export function openDatabase() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL fehlt');
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000 });
}

export async function transaction<T>(pool: Pool, run: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      destroy = true;
      throw error;
    }
    throw error;
  } finally {
    client.release(destroy);
  }
}

export async function lockMigrations(client: PoolClient) {
  await client.query('SELECT pg_advisory_xact_lock(19387042)');
}

export async function migrate(pool: Pool) {
  const directory = new URL('../migrations/', import.meta.url);
  const files = (await readdir(directory)).filter(name => /^\d{3}-[a-z-]+\.sql$/.test(name)).sort();
  if (!files.length) throw new Error('Keine Migrationen gefunden');

  await transaction(pool, async client => {
    await lockMigrations(client);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations ORDER BY name',
    );
    for (const [index, migration] of rows.entries()) {
      if (files[index] !== migration.name) throw new Error('Unerwartete Migrationshistorie');
      const sql = await readFile(new URL(migration.name, directory), 'utf8');
      if (checksum(sql) !== migration.checksum) throw new Error('Geänderte Migration: ' + migration.name);
    }
    for (const name of files.slice(rows.length)) {
      const sql = await readFile(new URL(name, directory), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum(sql)]);
    }
  });
}

function checksum(sql: string) {
  return createHash('sha256').update(sql).digest('hex');
}

export async function readLibrary(pool: Pool, actor: Actor, libraryId?: string) {
  const { rows } = await pool.query(`
    SELECT l.id, l.name
    FROM memberships m JOIN libraries l ON l.id = m.library_id
    WHERE m.user_id = $1 AND ($2::uuid IS NULL OR l.id = $2)
  `, [actor.userId, libraryId ?? null]);
  return rows[0] ? librarySchema.parse(rows[0]) : null;
}
