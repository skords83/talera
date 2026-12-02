import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { createApp } from '../apps/api/dist/app.js';
import { createOwner } from '../apps/api/dist/auth.js';
import { withLibrary } from '../apps/api/dist/library.js';
import { lockMigrations, migrate, transaction } from '../apps/api/dist/database.js';
import { inboxCreate, plainText, sourceFields, storyFields, versionFields } from '../packages/domain/dist/index.js';
import { fixturePng, owner, samplePdf, testDatabaseUrl } from './fixtures.mjs';

const connectionString = testDatabaseUrl();
const schema = 'library_' + randomBytes(8).toString('hex');
const admin = new pg.Pool({ connectionString });
const pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
const origin = 'https://fixture.example.test';
let app, own, other;

async function call(method, path, payload, options = {}) {
  const { cookie = own, headers, status = 200 } = options;
  const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { cookie, origin, ...headers } });
  assert.equal(response.statusCode, status, response.headers['content-type']?.includes('json') ? response.body : undefined);
  return response;
}

async function signIn(login) {
  const response = await call('POST', '/session', { ...owner, login }, { status: 204, cookie: '' });
  return response.headers['set-cookie'].split(';')[0];
}

const insertStory = (title, version) => call('POST', '/stories', { story: { title }, version }, { status: 201 }).then(r => r.json());
const insertBook = title => call('POST', '/sources', { type: 'book', title }, { status: 201 }).then(r => r.json());
const storyPath = story => '/stories/' + story.id;
const versionPath = (story, id = story.preferredVersionId) => storyPath(story) + '/versions/' + id;
const sourcePath = source => '/sources/' + source.id;
const uploadHeaders = { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent('Seite Ä.png') };
const putVersion = (story, previous, fields, status = 200) => call('PUT', versionPath(story, previous.id), {
  version: { ...versionFields.strip().parse(previous), ...fields }, revision: previous.revision,
}, { status });

const legacyStory = { id: randomUUID(), preferredVersionId: randomUUID() };
const legacyContent = '## Fixture\r\n\r\n**Alttext** *kursiv*  ';
const legacyPages = [randomUUID(), randomUUID()];
const legacyTagId = randomUUID();

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  const oldMigration = await readFile(new URL('../apps/api/migrations/001-foundation.sql', import.meta.url), 'utf8');
  await pool.query(oldMigration);
  await pool.query(`CREATE TABLE schema_migrations (name text PRIMARY KEY, checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query('INSERT INTO schema_migrations (name,checksum) VALUES ($1,$2)',
    ['001-foundation.sql', createHash('sha256').update(oldMigration).digest('hex')]);
  assert.equal(await createOwner(pool, owner.login, owner.password), true);
  const phase2 = await readFile(new URL('../apps/api/migrations/002-library.sql', import.meta.url), 'utf8');
  await pool.query(phase2);
  await pool.query('INSERT INTO schema_migrations (name,checksum) VALUES ($1,$2)',
    ['002-library.sql', createHash('sha256').update(phase2).digest('hex')]);
  const { rows: [{ library_id: libraryId }] } = await pool.query('SELECT library_id FROM memberships');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(`INSERT INTO stories
      (library_id,id,title,aliases,summary,origin,cultures,status,favorite,preferred_version_id)
      VALUES ($1,$2,'Fixture Bestandsmärchen','{}','','Kongo?','{"Fixture Kultur A","Fixture Kultur B"}','collected',false,$3)`,
    [libraryId, legacyStory.id, legacyStory.preferredVersionId]);
    await db.query(`INSERT INTO versions
      (library_id,id,story_id,title,content,plain_text,language,translator,adapter,origin,written_template,word_count)
      VALUES ($1,$2,$3,'',$4,$5,'','','','Unklare Region / Variante',false,3)`,
    [libraryId, legacyStory.preferredVersionId, legacyStory.id, legacyContent, plainText(legacyContent)]);
    for (const [index, attachment] of legacyPages.entries()) {
      await db.query(`INSERT INTO attachments (library_id,id,version_id,original_name,mime,size,sha256,original,preview,created_at)
        VALUES ($1,$2,$3,$4,'image/png',$5,$6,$7,$7,now() + $8::int * interval '1 second')`,
      [libraryId, attachment, legacyStory.preferredVersionId, `fixture-${index}.png`, fixturePng.length,
        createHash('sha256').update(fixturePng).digest('hex'), fixturePng, index]);
    }
    await db.query('COMMIT');
  } finally { db.release(); }
  const phase21 = await readFile(new URL('../apps/api/migrations/003-editor-and-page-order.sql', import.meta.url), 'utf8');
  await pool.query(phase21);
  await pool.query('INSERT INTO schema_migrations (name,checksum) VALUES ($1,$2)',
    ['003-editor-and-page-order.sql', createHash('sha256').update(phase21).digest('hex')]);
  await transaction(pool, async client => {
    // The test schemas share the database-wide PostgreSQL extension catalog.
    await lockMigrations(client);
    for (const migrationName of ['004-organization.sql', '005-inbox.sql', '006-mcp.sql']) {
      const sql = await readFile(new URL('../apps/api/migrations/' + migrationName, import.meta.url), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name,checksum) VALUES ($1,$2)',
        [migrationName, createHash('sha256').update(sql).digest('hex')]);
    }
    await client.query(`INSERT INTO taxonomy (library_id,id,kind,name)
      VALUES ($1,$2,'tag','Fiktives Bestandsschlagwort')`, [libraryId, legacyTagId]);
    await client.query(`INSERT INTO story_terms (library_id,story_id,term_id,kind) VALUES ($1,$2,$3,'tag')`,
      [libraryId, legacyStory.id, legacyTagId]);
    await client.query(`INSERT INTO version_terms (library_id,version_id,term_id,kind) VALUES ($1,$2,$3,'tag')`,
      [libraryId, legacyStory.preferredVersionId, legacyTagId]);
  });
  await migrate(pool);
  const { rows: [second] } = await pool.query(`INSERT INTO users (login, password_hash)
    SELECT $1, password_hash FROM users WHERE login=$2 RETURNING id`, ['fixture-other', owner.login]);
  const { rows: [library] } = await pool.query('INSERT INTO libraries (name) VALUES ($1) RETURNING id', ['Fixture B']);
  await pool.query("INSERT INTO memberships VALUES ($1,$2,'owner')", [second.id, library.id]);
  app = await createApp(pool, origin);
  own = await signIn(owner.login);
  other = await signIn('fixture-other');
});

after(async () => {
  await app?.close();
  await pool.end();
  try { await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE'); }
  finally { await admin.end(); }
});

test('Phase-2.1-Bestand erhält Herkunft, Kultur, Text und Seitenreihenfolge bei der additiven Migration', async () => {
  const path = versionPath(legacyStory);
  const initial = (await call('GET', path)).json();
  assert.equal(initial.content, legacyContent);
  assert.equal(initial.origin, 'Unklare Region / Variante');
  const migrated = (await call('GET', storyPath(legacyStory))).json();
  assert.equal(migrated.origin, 'Kongo?');
  assert.deepEqual(migrated.cultures, ['Fixture Kultur A', 'Fixture Kultur B']);
  const vocabulary = (await call('GET', '/taxonomy')).json();
  for (const value of [migrated, initial]) {
    assert.equal(value.originIds.length, 1);
    const term = vocabulary.find(term => term.id === value.originIds[0]);
    assert.equal(term.name, value.origin);
    assert.equal(term.parentId, null);
    assert.equal(term.unclassified, true);
    assert.equal((await call('POST', '/catalog/search', { filter: { origins: [term.id] } })).json().items[0].id, migrated.id);
  }
  assert.equal(migrated.cultureIds.length, 2);
  assert.equal(vocabulary.filter(term => term.standardKey).length, 8);
  assert.equal(vocabulary.find(term => term.standardKey === 'fairy-tale-type').name, 'Märchenart');
  assert.deepEqual(migrated.tagIds, [legacyTagId]);
  assert.deepEqual(initial.tagIds, [legacyTagId]);
  const oldTag = (await call('GET', '/taxonomy/tags')).json().find(tag => tag.id === legacyTagId);
  assert.deepEqual(oldTag.synonyms, []);
  assert.equal(oldTag.usageCount, 1);
  assert.equal(oldTag.createdAt, null);
  assert.equal(oldTag.updatedAt, null);
  assert.deepEqual(initial.attachments.map(item => item.id), legacyPages);
  const order = { ids: [...legacyPages].reverse(), revision: initial.revision };
  await call('PUT', path + '/attachments/order', order, { cookie: other, status: 404 });
  await call('PUT', path + '/attachments/order', order, { status: 403, headers: { origin: 'https://other.example.test' } });
  await call('PUT', path + '/attachments/order', { ...order, ids: [legacyPages[0], legacyPages[0]] }, { status: 400 });
  await call('PUT', path + '/attachments/order', { ...order, ids: [legacyPages[0], randomUUID()] }, { status: 400 });
  const ordered = (await call('PUT', path + '/attachments/order', order)).json();
  assert.deepEqual(ordered.attachments.map(item => item.id), order.ids);
  await call('PUT', path + '/attachments/order', order, { status: 409 });
  const newPage = (await call('POST', path + '/attachments', fixturePng, { status: 201, headers: uploadHeaders })).json();
  const latest = (await call('GET', path)).json();
  assert.deepEqual(latest.attachments.map(item => item.id), [...order.ids, newPage.id]);
  assert.equal(latest.content, legacyContent);
  assert.deepEqual((await call('GET', '/attachments/' + legacyPages[0] + '?download=1')).rawPayload, fixturePng);
  const story = (await call('GET', storyPath(legacyStory))).json();
  await call('DELETE', storyPath(legacyStory), { revision: story.revision }, { status: 204 });
});

test('Strukturierter Text behält Markierungen und liefert Wortzahl aus Klartext', async () => {
  const content = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Fixture' }] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'Äußerst gut', marks: [{ type: 'underline' }, { type: 'bold' }] },
      { type: 'hardBreak' }, { type: 'text', text: '<img>' },
    ] }] },
  ] };
  const story = await insertStory('Fixture Rich Text', { content });
  const version = (await call('GET', versionPath(story))).json();
  assert.deepEqual(version.content, content);
  assert.equal(version.wordCount, 4);
  assert.equal(plainText(version.content), 'Fixture\nÄußerst gut\n<img>');
  await putVersion(story, version, { content: { type: 'doc', content: [{ type: 'image' }] } }, 400);
  assert.deepEqual((await call('GET', versionPath(story))).json(), version);
  await call('DELETE', storyPath(story), { revision: story.revision }, { status: 204 });
});

test('Additive Migration erhält Konto und integriert Märchen, Fassungen, Archiv und Revisionen', async () => {
  const library = (await call('GET', '/library')).json();
  assert.equal(library.name, 'Meine Bibliothek');
  await call('POST', '/stories', { story: { title: 'Fixture ohne Vorlage' }, version: {} }, { status: 400 });
  assert.equal((await call('GET', '/stories')).json().items.length, 0);
  const story = await insertStory('Fixture Märchen A', { title: 'Text A', content: '# Fixture\n**Eins** *zwei*' });
  assert.equal(story.revision, 1);
  const version = (await call('GET', versionPath(story))).json();
  assert.equal(version.wordCount, 3);
  assert.equal(plainText(version.content), 'Fixture\nEins zwei');
  const conflicting = await Promise.all(['Text B', 'Text C'].map(content => app.inject({
    method: 'PUT', url: '/api/v1' + versionPath(story), headers: { origin, cookie: own },
    payload: { revision: version.revision, version: { content } },
  })));
  assert.deepEqual(conflicting.map(result => result.statusCode).sort(), [200, 409]);
  const second = (await call('POST', storyPath(story) + '/versions', {
    writtenTemplate: true, personalDurationSeconds: 80, title: 'Leere Fixture',
  }, { status: 201 })).json();
  assert.equal(second.durationSeconds, 80);
  const latest = (await call('GET', storyPath(story))).json();
  const update = { story: { ...storyFields.strip().parse(latest), favorite: true }, revision: latest.revision,
    archived: true, preferredVersionId: second.id };
  await call('PUT', storyPath(story), { ...update, preferredVersionId: randomUUID() }, { status: 400 });
  const archived = (await call('PUT', storyPath(story), update)).json();
  assert.equal(archived.preferredVersionId, second.id);
  assert.ok(archived.archivedAt);
  assert.equal((await call('GET', '/stories')).json().items.length, 0);
  assert.equal((await call('GET', '/stories?archived=true')).json().items[0].id, story.id);
  await call('PUT', storyPath(story), { ...update, archived: false, revision: archived.revision });
  await call('DELETE', versionPath(story, second.id), { revision: second.revision }, { status: 204 });
  const remaining = (await call('GET', storyPath(story))).json();
  assert.equal(remaining.preferredVersionId, version.id);
  await call('DELETE', versionPath(story), { revision: remaining.versions[0].revision }, { status: 409 });
  await call('DELETE', storyPath(story), { revision: remaining.revision }, { status: 204 });
  await call('GET', storyPath(story), undefined, { status: 404 });
});

test('Bücher ohne Märchen und nachträgliche Quellenzuordnung erhalten Text und Original', async () => {
  const book = await insertBook('Fixture Buch');
  assert.deepEqual(book.stories, []);
  assert.equal(book.storyCount, 0);
  const bookFields = sourceFields.strip().parse(book);
  const editedBook = (await call('PUT', sourcePath(book), {
    source: { ...bookFields, author: 'Fixture Autor', year: '1900' }, revision: book.revision,
  })).json();
  assert.equal(editedBook.author, 'Fixture Autor');
  const unknown = (await call('POST', '/sources', { type: 'unknown' }, { status: 201 })).json();
  const first = await insertStory('Fixture Zuordnung A', { content: '# **Fixture**\n*Probe*', sources: [{ sourceId: unknown.id }] });
  const uploaded = (await call('POST', versionPath(first) + '/attachments', fixturePng, { status: 201, headers: uploadHeaders })).json();
  const file = '/attachments/' + uploaded.id;
  const view = await call('GET', file);
  assert.equal(view.headers['cache-control'], 'no-store');
  assert.equal(view.headers['x-content-type-options'], 'nosniff');
  assert.equal(view.headers['content-type'], 'image/webp');
  assert.equal(view.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(view.rawPayload.subarray(8, 12).toString(), 'WEBP');
  const original = await call('GET', file + '?download=1');
  assert.match(original.headers['content-disposition'], /attachment; filename\*=UTF-8''Seite%20%C3%84\.png/);
  assert.deepEqual(original.rawPayload, fixturePng);
  const version = (await call('GET', versionPath(first))).json();
  assert.equal(version.sources[0].sourceId, unknown.id);
  const assigned = (await putVersion(first, version, { sources: [{ sourceId: book.id, pages: '12–15' }] })).json();
  assert.equal(assigned.content, version.content);
  assert.deepEqual(assigned.attachments, [uploaded]);
  assert.equal(assigned.sources[0].pages, '12–15');
  const second = await insertStory('Fixture Zuordnung B', { sources: [{ sourceId: book.id, pages: '22' }] });
  assert.deepEqual((await call('GET', sourcePath(book))).json().stories.map(item => item.id), [first.id, second.id]);
  assert.equal((await call('GET', '/sources?books=true')).json().items[0].storyCount, 2);
  await call('DELETE', sourcePath(book), { revision: editedBook.revision }, { status: 409 });
  await call('DELETE', sourcePath(unknown), { revision: unknown.revision }, { status: 204 });
  const cover = (await call('POST', sourcePath(book) + '/cover', fixturePng, { status: 201, headers: uploadHeaders })).json();
  await call('POST', sourcePath(book) + '/cover', fixturePng, { status: 409, headers: uploadHeaders });
  assert.equal((await call('GET', sourcePath(book))).json().cover.id, cover.id);
  await call('DELETE', file, undefined, { status: 204 });
  await call('GET', file, undefined, { status: 404 });
  assert.deepEqual((await call('GET', versionPath(first))).json().attachments, []);
  for (const story of [first, second]) {
    const latest = (await call('GET', storyPath(story))).json();
    await call('DELETE', storyPath(story), { revision: latest.revision }, { status: 204 });
  }
  const latestBook = (await call('GET', sourcePath(book))).json();
  await call('DELETE', sourcePath(book), { revision: latestBook.revision }, { status: 204 });
  await call('GET', '/attachments/' + cover.id, undefined, { status: 404 });
});

test('Fremde Bibliotheksdaten, ungeprüfte Bilder und ungültige Webadressen bleiben gesperrt', async () => {
  const story = await insertStory('Fixture Privat', { content: '<script>fixture</script>' });
  const book = await insertBook('Fixture Privatbuch');
  const target = versionPath(story) + '/attachments';
  const image = (await call('POST', target, fixturePng, { status: 201, headers: uploadHeaders })).json();
  const file = '/attachments/' + image.id;
  for (const path of [storyPath(story), versionPath(story), sourcePath(book), file, file + '?download=1']) {
    await call('GET', path, undefined, { cookie: other, status: 404 });
    await call('GET', path, undefined, { cookie: '', status: 401 });
  }
  await call('DELETE', file, undefined, { cookie: other, status: 404 });
  await call('DELETE', storyPath(story), { revision: 1 }, { cookie: other, status: 404 });
  await call('DELETE', sourcePath(book), { revision: 1 }, { cookie: other, status: 404 });
  await call('POST', target, fixturePng, { cookie: other, status: 404, headers: uploadHeaders });
  await call('POST', target, fixturePng, { status: 403, headers: { ...uploadHeaders, origin: 'https://other.example.test' } });
  await call('POST', target, Buffer.from('<svg></svg>'), { status: 415, headers: uploadHeaders });
  await call('POST', target, fixturePng.subarray(0, 14), { status: 415, headers: uploadHeaders });
  await call('POST', target, Buffer.alloc(8 * 1024 * 1024 + 1), { status: 413, headers: uploadHeaders });
  await call('POST', '/sources', { type: 'web', title: 'Fixture', url: 'javascript:alert(1)' }, { status: 400 });
  await call('POST', '/stories', { story: { title: 'Fixture cross' }, version: { sources: [{ sourceId: book.id }] } },
    { cookie: other, status: 400 });
  assert.deepEqual((await call('GET', '/stories', undefined, { cookie: other })).json().items, []);
  assert.deepEqual((await call('GET', '/sources', undefined, { cookie: other })).json().items, []);
  const latest = (await call('GET', storyPath(story))).json();
  await call('DELETE', storyPath(story), { revision: latest.revision }, { status: 204 });
  await call('GET', file, undefined, { status: 404 });
});

test('Lesetempo und persönliche Dauer wirken auf die bevorzugte Fassung', async () => {
  const story = await insertStory('Fixture Dauer', { content: 'wort '.repeat(120) });
  assert.deepEqual((await call('GET', '/reading-preferences')).json(), { speed: 130 });
  await call('PUT', '/reading-preferences', { speed: 120 });
  assert.equal((await call('GET', storyPath(story))).json().durationSeconds, 60);
  const version = (await call('GET', versionPath(story))).json();
  await putVersion(story, version, { personalDurationSeconds: 123 });
  assert.equal((await call('GET', storyPath(story))).json().durationSeconds, 123);
  assert.deepEqual((await call('GET', '/reading-preferences', undefined, { cookie: other })).json(), { speed: 130 });
});

const search = async (filter, options = {}) => (await call('POST', '/catalog/search', {
  filter, ...options.input,
}, { cookie: options.cookie })).json();
const addTerm = async (kind, name, parentId = null, options = {}) =>
  (await call('POST', '/taxonomy', { kind, name, parentId }, { status: 201, ...options })).json();
const addCollection = async (name, criteria = null, options = {}) => (await call('POST', '/collections',
  { name, filter: criteria ? { version: 1, criteria } : null }, { status: 201, ...options })).json();
const updateStory = async (story, fields) => (await call('PUT', storyPath(story), {
  story: { ...storyFields.strip().parse(story), ...fields },
  preferredVersionId: story.preferredVersionId, archived: Boolean(story.archivedAt), revision: story.revision,
})).json();

test('Katalog kombiniert Herkunftsnachfahren, Tag-Gruppen, Quellen, Dauer und fassungsübergreifende Suche', async () => {
  const themes = (await call('GET', '/taxonomy')).json().find(term => term.standardKey === 'theme');
  const motifs = (await call('GET', '/taxonomy')).json().find(term => term.standardKey === 'motif');
  const europa = await addTerm('origin', 'Fixture Europa');
  const north = await addTerm('origin', 'Fixture Norden', europa.id);
  const coast = await addTerm('origin', 'Fixture Küste', north.id);
  const culture = await addTerm('culture', 'Fixture Kulturkreis');
  const themeOne = await addTerm('tag', 'Fixture Mut', themes.id);
  const themeTwo = await addTerm('tag', 'Fixture Heimkehr', themes.id);
  const motif = await addTerm('tag', 'Fixture Laterne', motifs.id);
  const book = await insertBook('Fixture Münzarchiv');
  await call('PUT', '/taxonomy/' + europa.id, { kind: 'origin', name: europa.name, parentId: coast.id, revision: europa.revision }, { status: 409 });
  const story = (await call('POST', '/stories', {
    story: { title: 'Fixture Landkarte', aliases: ['Fixture Ährenfeld'], summary: 'Figure aus Pappmaché',
      tagIds: [themeOne.id], cultureIds: [culture.id], favorite: true, status: 'planned' },
    version: { content: 'Synthetische Landkartenpassage', personalDurationSeconds: 501 },
  }, { status: 201 })).json();
  const otherVersion = (await call('POST', storyPath(story) + '/versions', {
    title: 'Fixture Variante', content: 'Ein Fährschiff und die Straßenlaternen.',
    personalDurationSeconds: 920, originIds: [coast.id], tagIds: [motif.id],
    sources: [{ sourceId: book.id }],
  }, { status: 201 })).json();
  const shorter = (await call('POST', '/stories', {
    story: { title: 'Fixture Kurzlandkarte', originIds: [coast.id], tagIds: [themeTwo.id], status: 'planned' },
    version: { writtenTemplate: true, personalDurationSeconds: 240 },
  }, { status: 201 })).json();
  const unknown = await insertStory('Fixture Landkarte ohne Dauer', { writtenTemplate: true });
  const combination = { statuses: ['planned', 'repertoire'], origins: [europa.id], tags: [themeOne.id, themeTwo.id], maxDuration: 510 };
  assert.deepEqual((await search(combination)).items.map(item => item.id), [shorter.id, story.id]);
  assert.equal((await search({ ...combination, minDuration: 500, favorite: true, cultures: [culture.id],
    sources: [book.id], tags: [themeOne.id, themeTwo.id, motif.id] })).items[0].id, story.id);
  assert.equal((await search({ ...combination, themesAll: true })).total, 0);
  assert.equal((await search({ ...combination, tags: [themeTwo.id, motif.id] })).total, 0);
  for (const q of ['FÄHRSCHIFF', 'faehrschiff', 'schiff', 'strassenlaterne', 'münzarch', 'ÄHRENFELD',
    'Pappmaché', 'heimkehr landkarte', 'landkartenpassage Fährschiff']) {
    assert.equal((await search({ q })).total, 1, q);
  }
  for (const q of ['KÜSTE', 'Europa']) assert.equal((await search({ q })).total, 2, q);
  const found = await search({ q: 'faehr muenzarch', origins: [europa.id] });
  assert.equal(found.total, 1);
  assert.deepEqual(found.items[0].matchingVersions, [{ id: otherVersion.id, title: otherVersion.title }]);
  assert.equal(found.items[0].durationSeconds, 501);
  assert.deepEqual((await search({ q: 'landkarte', maxDuration: 480, unknownDuration: true, sort: 'duration', descending: true })).items.map(item => item.id),
    [shorter.id, unknown.id]);
  assert.equal((await search({ q: 'landkarte', unknownSource: true, minDuration: 500 })).total, 1);
  assert.equal((await search({ q: 'landkarte' }, { input: { offset: 10 } })).total, 3);
  assert.equal((await search({ q: 'landkarte' }, { input: { offset: 10 } })).nextOffset, null);
  const fresh = (await call('GET', storyPath(story))).json();
  await call('PUT', storyPath(story), { story: storyFields.strip().parse(fresh), preferredVersionId: otherVersion.id,
    archived: false, revision: fresh.revision });
  assert.equal((await search({ ...combination, minDuration: 500 })).total, 0);
  assert.equal((await search({ ...combination, maxDuration: 1000, minDuration: 900 })).items[0].durationSeconds, 920);
});

test('Schlagwortverwaltung schützt Revisionen und führt Zuordnungen und gespeicherte Filter zusammen', async () => {
  const group = await addTerm('group', 'Fixture Eigene Gruppe');
  const source = await addTerm('tag', 'Fixture   Ähre', group.id);
  await addTerm('tag', 'FIXTURE ÄHRE', group.id, { status: 409 });
  const target = await addTerm('tag', 'Fixture Ziel', group.id);
  const selection = { sources: [source.id], into: target.id, keepNames: true };
  const stale = (await call('POST', '/taxonomy/tags/merge-preview', selection)).json();
  const revised = (await call('PUT', '/taxonomy/' + target.id, {
    kind: 'tag', name: 'Fixture Neuer Name', parentId: group.id, revision: target.revision,
  })).json();
  const story = (await call('POST', '/stories', {
    story: { title: 'Fixture Merge', tagIds: [source.id, target.id] },
    version: { content: 'Fixture Zusammenführung', tagIds: [source.id] },
  }, { status: 201 })).json();
  const collection = await addCollection('Fixture Mergevormerkung', { tags: [source.id, target.id] });
  await call('POST', '/taxonomy/tags/merge', { selection, fingerprint: stale.fingerprint, confirmed: true }, { status: 409 });
  const preview = (await call('POST', '/taxonomy/tags/merge-preview', selection)).json();
  assert.equal(preview.target.revision, revised.revision);
  assert.deepEqual(preview.synonyms, [source.name]);
  assert.deepEqual(preview.stories.map(item => item.id), [story.id]);
  assert.deepEqual(preview.versions.map(item => item.id), [story.preferredVersionId]);
  assert.deepEqual(preview.collections.map(item => item.id), [collection.id]);
  const merge = { selection, fingerprint: preview.fingerprint, confirmed: true };
  await call('POST', '/taxonomy/tags/merge', { ...merge, confirmed: false }, { status: 400 });
  await call('POST', '/taxonomy/tags/merge', { ...merge, fingerprint: '0'.repeat(64) }, { status: 409 });
  await pool.query(`CREATE FUNCTION deny_fixture_merge() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fixture rollback'; END $$;
    CREATE TRIGGER deny_fixture_merge BEFORE INSERT ON tag_synonyms
      FOR EACH ROW EXECUTE FUNCTION deny_fixture_merge()`);
  try {
    await call('POST', '/taxonomy/tags/merge', merge, { status: 500 });
    assert.deepEqual((await call('GET', storyPath(story))).json().tagIds.sort(), [source.id, target.id].sort());
    assert.deepEqual((await call('GET', versionPath(story))).json().tagIds, [source.id]);
    assert.deepEqual((await call('GET', '/collections')).json().find(item => item.id === collection.id).filter.criteria.tags, [source.id, target.id]);
    assert.equal((await call('POST', '/taxonomy/tags/merge-preview', selection)).json().fingerprint, preview.fingerprint);
  } finally {
    await pool.query('DROP TRIGGER deny_fixture_merge ON tag_synonyms; DROP FUNCTION deny_fixture_merge()');
  }
  await call('POST', '/taxonomy/tags/merge', merge, { status: 204 });
  assert.deepEqual((await call('GET', storyPath(story))).json().tagIds, [target.id]);
  assert.deepEqual((await call('GET', versionPath(story))).json().tagIds, [target.id]);
  assert.deepEqual((await call('GET', '/collections')).json().find(item => item.id === collection.id).filter.criteria.tags, [target.id]);
  assert.equal((await search(undefined, { input: { collectionId: collection.id } })).items[0].id, story.id);
  assert.equal((await search({ q: 'neuer name' })).items[0].id, story.id);
  await call('DELETE', '/taxonomy/' + group.id, { revision: group.revision }, { status: 409 });
  await call('DELETE', '/taxonomy/' + target.id, { revision: revised.revision + 1 }, { status: 204 });
  assert.equal((await search({ tags: [target.id] })).total, 0);
  await call('DELETE', '/taxonomy/' + group.id, { revision: group.revision }, { status: 204 });
});

test('Manuelle und dynamische Sammlungen aktualisieren sich ohne Märchenverlust und bleiben mandantengetrennt', async () => {
  const story = await insertStory('Fixture Sammlungsprobe', { content: 'Synthetischer Sammlungstext' });
  const first = await addCollection('Fixture Lesestapel');
  const second = await addCollection('Fixture Vorleseliste');
  const dynamic = await addCollection('Fixture Vormerkungen', { statuses: ['planned'], collections: [first.id] });
  const membership = id => '/collections/' + id + '/stories/' + story.id;
  for (const id of [first.id, first.id, second.id]) await call('PUT', membership(id), { included: true }, { status: 204 });
  assert.equal((await call('GET', storyPath(story) + '/collections')).json().length, 2);
  assert.equal((await search({ collections: [first.id, second.id] })).total, 1);
  assert.equal((await search(undefined, { input: { collectionId: dynamic.id } })).total, 0);
  await updateStory(story, { status: 'planned' });
  assert.equal((await search(undefined, { input: { collectionId: dynamic.id } })).items[0].id, story.id);
  assert.equal((await search({ collections: [dynamic.id] })).total, 1);
  const renamed = (await call('PUT', '/collections/' + dynamic.id,
    { name: 'Fixture Repertoire', filter: { version: 1, criteria: { statuses: ['repertoire'] } }, revision: dynamic.revision })).json();
  assert.equal((await search({ q: 'Sammlungsprobe' }, { input: { collectionId: renamed.id } })).total, 0);
  await call('PUT', membership(dynamic.id), { included: true }, { status: 400 });
  const foreign = await addTerm('origin', 'Fixture Fremdland', null, { cookie: other });
  await call('POST', '/stories', { story: { title: 'Am Rand', originIds: [foreign.id] }, version: { content: 'Fixture' } }, { status: 400 });
  await addCollection('Fixture Fremdfilter', { origins: [foreign.id] }, { status: 400 });
  await call('PUT', membership(first.id), { included: true }, { status: 404, cookie: other });
  await call('POST', '/catalog/search', { collectionId: first.id }, { status: 404, cookie: other });
  assert.equal((await search({ q: 'Sammlungsprobe', collections: [dynamic.id] }, { cookie: other })).total, 0);
  assert.equal((await call('GET', '/taxonomy', undefined, { cookie: other })).json().some(term => term.name === 'Fixture Küste'), false);
  await call('DELETE', '/collections/' + first.id, { revision: first.revision }, { status: 204 });
  assert.deepEqual((await call('GET', storyPath(story) + '/collections')).json(), [{ id: second.id }]);
  assert.equal((await call('GET', storyPath(story))).json().title, story.title);
});

test('Katalog zählt alle Treffer und sortiert über Seitengrenzen stabil', async () => {
  await pool.query(`WITH records AS (
    SELECT 'Fixture Seitenprobe ' || lpad(n::text, 2, '0') AS title,
      gen_random_uuid() AS story_id,gen_random_uuid() AS version_id,m.library_id
    FROM memberships m JOIN users u ON u.id=m.user_id CROSS JOIN generate_series(1,55) n
    WHERE u.login=$1
  ), inserted AS (
    INSERT INTO stories (library_id,id,title,aliases,summary,origin,cultures,status,favorite,preferred_version_id)
    SELECT library_id,story_id,title,'{}','','','{}','collected',false,version_id FROM records
    RETURNING library_id,id,preferred_version_id
  )
  INSERT INTO versions (library_id,id,story_id,title,content,plain_text,language,translator,adapter,origin,written_template,word_count)
  SELECT library_id,preferred_version_id,id,'','Fixture','Fixture','','','','',false,1 FROM inserted`, [owner.login]);
  const filter = { q: 'Seitenprobe', sort: 'title', descending: true };
  const first = await search(filter);
  assert.equal(first.total, 55);
  assert.equal(first.items.length, 50);
  assert.equal(first.nextOffset, 50);
  const second = await search(filter, { input: { offset: first.nextOffset } });
  assert.equal(second.total, 55);
  assert.equal(second.nextOffset, null);
  assert.deepEqual([...first.items, ...second.items].map(item => item.title),
    Array.from({ length: 55 }, (_, index) => 'Fixture Seitenprobe ' + String(55 - index).padStart(2, '0')));
});

test('Zählabfragen teilen Katalogbedingungen und Bibliotheksgrenzen', async () => {
  const root = await addTerm('origin', 'Fixture Zählregion');
  const child = await addTerm('origin', 'Fixture Zählunterregion', root.id);
  const story = (await call('POST', '/stories', {
    story: { title: 'Fixture Zählprobe', originIds: [child.id] },
    version: { content: 'Synthetischer Zähltext', personalDurationSeconds: 400 },
  }, { status: 201 })).json();
  const manual = await addCollection('Fixture Zählstapel');
  const filter = { origins: [root.id], q: 'Zählprobe', minDuration: 300 };
  const dynamic = await addCollection('Fixture Zählfilter', filter);
  await call('PUT', '/collections/' + manual.id + '/stories/' + story.id, { included: true }, { status: 204 });
  const count = async payload => (await call('POST', '/catalog/count', payload)).json().total;
  const totals = async () => (await call('GET', '/collections/counts')).json();
  const matches = await search(filter);
  assert.equal(matches.total, 1);
  assert.equal(matches.items[0].durationMeasured, true);
  assert.equal(await count({ filter }), matches.total);
  assert.equal(await count({ collectionId: dynamic.id, filter: { favorite: true } }), 0);
  assert.equal((await totals())[dynamic.id], 1);
  assert.equal((await totals())[manual.id], 1);
  await call('POST', '/catalog/count', { collectionId: dynamic.id }, { status: 404, cookie: other });
  await call('POST', '/catalog/count', { filter: { minDuration: 500, maxDuration: 300 } }, { status: 400 });
  assert.equal((await call('GET', '/collections/counts', undefined, { cookie: other })).json()[dynamic.id], undefined);
  await call('PUT', storyPath(story), {
    story: storyFields.strip().parse(story), preferredVersionId: story.preferredVersionId, archived: true, revision: story.revision,
  });
  assert.equal(await count({ filter }), 0);
  assert.equal(await count({ filter, archived: true }), 1);
  assert.equal((await totals())[dynamic.id], 0);
  assert.equal((await totals())[manual.id], 0);
});

const newInbox = (draft = {}, id = randomUUID()) => call('POST', '/inbox', { id, draft }, { status: 201 }).then(result => result.json());
const inboxPath = item => '/inbox/' + item.id;
const readInbox = item => call('GET', inboxPath(item)).then(result => result.json());
const uploadInbox = (item, revision, title, bytes = fixturePng, status = 201) =>
  call('POST', inboxPath(item) + '/attachments', bytes, { status,
    headers: { ...uploadHeaders, 'x-file-name': encodeURIComponent(title), 'x-inbox-revision': String(revision) } });

test('Posteingang speichert unvollständige Entwürfe idempotent, zeigt Metadaten und schützt Revisionen', async () => {
  const item = await newInbox({ content: 'Ein synthetisches Fragment.' });
  assert.deepEqual(await newInbox({ content: 'Ein synthetisches Fragment.' }, item.id), item);
  assert.equal((await call('POST', '/inbox', { id: item.id, draft: {} }, { status: 409 })).json().code, 'IMPORT_KEY_CONFLICT');
  const original = await readInbox(item);
  assert.equal(original.draft.title, '');
  assert.equal(original.origin, 'manual');
  const draft = { ...original.draft, title: 'Testfragment', content: { type: 'doc', content: [{
    type: 'paragraph', content: [{ type: 'text', text: 'Ein synthetisches Fragment.', marks: [{ type: 'bold' }] }],
  }] }, sourceNote: 'Fixture-Sammlung', pages: '8–9' };
  const updated = (await call('PUT', inboxPath(item), { revision: original.revision, draft })).json();
  assert.equal(updated.revision, original.revision + 1);
  assert.deepEqual((await readInbox(item)).draft, draft);
  assert.equal((await call('PUT', inboxPath(item), { revision: original.revision, draft }, { status: 409 })).json().code, 'REVISION_CONFLICT');
  const list = (await call('GET', '/inbox')).json();
  const entry = list.items.find(entry => entry.id === item.id);
  assert.equal(entry.hasText, true);
  assert.equal(entry.sourceNote, draft.sourceNote);
  assert.equal(entry.pages, draft.pages);
  assert.ok(Date.parse(entry.updatedAt) >= Date.parse(entry.createdAt));
  const catalog = (await call('POST', '/catalog/search', { filter: { q: 'Testfragment' } })).json();
  assert.equal(catalog.total, 0);
  await call('DELETE', inboxPath(item), { revision: updated.revision }, { status: 204 });
  await call('GET', inboxPath(item), undefined, { status: 404 });
  assert.deepEqual(await newInbox({ content: 'Ein synthetisches Fragment.' }, item.id), item);
  await call('GET', inboxPath(item), undefined, { status: 404 });
});

test('Reine Bildaufnahme, PDF, Reihenfolge, Einzelentfernung und atomare Übernahme mit unveränderten Originalen', async () => {
  const term = (await call('POST', '/taxonomy', { kind: 'tag', name: 'Fixture Nachtlicht', parentId: null }, { status: 201 })).json();
  const item = await newInbox();
  const path = inboxPath(item);
  const first = (await uploadInbox(item, 1, '01.png')).json();
  const second = (await uploadInbox(item, 2, '02.png')).json();
  const imageOnly = await readInbox(item);
  assert.equal(imageOnly.draft.content, '');
  assert.deepEqual(imageOnly.attachments, [first, second]);
  const pdf = (await uploadInbox(item, 3, 'Quelle.pdf', samplePdf())).json();
  const disposable = (await uploadInbox(item, 4, 'Zusatz.png')).json();
  await uploadInbox(item, 5, 'zu-gross.png', Buffer.alloc(8 * 1024 * 1024 + 1), 413);
  assert.equal((await uploadInbox(item, 5, 'falsch.png', Buffer.from('Text'), 415)).json().code, 'INVALID_INBOX_FILE');
  assert.equal((await uploadInbox(item, 5, 'unvollständig.pdf', Buffer.from('%PDF-1.4\n'), 415)).json().code, 'INVALID_PDF');
  const uploaded = await readInbox(item);
  assert.deepEqual(uploaded.attachments, [first, second, pdf, disposable]);
  await call('GET', '/attachments/' + pdf.id, undefined, { status: 404 });
  const removed = (await call('DELETE', path + '/attachments/' + disposable.id, { revision: uploaded.revision })).json();
  await call('DELETE', '/attachments/' + first.id, undefined, { status: 404 });
  const arranged = (await call('PUT', path + '/attachments/order', {
    ids: [second.id, first.id, pdf.id], revision: removed.revision,
  })).json();
  assert.deepEqual(arranged.attachments, [second, first, pdf]);
  const noTitle = (await call('POST', path + '/publish', { mode: 'story', revision: arranged.revision }, { status: 400 })).json();
  assert.equal(noTitle.code, 'INBOX_TITLE_REQUIRED');
  const edited = (await call('PUT', path, { revision: arranged.revision,
    draft: { ...arranged.draft, title: 'Fixture Nachtlaterne', summary: 'Zusammenfassung', origin: 'Testregion',
      tagIds: [term.id], sourceNote: 'Synthetische Vorlage', pages: '7–8' } })).json();
  const input = { mode: 'story', revision: edited.revision };
  const [receipt, retry] = await Promise.all([call('POST', path + '/publish', input), call('POST', path + '/publish', input)]);
  assert.deepEqual(receipt.json(), retry.json());
  const { storyId, versionId } = receipt.json();
  const tale = (await call('GET', '/stories/' + storyId)).json();
  assert.equal(tale.status, 'collected');
  assert.equal(tale.summary, 'Zusammenfassung');
  assert.equal(tale.origin, 'Testregion');
  assert.deepEqual(tale.tagIds, [term.id]);
  assert.equal(tale.versions.length, 1);
  const version = (await call('GET', versionPath(tale, versionId))).json();
  assert.equal(version.sources[0].detail, 'Synthetische Vorlage');
  assert.equal(version.sources[0].pages, '7–8');
  assert.deepEqual(version.attachments, [second, first, pdf]);
  assert.equal((await call('GET', '/attachments/' + second.id + '?download=1')).rawPayload.compare(fixturePng), 0);
  assert.equal((await call('GET', '/attachments/' + pdf.id + '?download=1')).rawPayload.compare(samplePdf()), 0);
  await call('GET', path, undefined, { status: 404 });
  await call('POST', path + '/publish', { ...input, status: 'planned' }, { status: 409 });
  await call('DELETE', path + '/attachments/' + first.id, { revision: edited.revision }, { status: 404 });
  await call('GET', '/attachments/' + first.id);
});

test('Duplikatvorschläge erkennen Fassungen und Quellen. Übernahme ergänzt eine eigene Fassung', async () => {
  const book = await insertBook('Fixture-Sammlung der Leuchtsteine');
  const story = await insertStory('Die Leuchtsteine am Testhang', { title: 'Der siebte Leuchtstein', content: '## Eine helle Nacht',
    sources: [{ sourceId: book.id, pages: '42' }] });
  const item = await newInbox({ title: 'Der siebte Leuchtsteine', summary: 'Weitere Fassung in Kurzform',
    content: '  **EINE**  helle\nNacht ', sources: [{ sourceId: book.id, pages: '51' }] });
  const matches = (await call('GET', inboxPath(item) + '/duplicates')).json();
  assert.deepEqual(matches.find(match => match.storyId === story.id), {
    storyId: story.id, title: story.title, versionId: story.preferredVersionId, versionTitle: 'Der siebte Leuchtstein',
    archived: false, similarTitle: true, sameText: true, sameSource: true,
  });
  const previousVersion = (await call('GET', versionPath(story))).json();
  const receipt = (await call('POST', inboxPath(item) + '/publish', { mode: 'version', storyId: story.id, revision: 1 })).json();
  const result = (await call('GET', storyPath(story))).json();
  assert.equal(result.preferredVersionId, story.preferredVersionId);
  assert.equal(result.title, story.title);
  assert.equal(result.versions.length, 2);
  assert.deepEqual((await call('GET', versionPath(story))).json(), previousVersion);
  const addition = (await call('GET', versionPath(story, receipt.versionId))).json();
  assert.equal(addition.summary, 'Weitere Fassung in Kurzform');
  assert.deepEqual(addition.sources, [{ sourceId: book.id, pages: '51', detail: '' }]);
});

test('Fehlgeschlagene Übernahme rollt Märchen, Fassung, Zitat und Anhangsverschiebung zurück', async () => {
  const item = await newInbox({ title: 'Fixture Rollback', sourceNote: 'Vorläufige Notiz' });
  const attachment = (await uploadInbox(item, 1, 'rollback.png')).json();
  const before = await readInbox(item);
  const path = inboxPath(item);
  const { rows: [{ total: sourceCount }] } = await pool.query('SELECT count(*)::int AS total FROM sources');
  await pool.query(`CREATE FUNCTION fail_fixture_publish() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fixture'; END $$;
    CREATE TRIGGER fail_fixture_publish BEFORE UPDATE OF receipt ON inbox_items
    FOR EACH ROW EXECUTE FUNCTION fail_fixture_publish()`);
  try {
    await call('POST', path + '/publish', { mode: 'story', revision: before.revision }, { status: 500 });
    assert.deepEqual(await readInbox(item), before);
    const result = (await call('POST', '/catalog/search', { filter: { q: 'Fixture Rollback' } })).json();
    assert.equal(result.total, 0);
    assert.equal((await pool.query('SELECT count(*)::int AS total FROM sources')).rows[0].total, sourceCount);
    assert.equal((await call('GET', '/attachments/' + attachment.id + '?download=1')).rawPayload.compare(fixturePng), 0);
  } finally {
    await pool.query('DROP TRIGGER fail_fixture_publish ON inbox_items');
    await pool.query('DROP FUNCTION fail_fixture_publish()');
  }
  const receipt = (await call('POST', path + '/publish', { mode: 'story', revision: before.revision, status: 'planned' })).json();
  assert.equal((await call('GET', '/stories/' + receipt.storyId)).json().status, 'planned');
});

test('Konten sehen, ändern und löschen gegenseitig weder Entwürfe noch Entwurfsanhänge', async () => {
  const item = await newInbox({});
  const { id } = (await uploadInbox(item, 1, 'privat.png')).json();
  const { id: pdf } = (await uploadInbox(item, 2, 'privat.pdf', samplePdf())).json();
  const draft = await readInbox(item);
  const path = inboxPath(item);
  const foreign = { cookie: other, status: 404 };
  assert.equal((await call('GET', '/inbox/count', undefined, { cookie: other })).json().total, 0);
  assert.deepEqual((await call('GET', '/inbox', undefined, { cookie: other })).json().items, []);
  await call('GET', path, undefined, foreign);
  await call('GET', path + '/duplicates', undefined, foreign);
  await call('GET', '/attachments/' + id, undefined, foreign);
  await call('GET', '/attachments/' + pdf + '?download=1', undefined, foreign);
  await call('PUT', path, { draft: {}, revision: draft.revision }, foreign);
  await call('POST', path + '/publish', { mode: 'story', revision: draft.revision }, foreign);
  await call('DELETE', path, { revision: draft.revision }, foreign);
  await call('DELETE', path + '/attachments/' + id, { revision: draft.revision }, foreign);
  const [user] = (await pool.query(`WITH another AS (
      INSERT INTO users (login,password_hash) SELECT 'fixture-same-library',password_hash FROM users
      WHERE login=$1 RETURNING id
    ) INSERT INTO memberships SELECT another.id,m.library_id,'owner'
      FROM another JOIN users u ON u.login=$1 JOIN memberships m ON m.user_id=u.id RETURNING user_id`, [owner.login])).rows;
  try {
    const sameLibrary = await signIn('fixture-same-library');
    await call('GET', path, undefined, { ...foreign, cookie: sameLibrary });
    await call('GET', '/attachments/' + id, undefined, { ...foreign, cookie: sameLibrary });
    assert.equal((await call('GET', '/inbox/count', undefined, { cookie: sameLibrary })).json().total, 0);
  } finally {
    await pool.query('DELETE FROM users WHERE id=$1', [user.user_id]);
  }
  await call('DELETE', path, { revision: draft.revision }, { status: 204 });
  await call('GET', '/attachments/' + id, undefined, { status: 404 });
  await call('GET', '/attachments/' + pdf + '?download=1', undefined, { status: 404 });
});

test('Der gemeinsame Importdienst kennzeichnet spätere MCP-Entwürfe und erlaubt keine REST-Herkunftsvorgabe', async () => {
  const { rows: [user] } = await pool.query('SELECT id FROM users WHERE login=$1', [owner.login]);
  const input = inboxCreate.parse({ id: randomUUID(), draft: { content: 'Externer synthetischer Entwurf.' } });
  const created = await withLibrary(pool, { userId: user.id }, true, service => service.inbox.create(input, 'mcp'));
  assert.equal((await readInbox(created)).origin, 'mcp');
  await call('POST', '/inbox', { id: randomUUID(), draft: {}, origin: 'mcp' }, { status: 400 });
  await call('DELETE', inboxPath(created), { revision: 1 }, { status: 204 });
});

test('Synonyme, Unicode, Gruppen und konkurrierende Schlagwortanlage', async () => {
  const group = await addTerm('group', 'Fixture Schreibweisen');
  const another = await addTerm('group', 'Fixture Weitere Schreibweisen');
  const fields = { kind: 'tag', name: 'Ähren sammeln', parentId: group.id, synonyms: ['Korn   suchen', 'Getreide bergen'] };
  const path = '/taxonomy';
  const tag = (await call('POST', path, fields, { status: 201 })).json();
  assert.equal((await call('POST', path + '/tags/check', { ...fields, name: 'Ähren sammeln' })).json().existing.match, 'exact');
  assert.equal((await call('POST', path + '/tags/check', { ...fields, name: 'A\u0308HREN  SAMMELN' })).json().existing.match, 'normalized');
  const check = (await call('POST', path + '/tags/check', { ...fields, name: 'korn suchen' })).json();
  assert.deepEqual(check.existing, { id: tag.id, name: 'korn suchen', preferredName: tag.name, match: 'synonym' });
  assert.equal((await call('POST', path + '/tags/search', { q: 'aehren sammeln' })).json()[0].match, 'variant');
  assert.equal((await call('POST', path + '/tags/search', { q: 'Getreide bergen' })).json()[0].id, tag.id);
  assert.equal((await call('POST', path + '/tags/search', { q: 'Ähren sammelln' })).json()[0].match, 'similar');
  await addTerm('tag', 'Korn suchen', group.id, { status: 409 });
  const unrelated = await addTerm('tag', 'Korn suchen', another.id);
  await call('PUT', path + '/' + tag.id, { ...fields, parentId: another.id, revision: tag.revision }, { status: 409 });
  await call('PUT', path + '/' + tag.id, { ...fields, revision: tag.revision, synonyms: ['Korn finden'] }, { cookie: other, status: 404 });
  const modified = (await call('PUT', path + '/' + tag.id, { ...fields, revision: tag.revision, synonyms: ['Korn finden'] })).json();
  assert.deepEqual(modified.synonyms, ['Korn finden']);
  assert.equal((await call('POST', path + '/tags/check', { ...fields, name: 'Getreide bergen' })).json().existing, null);
  const variants = await Promise.all(['Waldfund', 'WALDFUND'].map(name => app.inject({
    method: 'POST', url: '/api/v1/taxonomy', headers: { cookie: own, origin },
    payload: { kind: 'tag', name, parentId: group.id },
  })));
  assert.deepEqual(variants.map(response => response.statusCode).sort(), [201, 409]);
  const selection = { sources: [unrelated.id], into: tag.id };
  const preview = (await call('POST', path + '/tags/merge-preview', selection)).json();
  assert.equal(preview.crossGroup, true);
  await call('POST', path + '/tags/merge', { selection, fingerprint: preview.fingerprint, confirmed: true }, { status: 409 });
  assert.ok((await call('GET', path)).json().some(entry => entry.id === unrelated.id));
});
