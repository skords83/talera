import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import type { Pool } from 'pg';
import { transaction } from './database.js';

const lifetimeSeconds = 12 * 60 * 60;

export function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function createOwner(pool: Pool, login: string, password: string) {
  const hash = await hashPassword(password);
  return transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(19387043)');
    const existing = await client.query('SELECT 1 FROM users LIMIT 1');
    if (existing.rowCount) return false;
    const user = await client.query<{ id: string }>(
      'INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id', [login, hash],
    );
    const library = await client.query<{ id: string }>(
      'INSERT INTO libraries (name) VALUES ($1) RETURNING id', ['Meine Bibliothek'],
    );
    await client.query('INSERT INTO memberships VALUES ($1, $2, $3)', [user.rows[0].id, library.rows[0].id, 'owner']);
    return true;
  });
}

export async function startSession(pool: Pool, login: string, password: string, fallback: string, previous?: string) {
  const { rows: [user] } = await pool.query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE login = $1', [login],
  );
  const valid = await argon2.verify(user?.password_hash ?? fallback, password);
  if (!valid || !user) return null;
  const token = randomBytes(32).toString('base64url');
  await transaction(pool, async client => {
    await client.query('DELETE FROM sessions WHERE expires_at <= now() OR token_hash = $1', [
      previous ? tokenHash(previous) : null,
    ]);
    await client.query(
      "INSERT INTO sessions VALUES ($1, $2, now() + make_interval(secs => $3))",
      [tokenHash(token), user.id, lifetimeSeconds],
    );
  });
  return token;
}

export async function sessionActor(pool: Pool, token?: string) {
  if (!token) return null;
  const { rows } = await pool.query<{ userId: string }>(
    'SELECT user_id AS "userId" FROM sessions WHERE token_hash = $1 AND expires_at > now()', [tokenHash(token)],
  );
  return rows[0] ?? null;
}

export async function endSession(pool: Pool, token?: string) {
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest();
}

export function sessionToken(cookie: string | undefined, secure: boolean) {
  const name = secure ? '__Host-talera' : 'talera';
  const matches = cookie?.split(';').map(part => part.trim()).filter(part => part.startsWith(name + '='));
  if (matches?.length !== 1) return undefined;
  const token = matches[0].slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export function sessionCookie(token: string, secure: boolean) {
  const name = secure ? '__Host-talera' : 'talera';
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? lifetimeSeconds : 0}${secure ? '; Secure' : ''}`;
}
