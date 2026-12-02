import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { authorize, fixtureRedirect, rpc } from './mcp-fixtures.mjs';
import { fixturePng, owner, samplePdf } from './fixtures.mjs';

const project = 'talera-persistence-' + randomBytes(5).toString('hex');
const engine = process.env.TALERA_CONTAINER_ENGINE ?? 'docker';
const server = createServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
const origin = 'http://127.0.0.1:' + port;
const env = {
  ...process.env,
  POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
  TALERA_DB_PASSWORD: randomBytes(24).toString('hex'),
  TALERA_BIND: '127.0.0.1',
  TALERA_PORT: String(port),
  APP_ORIGIN: origin,
  MCP_ENABLED: 'true',
  MCP_REDIRECT_URIS: fixtureRedirect,
  MCP_FILE_ORIGINS: '',
};
let cookie;
const composeArgs = ['compose', '-p', project, '-f', 'compose.yaml'];

function compose(args, input, silent = false) {
  return execFileSync(engine, [...composeArgs, ...args], {
    env, input, stdio: [input === undefined ? 'ignore' : 'pipe', silent ? 'pipe' : 'inherit', 'inherit'],
  });
}

async function ready() {
  for (let attempt = 0; attempt < 80; attempt++) {
    const result = await fetch(origin + '/api/v1/health', { signal: AbortSignal.timeout(1000) }).catch(() => null);
    if (result?.ok) return;
    await delay(500);
  }
  throw new Error('Testanwendung wurde nicht erreichbar');
}

async function api(method, path, status, data, extraHeaders = {}) {
  const headers = { origin, ...(cookie ? { cookie } : {}), ...extraHeaders };
  let body;
  if (Buffer.isBuffer(data)) {
    headers['Content-Type'] = 'application/octet-stream';
    headers['X-File-Name'] ??= 'fixture.png';
    body = data;
  } else if (data) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(data);
  }
  const response = await fetch(origin + '/api/v1' + path, { method, headers, body });
  assert.equal(response.status, status, method + ' ' + path);
  return response;
}

async function tool(name, args, token) {
  const response = await rpc(origin, 'tools/call', { name, arguments: args }, token);
  assert.equal(response.status, 200);
  const body = await response.text();
  const result = JSON.parse(response.headers.get('content-type').includes('text/event-stream')
    ? body.split('\n').find(line => line.startsWith('data: ')).slice(6) : body).result.structuredContent;
  assert.equal(result.ok, true, result.code);
  return result.data;
}

try {
  compose(['up', '-d', '--build']);
  await ready();
  compose(['exec', '-T', 'app', 'node', 'apps/api/dist/owner.js', owner.login], owner.password + '\n');
  const session = await api('POST', '/session', 204, owner);
  cookie = session.headers.get('set-cookie').split(';')[0];
  const book = await (await api('POST', '/sources', 201, { type: 'book', title: 'Fixture Buch' })).json();
  const content = '# Fixture\n**Testtext**';
  const term = await (await api('POST', '/taxonomy', 201, { kind: 'origin', name: 'Fixture Herkunft', parentId: null })).json();
  const tag = await (await api('POST', '/taxonomy', 201, {
    kind: 'tag', name: 'Fiktives Weglicht', parentId: null, synonyms: ['Fiktiver Lichtpfad'],
  })).json();
  const collection = await (await api('POST', '/collections', 201, {
    name: 'Fixture Sammlung', filter: { version: 1, criteria: { origins: [term.id] } },
  })).json();
  const story = await (await api('POST', '/stories', 201, {
    story: { title: 'Fixture Persistenz', originIds: [term.id], tagIds: [tag.id] }, version: { content, sources: [{ sourceId: book.id, pages: '23' }] },
  })).json();
  const versionPath = '/stories/' + story.id + '/versions/' + story.preferredVersionId;
  const image = await (await api('POST', versionPath + '/attachments', 201, fixturePng)).json();
  const path = '/attachments/' + image.id + '?download=1';

  const activeInbox = randomUUID();
  const publishedInbox = randomUUID();
  await api('POST', '/inbox', 201, { id: activeInbox, draft: { content: 'Fixture Entwurf' } });
  await api('POST', '/inbox', 201, { id: publishedInbox, draft: { title: 'Fixture Import' } });
  const importedPath = '/inbox/' + publishedInbox;
  const activeFile = await (await api('POST', '/inbox/' + activeInbox + '/attachments', 201, fixturePng,
    { 'X-Inbox-Revision': '1' })).json();
  const importedImage = await (await api('POST', importedPath + '/attachments', 201, fixturePng,
    { 'X-Inbox-Revision': '1' })).json();
  const importedPdf = await (await api('POST', importedPath + '/attachments', 201, samplePdf(),
    { 'X-Inbox-Revision': '2', 'X-File-Name': 'fixture.pdf' })).json();
  const ordered = await (await api('PUT', importedPath + '/attachments/order', 200,
    { revision: 3, ids: [importedPdf.id, importedImage.id] })).json();
  const publishRequest = { mode: 'story', revision: ordered.revision };
  const receipt = await (await api('POST', importedPath + '/publish', 200, publishRequest)).json();

  const grant = await authorize(origin, cookie);
  const mcpId = randomUUID();
  await tool('create_inbox_entry', { id: mcpId, draft: { title: 'Fixture MCP Persistenz', content: 'Ein fiktiver Text.' } }, grant.access_token);
  const authorization = 'Bearer ' + grant.access_token;
  const mcpUpload = await fetch(origin + '/mcp/inbox/' + mcpId + '/attachments', {
    method: 'POST', headers: { authorization, 'Content-Type': 'application/octet-stream',
      'X-Inbox-Revision': '1', 'X-File-Name': 'fixture-mcp.pdf' }, body: samplePdf(),
  });
  assert.equal(mcpUpload.status, 201);
  const { attachment: mcpFile, revision: mcpRevision } = await mcpUpload.json();
  const target = { inboxId: mcpId, confirmed: true, target: { mode: 'story', revision: mcpRevision } };
  const mcpReceipt = await tool('promote_inbox_entry', target, grant.access_token);

  compose(['down']);
  compose(['up', '-d']);
  await ready();
  const version = await (await api('GET', versionPath, 200)).json();
  assert.equal(version.content, content);
  assert.deepEqual(version.attachments, [image]);
  assert.equal(version.sources[0].pages, '23');
  assert.equal((await (await api('GET', '/sources/' + book.id, 200)).json()).stories[0].id, story.id);
  assert.deepEqual(Buffer.from(await (await api('GET', path, 200)).arrayBuffer()), fixturePng);
  const catalog = await (await api('POST', '/catalog/search', 200, { collectionId: collection.id, filter: { q: 'testtext' } })).json();
  assert.deepEqual(catalog.items.map(item => item.id), [story.id]);
  console.log('Container-Neuerstellung: Sitzung, Märchentext, Quellenzuordnung, Originalbild und dynamische Sammlung erhalten.');

  const imported = await (await api('GET', '/stories/' + receipt.storyId + '/versions/' + receipt.versionId, 200)).json();
  assert.deepEqual(imported.attachments, [importedPdf, importedImage]);
  assert.deepEqual(await (await api('POST', importedPath + '/publish', 200, publishRequest)).json(), receipt);
  assert.deepEqual((await (await api('GET', '/inbox/' + activeInbox, 200)).json()).attachments, [activeFile]);
  assert.deepEqual(Buffer.from(await (await api('GET', '/attachments/' + importedPdf.id + '?download=1', 200)).arrayBuffer()), samplePdf());
  assert.deepEqual(Buffer.from(await (await api('GET', '/attachments/' + importedImage.id + '?download=1', 200)).arrayBuffer()), fixturePng);
  console.log('Container-Neuerstellung: aktiver Entwurf, Übernahmebeleg, PDF und Seitenreihenfolge erhalten.');

  assert.deepEqual(await tool('promote_inbox_entry', target, grant.access_token), mcpReceipt);
  const remoteOriginal = await fetch(origin + '/mcp/attachments/' + mcpFile.id, { headers: { authorization } });
  assert.equal(remoteOriginal.status, 200);
  assert.deepEqual(Buffer.from(await remoteOriginal.arrayBuffer()), samplePdf());
  const integrations = await (await api('GET', '/integrations', 200)).json();
  assert.equal(integrations.connections[0].name, 'Fiktiver MCP-Client');
  console.log('Container-Neuerstellung: OAuth-Verbindung, MCP-Übernahmebeleg und Original erhalten.');

  const vocabulary = await (await api('GET', '/taxonomy', 200)).json();
  assert.deepEqual(vocabulary.find(term => term.id === tag.id).synonyms, ['Fiktiver Lichtpfad']);
  assert.ok(vocabulary.some(term => term.standardKey === 'fairy-tale-type'));
  const db = ['exec', '-T', 'db'];
  const dump = compose([...db, 'pg_dump', '-U', 'postgres', '-Fc', 'talera'], undefined, true);
  compose([...db, 'createdb', '-U', 'postgres', 'talera_restore_test']);
  compose([...db, 'pg_restore', '-U', 'postgres', '--exit-on-error', '-d', 'talera_restore_test'], dump);
  const restored = compose([...db, 'psql', '-U', 'postgres', '-d', 'talera_restore_test', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `SELECT encode(a.original, 'hex'), encode(sha256(a.original), 'hex') = a.sha256,
       v.content, r.pages FROM attachments a
       JOIN versions v ON v.library_id = a.library_id AND v.id = a.version_id
       JOIN version_sources r ON r.library_id = v.library_id AND r.version_id = v.id`], undefined, true);
  assert.equal(restored.toString().trim(), fixturePng.toString('hex') + '|t|' + content + '|23');
  const restoredCollection = compose([...db, 'psql', '-U', 'postgres', '-d', 'talera_restore_test', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `SELECT t.name,c.name FROM collections c JOIN story_terms l ON l.library_id=c.library_id
       AND c.filter->'criteria'->'origins' ? l.term_id::text
       JOIN taxonomy t ON t.library_id=l.library_id AND t.id=l.term_id
       JOIN stories s ON s.library_id=l.library_id AND s.id=l.story_id
       WHERE s.search_text LIKE '%persistenz%'`], undefined, true);
  assert.equal(restoredCollection.toString().trim(), 'Fixture Herkunft|Fixture Sammlung');
  console.log('Wiederherstellung: Originaldaten, Suchspalten, Herkunft und Sammlung stimmen überein.');
  const restoredTag = compose([...db, 'psql', '-U', 'postgres', '-d', 'talera_restore_test', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `SELECT t.name,a.name FROM story_terms l JOIN taxonomy t ON (t.library_id,t.id)=(l.library_id,l.term_id)
      JOIN tag_synonyms a ON (a.library_id,a.term_id)=(t.library_id,t.id) WHERE l.kind='tag'`], undefined, true);
  assert.equal(restoredTag.toString().trim(), 'Fiktives Weglicht|Fiktiver Lichtpfad');
  console.log('Wiederherstellung: bevorzugtes Schlagwort, Synonym und Märchenzuordnung erhalten.');

  const restoredInbox = compose([...db, 'psql', '-U', 'postgres', '-d', 'talera_restore_test', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `SELECT i.id,a.id,a.page_position,encode(a.original,'hex'),encode(sha256(a.original),'hex')=a.sha256
      FROM inbox_items i JOIN attachments a ON a.library_id=i.library_id AND
        (a.inbox_id=i.id OR a.version_id=(i.receipt->>'versionId')::uuid)
      ORDER BY i.origin, i.draft IS NULL, a.page_position`], undefined, true).toString().trim();
  assert.deepEqual(restoredInbox.split('\n'), [
    [activeInbox, activeFile.id, 0, fixturePng.toString('hex'), 't'].join('|'),
    [publishedInbox, importedPdf.id, 0, samplePdf().toString('hex'), 't'].join('|'),
    [publishedInbox, importedImage.id, 1, fixturePng.toString('hex'), 't'].join('|'),
    [mcpId, mcpFile.id, 0, samplePdf().toString('hex'), 't'].join('|'),
  ]);
  console.log('Wiederherstellung: aktive und übernommene Anhänge, Prüfsummen und Seitenpositionen stimmen überein.');

  const restoredGrant = compose([...db, 'psql', '-U', 'postgres', '-d', 'talera_restore_test', '-At', '-v', 'ON_ERROR_STOP=1',
    '-c', `SELECT name,has_scope,has_activity,is_hashed FROM (
      SELECT c.name, 'inbox:promote'=ANY(g.scopes) AS has_scope, g.last_used_at IS NOT NULL AS has_activity,
        octet_length(g.access_hash)=32 AND octet_length(g.refresh_hash)=32 AS is_hashed
      FROM mcp_grants g JOIN mcp_clients c ON c.id=g.client_id
    ) restored`], undefined, true);
  assert.equal(restoredGrant.toString().trim(), 'Fiktiver MCP-Client|t|t|t');
  console.log('Wiederherstellung: OAuth-Metadaten und Token-Hashes erhalten.');

} finally {
  // This project and its volume were generated exclusively for this test.
  const cleanup = spawnSync(engine, [...composeArgs, 'down', '--volumes'], { env, stdio: 'inherit' });
  if (cleanup.status !== 0) process.exitCode = 1;
}
