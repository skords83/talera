import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { before, after, test } from 'node:test';
import pg from 'pg';
import { createApp } from '../apps/api/dist/app.js';
import { createOwner } from '../apps/api/dist/auth.js';
import { migrate, readLibrary } from '../apps/api/dist/database.js';
import { owner, testDatabaseUrl } from './fixtures.mjs';

const connectionString = testDatabaseUrl();
const schema = 'fixture_' + randomBytes(8).toString('hex');
const admin = new pg.Pool({ connectionString });
const pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
const origin = 'https://talera.example.test';
const session = '/api/v1/session';
let app;

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  await Promise.all([migrate(pool), migrate(pool)]);
  const created = await Promise.all([
    createOwner(pool, owner.login, owner.password),
    createOwner(pool, owner.login, owner.password),
  ]);
  assert.deepEqual(created.sort(), [false, true]);
  app = await createApp(pool, origin);
  await app.ready();
});

after(async () => {
  await app?.close();
  await pool.end();
  try {
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  } finally {
    await admin.end();
  }
});

test('Migrationen sind wiederholbar und die Datenbank ist erreichbar', async () => {
  await migrate(pool);
  const { rows } = await pool.query('SELECT name FROM schema_migrations ORDER BY name');
  assert.deepEqual(rows, [{ name: '001-foundation.sql' }, { name: '002-library.sql' }, { name: '003-editor-and-page-order.sql' }, { name: '004-organization.sql' }, { name: '005-inbox.sql' }, { name: '006-mcp.sql' }, { name: '007-tag-management.sql' }]);
  const health = await app.inject('/api/v1/health');
  assert.equal(health.statusCode, 200);
});

test('Abweichende Migrationsprüfsummen verhindern den Start', async () => {
  const { rows: [migration] } = await pool.query('SELECT name, checksum FROM schema_migrations');
  await pool.query('UPDATE schema_migrations SET checksum = $1 WHERE name = $2', ['fixture-checksum', migration.name]);
  try {
    await assert.rejects(migrate(pool), /Geänderte Migration/);
  } finally {
    await pool.query('UPDATE schema_migrations SET checksum = $1 WHERE name = $2', [migration.checksum, migration.name]);
  }
  await migrate(pool);
});

test('Anmeldung validiert Eingaben, prüft die Origin und speichert nur den Token-Hash', async () => {
  assert.equal((await app.inject('/api/v1/library')).statusCode, 401);
  assert.equal((await app.inject({ method: 'POST', url: session, payload: owner })).statusCode, 403);
  assert.equal((await login({ ...owner, libraryId: 'extra' })).statusCode, 400);
  assert.equal((await login({ ...owner, password: 'synthetic-invalid-password' })).statusCode, 401);
  const signedIn = await login(owner);
  assert.equal(signedIn.statusCode, 204);
  const setCookie = signedIn.headers['set-cookie'];
  assert.match(setCookie, /^__Host-talera=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200; Secure$/);
  const cookie = setCookie.split(';')[0];
  const { rows: [record] } = await pool.query('SELECT token_hash FROM sessions');
  assert.equal(record.token_hash.length, 32);
  assert.notEqual(record.token_hash.toString('base64url'), cookie.slice('__Host-talera='.length));
  const library = await app.inject({ url: '/api/v1/library', headers: { cookie } });
  assert.equal(library.statusCode, 200);
  assert.equal(library.headers['cache-control'], 'no-store');
  assert.equal(library.json().name, 'Meine Bibliothek');

  const restarted = await createApp(pool, origin);
  try {
    assert.equal((await restarted.inject({ url: '/api/v1/library', headers: { cookie } })).statusCode, 200);
  } finally {
    await restarted.close();
  }
  assert.equal((await app.inject({ method: 'DELETE', url: session, headers: { cookie } })).statusCode, 403);
  const signedOut = await app.inject({ method: 'DELETE', url: session, headers: { cookie, origin } });
  assert.equal(signedOut.statusCode, 204);
  assert.match(signedOut.headers['set-cookie'], /Max-Age=0; Secure/);
  assert.equal((await app.inject({ url: '/api/v1/library', headers: { cookie } })).statusCode, 401);
});

test('Abgelaufene Sitzungen gewähren keinen Zugriff', async () => {
  const result = await login(owner);
  assert.equal(result.statusCode, 204);
  const cookie = result.headers['set-cookie'].split(';')[0];
  await pool.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
  assert.equal((await app.inject({ url: '/api/v1/library', headers: { cookie } })).statusCode, 401);
});

test('Bibliotheken bleiben auch bei expliziter ID durch Mitgliedschaften getrennt', async () => {
  const { rows: [user] } = await pool.query('SELECT id, password_hash FROM users WHERE login = $1', [owner.login]);
  const { rows: [second] } = await pool.query(
    'INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id', ['fixture-second', user.password_hash],
  );
  const { rows: [other] } = await pool.query('INSERT INTO libraries (name) VALUES ($1) RETURNING id', ['Fixture-Bibliothek']);
  assert.equal(await readLibrary(pool, { userId: second.id }), null);
  const signedIn = await login({ ...owner, login: 'fixture-second' });
  assert.equal(signedIn.statusCode, 204);
  const cookie = signedIn.headers['set-cookie'].split(';')[0];
  assert.equal((await app.inject({ url: '/api/v1/library', headers: { cookie } })).statusCode, 403);
  await pool.query('INSERT INTO memberships VALUES ($1, $2, $3)', [second.id, other.id, 'owner']);
  const own = await readLibrary(pool, { userId: user.id });
  assert.equal((await readLibrary(pool, { userId: second.id }, other.id)).id, other.id);
  assert.equal(await readLibrary(pool, { userId: user.id }, other.id), null);
  assert.equal(await readLibrary(pool, { userId: second.id }, own.id), null);
  const response = await app.inject({ url: '/api/v1/library?libraryId=' + own.id, headers: { cookie } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().id, other.id);
});

test('Anmeldeversuche werden serverseitig begrenzt', async () => {
  const throttled = await createApp(pool, origin);
  try {
    for (let index = 0; index < 8; index++) {
      const result = await throttled.inject({ method: 'POST', url: session, headers: { origin }, payload: {} });
      assert.equal(result.statusCode, 400);
    }
    const result = await throttled.inject({ method: 'POST', url: session, headers: { origin }, payload: owner });
    assert.equal(result.statusCode, 429);
  } finally {
    await throttled.close();
  }
});

test('Nur der konfigurierte Proxy liefert die Client-IP für das Login-Limit', async () => {
  const proxy = '192.0.2.10';
  const proxied = await createApp(pool, origin, false, proxy);
  const attempt = (remoteAddress, forwardedFor) => proxied.inject({
    method: 'POST', url: session, remoteAddress, payload: {},
    headers: { origin, 'x-forwarded-for': forwardedFor },
  });
  try {
    for (let index = 1; index <= 8; index++) {
      assert.equal((await attempt(proxy, `203.0.113.${index}, 198.51.100.10`)).statusCode, 400);
      assert.equal((await attempt('192.0.2.11', `203.0.113.${index}`)).statusCode, 400);
      assert.equal((await attempt(proxy, 'not-an-ip')).statusCode, 400);
    }
    assert.equal((await attempt(proxy, '203.0.113.99, 198.51.100.10')).statusCode, 429);
    assert.equal((await attempt(proxy, '203.0.113.99, 2001:db8::10')).statusCode, 400);
    assert.equal((await attempt('192.0.2.11', '203.0.113.99')).statusCode, 429);
    assert.equal((await attempt(proxy, '203.0.113.99, invalid')).statusCode, 429);
    const spoofedOrigin = await proxied.inject({
      method: 'POST', url: session, remoteAddress: proxy, payload: owner,
      headers: { origin: 'https://other.example.test', 'x-forwarded-host': new URL(origin).host, 'x-forwarded-proto': 'https' },
    });
    assert.equal(spoofedOrigin.statusCode, 403);
  } finally {
    await proxied.close();
  }
});

test('Proxy-Konfiguration verlangt eine feste IPv4-Adresse und HTTPS', async () => {
  for (const address of ['', 'true', '192.0.2.0/24']) {
    await assert.rejects(createApp(pool, origin, false, address), /TRUSTED_PROXY_IP/);
  }
  await assert.rejects(createApp(pool, 'http://localhost:8080', false, '192.0.2.10'), /TRUSTED_PROXY_IP/);
});

function login(payload) {
  return app.inject({ method: 'POST', url: session, headers: { origin }, payload });
}
