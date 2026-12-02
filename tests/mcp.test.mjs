import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import { Readable } from 'node:stream';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import pg from 'pg';
import { createApp } from '../apps/api/dist/app.js';
import { createOwner } from '../apps/api/dist/auth.js';
import { migrate } from '../apps/api/dist/database.js';
import { fixturePng, owner, samplePdf, testDatabaseUrl } from './fixtures.mjs';
import { authorization, authorize, exchange, fixtureRedirect, register, rpc } from './mcp-fixtures.mjs';

const schema = 'mcp_' + randomBytes(8).toString('hex');
const admin = new pg.Pool({ connectionString: testDatabaseUrl() });
const pool = new pg.Pool({ connectionString: testDatabaseUrl(), options: '-c search_path=' + schema });
let app, origin, cookie, otherCookie, foreignCookie;

async function session(input) {
  const response = await fetch(origin + '/api/v1/session', { method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
  assert.equal(response.status, 204);
  return response.headers.get('set-cookie').split(';')[0];
}

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  await migrate(pool);
  await createOwner(pool, owner.login, owner.password);
  await pool.query(`WITH u AS (INSERT INTO users (login,password_hash)
     SELECT 'fixture-other',password_hash FROM users RETURNING id)
    INSERT INTO memberships SELECT u.id,l.id,'owner' FROM u CROSS JOIN libraries l`);
  await pool.query(`WITH u AS (INSERT INTO users (login,password_hash)
     SELECT 'fixture-foreign',password_hash FROM users WHERE login=$1 RETURNING id),
     l AS (INSERT INTO libraries (name) VALUES ('Fiktive zweite Bibliothek') RETURNING id)
    INSERT INTO memberships SELECT u.id,l.id,'owner' FROM u CROSS JOIN l`, [owner.login]);
  ({ app, origin } = await startMcpFixture());
  cookie = await session(owner);
  otherCookie = await session({ ...owner, login: 'fixture-other' });
  foreignCookie = await session({ ...owner, login: 'fixture-foreign' });
});

after(async () => {
  await app?.close();
  await pool.end();
  await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await admin.end();
});

async function startMcpFixture() {
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const app = await createApp(pool, origin, false, undefined, { enabled: true, redirects: [fixtureRedirect], fileOrigins: ['https://files.fixture.example'] });
  await app.listen({ host: '127.0.0.1', port });
  return { app, origin };
}

async function client(token, modern = false, endpoint = origin) {
  const client = new Client({ name: 'fixture-mcp', version: '1.0.0' },
    { versionNegotiation: { mode: modern ? { pin: '2026-07-28' } : 'legacy' } });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint + '/mcp'), {
    authProvider: token ? { token: async () => token } : undefined,
  });
  await client.connect(transport);
  return { client, transport };
}
const invoke = async (client, name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
const data = async (client, name, args) => {
  const result = await invoke(client, name, args);
  assert.equal(result?.ok, true, JSON.stringify(result));
  return result.data;
};

test('MCP entdeckt beide Protokollgenerationen und schützt alle fachlichen Aufrufe', async () => {
  const disabled = await createApp(pool, origin);
  try {
    assert.equal((await disabled.inject('/mcp')).statusCode, 404);
    assert.equal((await disabled.inject('/.well-known/oauth-authorization-server')).statusCode, 404);
  } finally { await disabled.close(); }
  const rejectedRegistration = await fetch(origin + '/oauth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uris: ['https://outside.fixture.example/redirect'] }),
  });
  assert.equal((await rejectedRegistration.json()).error, 'invalid_redirect_uri');
  const registered = await register(origin);
  const auth = authorization(origin, registered);
  const invalidScope = new URL(auth.url);
  invalidScope.searchParams.set('scope', 'unbekannt');
  const scopeError = await fetch(invalidScope, { redirect: 'manual' });
  assert.equal(scopeError.status, 302);
  const callback = new URL(scopeError.headers.get('location'));
  assert.equal(callback.searchParams.get('error'), 'invalid_scope');
  assert.equal(callback.searchParams.get('iss'), origin);
  assert.equal(callback.searchParams.get('state'), auth.request.state);
  invalidScope.searchParams.set('redirect_uri', 'https://outside.fixture.example/redirect');
  assert.equal((await fetch(invalidScope, { redirect: 'manual' })).status, 400);
  const meta = await (await fetch(origin + '/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(meta.resource, origin + '/mcp');
  const init = await rpc(origin, 'initialize', { protocolVersion: '2025-11-25', capabilities: {},
    clientInfo: { name: 'fixture-legacy', version: '1.0.0' } });
  assert.equal(init.status, 200);
  const wire = await init.text();
  assert.match(wire, /2025-11-25/);
  const { client: mcp, transport } = await client(undefined, true);
  const { client: legacy } = await client();
  try {
    assert.equal(transport.protocolVersion, '2026-07-28');
    const { tools } = await mcp.listTools();
    assert.equal(tools.length, 19);
    assert.equal(tools.find(tool => tool.name === 'preview_tag_merge').annotations.readOnlyHint, true);
    const readTool = tools.find(tool => tool.name === 'search_tales');
    assert.equal(readTool.annotations.readOnlyHint, true);
    assert.deepEqual(readTool._meta.securitySchemes, [{ type: 'oauth2', scopes: ['library:read'] }]);
    assert.deepEqual(tools.find(tool => tool.name === 'attach_originals')._meta['openai/fileParams'], ['files']);
    await assert.rejects(() => invoke(mcp, 'search_tales', {}));
    assert.equal((await invoke(legacy, 'search_tales', {})).code, 'UNAUTHENTICATED');
    const withoutToken = await rpc(origin, 'tools/call', { name: 'search_tales' }, null, { cookie });
    assert.equal(withoutToken.status, 200);
    assert.match(await withoutToken.text(), /UNAUTHENTICATED/);
    assert.equal((await rpc(origin, 'tools/list', {}, 'X'.repeat(43))).status, 401);
    assert.equal((await rpc(origin, 'tools/list', {}, null, { Origin: 'https://other.invalid' })).status, 403);
  } finally { await Promise.all([mcp.close(), legacy.close()]); }
});

test('Autorisierung, Scopes, Dateizugriff und Phase-4-Import über den offiziellen Client', async () => {
  const grant = await authorize(origin, cookie);
  const readGrant = await authorize(origin, cookie, ['library:read']);
  const otherGrant = await authorize(origin, otherCookie, ['inbox:read', 'attachments:read']);
  const foreignGrant = await authorize(origin, foreignCookie, ['library:read', 'attachments:read']);
  const { client: foreign } = await client(foreignGrant.access_token);
  const { client: mcp } = await client(grant.access_token);
  const { client: read } = await client(readGrant.access_token);
  const { client: other } = await client(otherGrant.access_token, true);
  try {
    const id = randomUUID();
    assert.equal((await invoke(read, 'create_inbox_entry', { id })).code, 'INSUFFICIENT_SCOPE');
    const created = await data(mcp, 'create_inbox_entry', { id });
    assert.deepEqual(created.transferredAttachments, []);
    assert.deepEqual(await data(mcp, 'create_inbox_entry', { id }), created);
    assert.equal((await invoke(mcp, 'create_inbox_entry', { id, draft: { title: 'Anderer Auftrag' } })).code, 'IMPORT_KEY_CONFLICT');
    const source = await data(mcp, 'create_catalog_record', { record: { type: 'source', fields: { type: 'book', title: 'Fiktiver Band' } } });
    const originTerm = await data(mcp, 'create_catalog_record', { record: { type: 'term', fields: { kind: 'origin', name: 'Fiktive Region', parentId: null } } });
    const subregion = await data(mcp, 'create_catalog_record', { record: { type: 'term', fields: { kind: 'origin', name: 'Fiktives Tal', parentId: originTerm.id } } });
    const draft = { title: 'Fiktiver Schneepfad', content: '## Fiktion\nEine **silberne** Wolke', originIds: [subregion.id],
      sources: [{ sourceId: source.id, pages: '4' }] };
    assert.equal((await data(mcp, 'list_inbox', {})).items[0].id, id);
    const updated = await data(mcp, 'update_inbox_entry', { inboxId: id, revision: 1, patch: draft });
    assert.equal((await invoke(mcp, 'update_inbox_entry', { inboxId: id, revision: 1, patch: { title: 'Veraltete Fassung' } })).code, 'REVISION_CONFLICT');
    const patch = await data(mcp, 'update_inbox_entry', { inboxId: id, revision: updated.revision, patch: { summary: 'Eigene Zusammenfassung' } });
    const readDraft = await data(mcp, 'get_inbox_entry', { inboxId: id });
    assert.equal(readDraft.draft.content, draft.content);
    assert.equal((await invoke(other, 'get_inbox_entry', { inboxId: id })).code, 'NOT_FOUND');
    const authorization = 'Bearer ' + grant.access_token;
    const upload = (bytes, revision, filename) => fetch(origin + '/mcp/inbox/' + id + '/attachments', {
      method: 'POST', headers: { authorization, 'Content-Type': 'application/octet-stream',
        'X-Inbox-Revision': String(revision), 'X-File-Name': filename }, body: bytes,
    });
    assert.equal((await upload('ungültig', patch.revision, 'fixture.txt')).status, 415);
    assert.equal((await upload(Buffer.alloc(8 * 1024 * 1024 + 1), patch.revision, 'fixture.png')).status, 413);
    assert.equal((await invoke(mcp, 'attach_originals', { inboxId: id, revision: patch.revision, files: [
      { download_url: 'https://127.0.0.1/fixture', file_id: 'fixture-file' },
    ] })).code, 'UNSUPPORTED_FILE_REFERENCE');
    const png = await (await upload(fixturePng, patch.revision, 'fixture.png')).json();
    assert.equal(png.revision, patch.revision + 1);
    assert.equal((await upload(fixturePng, patch.revision, 'fixture.png')).status, 200);
    const pdf = await (await upload(samplePdf(), png.revision, 'fixture.pdf')).json();
    const download = origin + '/mcp/attachments/' + pdf.attachment.id;
    assert.equal((await fetch(download, { headers: { cookie } })).status, 401);
    assert.equal((await fetch(download, { headers: { authorization: 'Bearer ' + readGrant.access_token } })).status, 403);
    assert.equal((await fetch(download, { headers: { authorization: 'Bearer ' + otherGrant.access_token } })).status, 404);
    assert.deepEqual(Buffer.from(await (await fetch(download, { headers: { authorization } })).arrayBuffer()), samplePdf());
    const promote = { inboxId: id, confirmed: true, target: { mode: 'story', revision: pdf.revision, status: 'planned' } };
    assert.equal((await invoke(mcp, 'promote_inbox_entry', { ...promote, confirmed: false })).code, 'INVALID_INPUT');
    const published = await data(mcp, 'promote_inbox_entry', promote);
    assert.deepEqual(await data(mcp, 'promote_inbox_entry', promote), published);
    const version = await data(mcp, 'get_version', { storyId: published.storyId, versionId: published.versionId });
    assert.match(version.text, /silberne Wolke/);
    assert.equal(version.content, draft.content);
    assert.deepEqual(version.attachments.map(item => item.id), [png.attachment.id, pdf.attachment.id]);
    assert.equal((await data(mcp, 'get_tale', { storyId: published.storyId })).preferredVersionId, published.versionId);
    assert.equal((await invoke(foreign, 'get_tale', { storyId: published.storyId })).code, 'NOT_FOUND');
    assert.equal((await data(foreign, 'search_tales', {})).total, 0);
    assert.equal((await fetch(download, { headers: { authorization: 'Bearer ' + foreignGrant.access_token } })).status, 404);
    const collection = await fetch(origin + '/api/v1/collections', {
      method: 'POST', headers: { cookie, origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fiktive Sammlung', filter: { version: 1, criteria: { favorite: true } } }),
    });
    assert.equal(collection.status, 201);
    assert.equal((await data(read, 'list_collections', {})).items[0].id, (await collection.json()).id);
    assert.equal((await data(read, 'search_tales', { filter: { titleQuery: 'Schneepfad', textQuery: 'silberne', statuses: ['planned'], origins: [originTerm.id] } })).total, 1);
    assert.equal((await data(read, 'search_tales', { filter: { textQuery: 'Schneepfad' } })).total, 0);
    assert.equal((await data(read, 'search_sources', { q: 'fiktiver', type: 'book' })).items[0].id, source.id);
    assert.equal((await data(read, 'get_source', { sourceId: source.id })).references.items[0].versionId, published.versionId);
    assert.equal((await data(read, 'list_taxonomy', { kind: 'origin', parentId: originTerm.id })).items[0].id, subregion.id);
    assert.equal((await data(read, 'check_duplicates', { draft })).matches[0].sameText, true);
    const second = randomUUID();
    await data(mcp, 'create_inbox_entry', { id: second, draft });
    const alternate = await data(mcp, 'promote_inbox_entry', { inboxId: second, confirmed: true, target: {
      mode: 'version', revision: 1, storyId: published.storyId,
    } });
    assert.notEqual(alternate.versionId, published.versionId);
    const changed = await data(mcp, 'update_version', { storyId: published.storyId, versionId: alternate.versionId,
      revision: 1, patch: { summary: 'Zusatz' } });
    assert.equal(changed.revision, 2);
    assert.equal((await data(mcp, 'get_version', { storyId: published.storyId, versionId: alternate.versionId })).content, draft.content);
    const tale = await data(mcp, 'get_tale', { storyId: published.storyId });
    await data(mcp, 'update_tale_metadata', { storyId: tale.id, revision: tale.revision, patch: { favorite: true } });
    assert.equal((await data(mcp, 'get_tale', { storyId: tale.id })).title, draft.title);

    const list = async cookie => (await (await fetch(origin + '/api/v1/integrations', { headers: { cookie } })).json()).connections;
    const [connection] = (await list(cookie)).filter(item => item.scopes.includes('inbox:promote'));
    assert.ok(connection.lastUsedAt);
    const revoke = cookie => fetch(origin + '/api/v1/integrations/' + connection.id, { method: 'DELETE', headers: { origin, cookie } });
    assert.equal((await revoke(otherCookie)).status, 204);
    assert.equal((await rpc(origin, 'tools/list', {}, grant.access_token)).status, 200);
    const refreshRequest = { client_id: grant.client.client_id, grant_type: 'refresh_token', resource: origin + '/mcp',
      refresh_token: grant.refresh_token };
    assert.equal((await exchange(origin, { ...refreshRequest, resource: origin + '/other' })).status, 400);
    await pool.query("UPDATE mcp_grants SET access_expires_at=now()-interval '1 second' WHERE id=$1", [connection.id]);
    assert.equal((await rpc(origin, 'tools/list', {}, grant.access_token)).status, 401);
    const fresh = await (await exchange(origin, refreshRequest)).json();
    assert.ok(fresh.access_token);
    assert.equal((await exchange(origin, refreshRequest)).status, 400);
    assert.equal((await rpc(origin, 'tools/list', {}, fresh.access_token)).status, 401);
    const revocable = await authorize(origin, cookie, ['inbox:read']);
    const [active] = (await list(cookie)).filter(item => item.scopes.length === 1 && item.scopes[0] === 'inbox:read');
    assert.equal((await fetch(origin + '/api/v1/integrations/' + active.id, {
      method: 'DELETE', headers: { origin, cookie },
    })).status, 204);
    assert.equal((await rpc(origin, 'tools/list', {}, revocable.access_token)).status, 401);
    assert.equal((await exchange(origin, { ...refreshRequest, refresh_token: fresh.refresh_token })).status, 400);
    await pool.query("UPDATE mcp_grants SET resource=$1 WHERE client_id=$2", [origin + '/other', readGrant.client.client_id]);
    assert.equal((await rpc(origin, 'tools/list', {}, readGrant.access_token)).status, 401);
  } finally { await Promise.all([mcp.close(), read.close(), other.close(), foreign.close()]); }
});

test('Host-Dateireferenzen speichern synthetische Originale atomar und in Reihenfolge', async t => {
  const grant = await authorize(origin, cookie, ['inbox:write', 'inbox:read', 'attachments:write', 'attachments:read']);
  const { client: mcp } = await client(grant.access_token);
  const bytes = new Map([['/fixture.png', fixturePng], ['/fixture.pdf', samplePdf()], ['/invalid.pdf', Buffer.from('ungültig')]]);
  t.mock.method(https, 'get', (url, options, onResponse) => {
    assert.equal(url.origin, 'https://files.fixture.example');
    assert.equal(options.headers.Authorization, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    const file = bytes.get(url.pathname);
    const response = Readable.from(file ? [file] : []);
    response.statusCode = file ? 200 : 302;
    response.headers = file ? { 'content-length': file.length } : { location: 'https://different.fixture.example/' };
    const request = new EventEmitter();
    request.destroy = () => response.destroy();
    queueMicrotask(() => onResponse(response));
    return request;
  });
  const inboxId = randomUUID();
  const file = (name, mime_type) => ({ download_url: 'https://files.fixture.example/' + name,
    file_id: name, file_name: name, mime_type });
  const png = file('fixture.png', 'image/png');
  const pdf = file('fixture.pdf', 'application/pdf');
  try {
    await data(mcp, 'create_inbox_entry', { id: inboxId });
    const args = { inboxId, revision: 1 };
    const failure = await invoke(mcp, 'attach_originals', { ...args, files: [png, file('invalid.pdf', 'application/pdf')] });
    assert.equal(failure.code, 'INVALID_INBOX_FILE');
    const redirected = await invoke(mcp, 'attach_originals', { ...args, files: [file('redirect', 'image/png')] });
    assert.equal(redirected.code, 'FILE_DOWNLOAD_FAILED');
    assert.equal((await data(mcp, 'get_inbox_entry', { inboxId })).attachmentCount, 0);
    const uploaded = await data(mcp, 'attach_originals', { ...args, files: [pdf, png, pdf] });
    const [first, second, reused] = uploaded.transferredAttachments;
    assert.equal(uploaded.revision, 3);
    assert.equal(reused.id, first.id);
    assert.equal(reused.reused, true);
    assert.match(first.sha256, /^[a-f0-9]{64}$/);
    const entry = await data(mcp, 'get_inbox_entry', { inboxId });
    assert.deepEqual(entry.attachments.map(item => item.id), [first.id, second.id]);
    const authorization = 'Bearer ' + grant.access_token;
    assert.deepEqual(Buffer.from(await (await fetch(entry.attachments[0].url, { headers: { authorization } })).arrayBuffer()), samplePdf());
    assert.deepEqual(Buffer.from(await (await fetch(entry.attachments[1].url, { headers: { authorization } })).arrayBuffer()), fixturePng);
  } finally { await mcp.close(); }
});

test('MCP rate-limitiert wiederholte Requests', async () => {
  const headers = { host: new URL(origin).host, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  const payload = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  let status;
  for (let attempt = 0; attempt < 91 && status !== 429; attempt++) {
    status = (await app.inject({ method: 'POST', url: '/mcp', remoteAddress: '192.0.2.90', headers, payload })).statusCode;
    if (attempt === 0) assert.equal(status, 200);
  }
  assert.equal(status, 429);
});

test('MCP katalogisiert fiktive Märchen mit wiederverwendeten Themen und Motiven', async context => {
  const { app: isolated, origin } = await startMcpFixture();
  context.after(() => isolated.close());
  const grant = await authorize(origin, cookie, ['library:read', 'library:write', 'inbox:write', 'inbox:promote']);
  const readonly = await authorize(origin, cookie, ['library:read']);
  const foreignGrant = await authorize(origin, foreignCookie, ['library:read']);
  const { client: mcp } = await client(grant.access_token, false, origin);
  const { client: read } = await client(readonly.access_token, false, origin);
  const { client: foreign } = await client(foreignGrant.access_token, false, origin);
  const rest = async (method, path, body) => {
    const response = await fetch(origin + '/api/v1' + path, { method,
      headers: { cookie, origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.ok(response.ok, await response.clone().text());
    return response.json();
  };
  try {
    const groups = (await data(read, 'list_taxonomy', { kind: 'group' })).items;
    const theme = groups.find(group => group.standardKey === 'theme');
    const motif = groups.find(group => group.standardKey === 'motif');
    const create = (name, parentId, allowSimilar = false) => ({ record: { type: 'term', allowSimilar,
      fields: { kind: 'tag', name, parentId } } });
    assert.equal((await invoke(read, 'create_catalog_record', create('Lichthilfe', theme.id))).code, 'INSUFFICIENT_SCOPE');
    const concurrent = await Promise.all(['Lichthilfe', 'LICHTHILFE'].map(name =>
      data(mcp, 'create_catalog_record', create(name, theme.id))));
    assert.deepEqual(concurrent.map(item => item.status).sort(), ['created', 'reused']);
    const topic = concurrent.find(item => item.status === 'created');
    assert.equal(concurrent.find(item => item.status === 'reused').id, topic.id);
    await rest('PUT', '/taxonomy/' + topic.id, { kind: 'tag', name: topic.name, parentId: theme.id, revision: topic.revision,
      synonyms: ['Hilfe am Licht'] });
    const synonym = await data(mcp, 'create_catalog_record', create('Hilfe am Licht', theme.id));
    assert.equal(synonym.existing.match, 'synonym');
    assert.equal(synonym.id, topic.id);
    const variation = await data(mcp, 'create_catalog_record', create('Lichthilfen', theme.id));
    assert.equal(variation.status, 'review');
    assert.ok(variation.alternatives.some(item => item.id === topic.id && item.match === 'variant'));
    const related = await data(mcp, 'create_catalog_record', create('Lichthilfen', theme.id, true));
    assert.equal(related.status, 'created');
    const recurring = await data(mcp, 'create_catalog_record', create('Funkelnder Wegweiser', motif.id));
    const inventory = (await data(read, 'list_taxonomy', { kind: 'tag', groupIds: [theme.id, motif.id] })).items;
    for (const id of [topic.id, related.id, recurring.id]) assert.ok(inventory.some(tag => tag.id === id));
    for (const [title, content, topicQuery] of [
      ['Das Fadenlicht', 'Ein fiktiver Funke zeigt einer Wanderin den Heimweg. Sie teilt das Licht.', 'Hilfe am Licht'],
      ['Die Wolkenlaterne', 'Ein leuchtender Stein weist einem erfundenen Fuchs den Pfad. Er hilft einer Reisenden.', topic.name],
      ['Der silberne Kiesel', 'Eine Lampe aus Kieseln führt zwei erfundene Wanderer über den Steg.', 'HILFE AM LICHT'],
    ]) {
      const topics = await data(read, 'list_taxonomy', { kind: 'tag', parentId: theme.id, q: topicQuery });
      const motifs = await data(read, 'list_taxonomy', { kind: 'tag', parentId: motif.id, q: 'Funkelnder Wegweiser' });
      assert.equal(topics.items[0].id, topic.id);
      assert.equal(motifs.items[0].id, recurring.id);
      const id = randomUUID();
      const entry = await data(mcp, 'create_inbox_entry', { id, draft: { title, content,
        tagIds: [topics.items[0].id, motifs.items[0].id] } });
      await data(mcp, 'promote_inbox_entry', { inboxId: id, confirmed: true, target: { mode: 'story', revision: entry.revision } });
    }
    const statistics = await data(read, 'analyze_tags', { groupIds: [theme.id, motif.id] });
    assert.equal(statistics.items.find(tag => tag.id === topic.id).usageCount, 3);
    assert.equal(statistics.items.find(tag => tag.id === related.id).usageCount, 0);
    assert.equal((await data(read, 'search_tales', { filter: { q: 'Hilfe am Licht' } })).total, 3);
    const selection = { sources: [related.id], into: topic.id, keepNames: true };
    const preview = await data(read, 'preview_tag_merge', selection);
    assert.ok(preview.synonyms.includes('Lichthilfen'));
    assert.equal((await invoke(foreign, 'preview_tag_merge', selection)).code, 'NOT_FOUND');
    assert.ok(!(await mcp.listTools()).tools.some(tool => tool.name === 'merge_tags'));
    assert.equal((await data(read, 'list_taxonomy', { kind: 'tag', q: 'Lichthilfen' })).items[0].id, related.id);
  } finally {
    await Promise.all([mcp.close(), read.close(), foreign.close()]);
  }
});
