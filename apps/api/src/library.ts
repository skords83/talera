import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { catalogFilter, defaultReadingSpeed, plainText, wordCount } from '@talera/domain';
import type { Actor, Attachment, Citation, Source, SourceDetail, SourceFields, Story, StoryFields, StorySummary, Version, VersionFields, VersionSummary } from '@talera/domain';
import { InboxService } from './inbox.js';
import { transaction } from './database.js';
import { catalogQuery, OrganizationService, parseSavedFilter, termIds } from './organization.js';
import type { CatalogFilter, Collection } from '@talera/domain';

export class LibraryError extends Error {
  constructor(readonly statusCode: number, readonly code: string) {
    super(code);
  }
}

export function required<T>(value: T | undefined): T {
  if (value === undefined) throw new LibraryError(404, 'NOT_FOUND');
  return value;
}

export function expectRevision(actual: number, expected: number) {
  if (actual !== expected) throw new LibraryError(409, 'REVISION_CONFLICT');
}

const duration = `coalesce(v.personal_duration_seconds, CASE WHEN v.word_count > 0 THEN
  round(v.word_count * 60.0 / coalesce(p.reading_speed, ${defaultReadingSpeed}))::int END)`;
const preferenceJoin = 'LEFT JOIN library_reading_preferences p ON p.library_id = v.library_id';
const versionSummary = `v.id, v.title, v.revision, v.word_count AS "wordCount", ${duration} AS "durationSeconds"`;
const storySummary = `s.id, s.title, s.aliases, s.summary, s.origin, s.cultures, s.status, s.favorite,
  s.preferred_version_id AS "preferredVersionId", s.archived_at AS "archivedAt", s.revision,
  (SELECT count(*)::int FROM versions i WHERE i.library_id = s.library_id AND i.story_id = s.id) AS "versionCount",
  ${duration} AS "durationSeconds", (v.personal_duration_seconds IS NOT NULL) AS "durationMeasured", ${termIds('story', 's')}`;
const storyJoins = `JOIN versions v ON v.library_id = s.library_id AND v.id = s.preferred_version_id ${preferenceJoin}`;
export const attachmentFields = 'id, original_name AS name, size, mime';
const sourceSummary = `s.id, s.type, s.title, s.author, s.editor, s.collector, s.publisher, s.isbn, s.year,
  s.url, s.accessed_at::text AS "accessedAt", s.issue, s.revision,
  (SELECT row_to_json(a) FROM (SELECT ${attachmentFields} FROM attachments
    WHERE library_id = s.library_id AND source_id = s.id) a) AS cover,
  (SELECT count(DISTINCT v.story_id)::int FROM version_sources r
    JOIN versions v ON v.library_id=r.library_id AND v.id=r.version_id
    WHERE r.library_id=s.library_id AND r.source_id=s.id) AS "storyCount"`;

export function withLibrary<T>(pool: Pool, actor: Actor, write: boolean, run: (library: LibraryService) => Promise<T>, bounded = false) {
  return transaction(pool, async db => {
    if (bounded) await db.query("SET LOCAL statement_timeout = '10s'");
    if (!write) await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const membership = await db.query<{ library_id: string }>(
      'SELECT library_id FROM memberships WHERE user_id = $1' + (write ? ' FOR SHARE' : ''), [actor.userId],
    );
    const libraryId = membership.rows[0]?.library_id;
    if (!libraryId) throw new LibraryError(403, 'NO_LIBRARY');
    // Serialize changes within a library, including revisions, citations and upload quotas.
    if (write) await db.query('SELECT id FROM libraries WHERE id = $1 FOR NO KEY UPDATE', [libraryId]);
    return run(new LibraryService(db, libraryId, actor.userId));
  });
}

export class LibraryService {
  readonly inbox: InboxService;
  readonly organization = new OrganizationService((sql, ...values) => this.rows(sql, ...values));

  constructor(private readonly db: PoolClient, private readonly libraryId: string, private readonly userId: string) {
    this.inbox = new InboxService(this, userId);
  }

  async rows<T extends object>(sql: string, ...values: unknown[]) {
    return (await this.db.query<T>(sql, [this.libraryId, ...values])).rows;
  }

  async stories(archived: boolean, offset: number) {
    return this.rows<StorySummary>(`SELECT ${storySummary} FROM stories s ${storyJoins}
      WHERE s.library_id = $1 AND (s.archived_at IS NOT NULL) = $2 ORDER BY lower(s.title), s.id LIMIT 51 OFFSET $3`,
    archived, offset);
  }

  private async catalogCriteria(input?: CatalogFilter, selected?: Collection, reservedParameters = 3) {
    const filter = input ?? catalogFilter.parse({});
    const sort = !input && selected?.filter ? parseSavedFilter(selected.filter) : filter;
    return catalogQuery(filter, selected, filter.collections.length ? await this.organization.collections() : [], duration, sort, reservedParameters);
  }

  private async countCatalog(archived: boolean, input?: CatalogFilter, selected?: Collection) {
    const query = await this.catalogCriteria(input, selected, 2);
    const withClause = query.ctes.length ? 'WITH RECURSIVE ' + query.ctes.join(',') : '';
    const [row] = await this.rows<{ total: number }>(`${withClause}
      SELECT count(*)::int AS total FROM stories s ${storyJoins}
      WHERE s.library_id=$1 AND (s.archived_at IS NOT NULL)=$2 AND ${query.condition}`,
    archived, ...query.values);
    return row.total;
  }

  async catalogCount(archived: boolean, input?: CatalogFilter, collectionId?: string) {
    const selected = collectionId ? await this.organization.collection(collectionId) : undefined;
    return { total: await this.countCatalog(archived, input, selected) };
  }

  async collectionCounts() {
    const collections = await this.organization.collections();
    const manual = await this.rows<{ id: string; total: number }>(`SELECT m.collection_id AS id, count(*)::int AS total
      FROM collection_stories m JOIN stories s ON s.library_id=m.library_id AND s.id=m.story_id
      WHERE m.library_id=$1 AND s.archived_at IS NULL GROUP BY m.collection_id`);
    const totals = new Map(manual.map(item => [item.id, item.total]));
    for (const collection of collections) {
      if (collection.filter) totals.set(collection.id, await this.countCatalog(false, undefined, collection));
    }
    return Object.fromEntries(collections.map(collection => [collection.id, totals.get(collection.id) ?? 0]));
  }

  async catalog(archived: boolean, offset: number, input: CatalogFilter | undefined, collectionId?: string, pageSize = 50) {
    const selected = collectionId ? await this.organization.collection(collectionId) : undefined;
    const query = await this.catalogCriteria(input, selected, 4);
    const order = `sort_value ${query.direction} NULLS LAST, id`;
    const [page] = await this.rows<{ items: StorySummary[]; total: number }>(`
      WITH RECURSIVE ${[...query.ctes, `matched AS MATERIALIZED (
        SELECT s.id, ${query.sortValue} AS sort_value
        FROM stories s ${storyJoins}
        WHERE s.library_id=$1 AND (s.archived_at IS NOT NULL)=$2 AND ${query.condition}
      )`].join(',')}
      SELECT (SELECT count(*)::int FROM matched) AS total, coalesce((
        SELECT jsonb_agg(to_jsonb(details)-'sort_value' ORDER BY ${order}) FROM (
          SELECT ${storySummary}, ${query.matchingVersions} AS "matchingVersions", m.sort_value
          FROM (SELECT id,sort_value FROM matched ORDER BY ${order} LIMIT $4 OFFSET $3) m
          JOIN stories s ON s.library_id=$1 AND s.id=m.id ${storyJoins}
        ) details
      ),'[]'::jsonb) AS items`, archived, offset, pageSize, ...query.values);
    return { ...page, nextOffset: offset + page.items.length < page.total ? offset + page.items.length : null };
  }

  private async classifyStory(id: string, fields: StoryFields, previous?: Story) {
    await this.organization.linkTerms('story', id, 'origin', fields.originIds,
      previous?.origin !== fields.origin ? [fields.origin] : undefined);
    await this.organization.linkTerms('story', id, 'culture', fields.cultureIds,
      JSON.stringify(previous?.cultures) !== JSON.stringify(fields.cultures) ? fields.cultures : undefined);
    await this.organization.linkTerms('story', id, 'tag', fields.tagIds);
  }

  private async classifyVersion(id: string, fields: VersionFields, previous?: Version) {
    await this.organization.linkTerms('version', id, 'origin', fields.originIds,
      previous?.origin !== fields.origin ? [fields.origin] : undefined);
    await this.organization.linkTerms('version', id, 'culture', fields.cultureIds);
    await this.organization.linkTerms('version', id, 'tag', fields.tagIds);
  }

  async story(id: string): Promise<Story> {
    const [story] = await this.rows<StorySummary>(`SELECT ${storySummary} FROM stories s ${storyJoins}
      WHERE s.library_id = $1 AND s.id = $2`, id);
    return { ...required(story), versions: await this.rows<VersionSummary>(`SELECT ${versionSummary}
      FROM versions v ${preferenceJoin} WHERE v.library_id = $1 AND v.story_id = $2
      ORDER BY v.created_at, v.id`, id) };
  }

  async createStory(fields: StoryFields, version: VersionFields) {
    const id: string = randomUUID();
    const versionId = randomUUID();
    await this.rows(`INSERT INTO stories
      (library_id, id, title, aliases, summary, origin, cultures, status, favorite, preferred_version_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, id, fields.title, fields.aliases,
    fields.summary, fields.origin, fields.cultures, fields.status, fields.favorite, versionId);
    await this.classifyStory(id, fields);
    await this.insertVersion(id, version, versionId);
    return this.story(id);
  }

  async updateStory(id: string, fields: StoryFields, preferred: string, archived: boolean, revision: number) {
    const story = await this.story(id);
    expectRevision(story.revision, revision);
    if (!story.versions.some(version => version.id === preferred)) throw new LibraryError(400, 'INVALID_VERSION');
    await this.rows(`UPDATE stories SET title=$3, aliases=$4, summary=$5, origin=$6, cultures=$7, status=$8,
      favorite=$9, preferred_version_id=$10, archived_at=CASE WHEN $11 THEN coalesce(archived_at, now()) END,
      revision=revision+1, updated_at=now() WHERE library_id=$1 AND id=$2`, id, fields.title, fields.aliases, fields.summary,
    fields.origin, fields.cultures, fields.status, fields.favorite, preferred, archived);
    await this.classifyStory(id, fields, story);
    return this.story(id);
  }

  async deleteStory(id: string, revision: number) {
    expectRevision((await this.story(id)).revision, revision);
    await this.rows('DELETE FROM stories WHERE library_id=$1 AND id=$2', id);
  }

  async version(storyId: string, id: string): Promise<Version> {
    const [version] = await this.rows<Omit<Version, 'sources' | 'attachments' | 'content'> & { content: string; richContent: boolean }>(`SELECT ${versionSummary},
      v.content, v.summary, v.rich_content AS "richContent", v.origin, v.language, v.translator, v.adapter, v.written_template AS "writtenTemplate",
      v.personal_duration_seconds AS "personalDurationSeconds", ${termIds('version', 'v')}
      FROM versions v ${preferenceJoin} WHERE v.library_id=$1 AND v.story_id=$2 AND v.id=$3`, storyId, id);
    const { richContent, content, ...fields } = required(version);
    return {
      ...fields, content: richContent ? JSON.parse(content) as VersionFields['content'] : content,
      sources: await this.rows<Citation>(`SELECT source_id AS "sourceId", pages, citation_detail AS detail
        FROM version_sources WHERE library_id=$1 AND version_id=$2 ORDER BY position`, id),
      attachments: await this.rows<Attachment>(`SELECT ${attachmentFields} FROM attachments
        WHERE library_id=$1 AND version_id=$2 ORDER BY page_position NULLS LAST, created_at, id`, id),
    };
  }

  private async versionText(fields: VersionFields) {
    const text = plainText(fields.content);
    const words = wordCount(fields.content);
    const ids = fields.sources.map(source => source.sourceId);
    const sources = await this.rows<{ type: Source['type'] }>(
      'SELECT type FROM sources WHERE library_id=$1 AND id=ANY($2::uuid[])', ids);
    if (sources.length !== ids.length) throw new LibraryError(400, 'INVALID_SOURCE');
    if (!text.trim() && !fields.writtenTemplate && !sources.some(source => source.type !== 'unknown')) {
      throw new LibraryError(400, 'WRITTEN_TEMPLATE_REQUIRED');
    }
    return { text, words };
  }

  private async replaceCitations(id: string, sources: Citation[]) {
    await this.rows('DELETE FROM version_sources WHERE library_id=$1 AND version_id=$2', id);
    for (const [position, source] of sources.entries()) {
      await this.rows(`INSERT INTO version_sources (library_id, version_id, source_id, pages, citation_detail, position)
        VALUES ($1,$2,$3,$4,$5,$6)`, id, source.sourceId, source.pages, source.detail, position);
    }
  }

  async createVersion(storyId: string, fields: VersionFields) {
    required((await this.rows('SELECT id FROM stories WHERE library_id=$1 AND id=$2', storyId))[0]);
    const id = randomUUID();
    await this.insertVersion(storyId, fields, id);
    await this.bumpStory(storyId);
    return this.version(storyId, id);
  }

  private async insertVersion(storyId: string, fields: VersionFields, id: string) {
    const { text, words } = await this.versionText(fields);
    await this.rows(`INSERT INTO versions (library_id, id, story_id, title, content, plain_text, language,
      translator, adapter, origin, written_template, word_count, personal_duration_seconds, rich_content, summary)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, id, storyId, fields.title, typeof fields.content === 'string' ? fields.content : JSON.stringify(fields.content), text,
    fields.language, fields.translator, fields.adapter, fields.origin, fields.writtenTemplate, words,
    fields.personalDurationSeconds, typeof fields.content !== 'string', fields.summary ?? '');
    await this.replaceCitations(id, fields.sources);
    await this.classifyVersion(id, fields);
  }

  private async bumpStory(id: string) {
    await this.rows('UPDATE stories SET revision=revision+1, updated_at=now() WHERE library_id=$1 AND id=$2', id);
  }

  async updateVersion(storyId: string, id: string, fields: VersionFields, revision: number) {
    const previous = await this.version(storyId, id);
    expectRevision(previous.revision, revision);
    const { text, words } = await this.versionText(fields);
    await this.rows(`UPDATE versions SET title=$3, content=$4, plain_text=$5, language=$6, translator=$7, adapter=$8,
      origin=$9, written_template=$10, word_count=$11, personal_duration_seconds=$12, rich_content=$13, summary=$14, revision=revision+1, updated_at=now()
      WHERE library_id=$1 AND id=$2`, id, fields.title, typeof fields.content === 'string' ? fields.content : JSON.stringify(fields.content), text, fields.language,
    fields.translator, fields.adapter, fields.origin, fields.writtenTemplate, words, fields.personalDurationSeconds, typeof fields.content !== 'string', fields.summary ?? previous.summary);
    await this.replaceCitations(id, fields.sources);
    await this.classifyVersion(id, fields, previous);
    await this.bumpStory(storyId);
    return this.version(storyId, id);
  }

  async deleteVersion(storyId: string, id: string, revision: number) {
    expectRevision((await this.version(storyId, id)).revision, revision);
    const story = await this.story(storyId);
    const fallback = story.versions.find(version => version.id !== id);
    if (!fallback) throw new LibraryError(409, 'LAST_VERSION');
    if (story.preferredVersionId === id) {
      await this.rows('UPDATE stories SET preferred_version_id=$3 WHERE library_id=$1 AND id=$2', storyId, fallback.id);
    }
    await this.rows('DELETE FROM versions WHERE library_id=$1 AND id=$2', id);
    await this.bumpStory(storyId);
  }

  async sources(offset: number, books: boolean | null) {
    return this.rows<Source>(`SELECT ${sourceSummary} FROM sources s WHERE s.library_id=$1
      AND ($3::boolean IS NULL OR (s.type = 'book') = $3) ORDER BY lower(s.title), s.id LIMIT 51 OFFSET $2`, offset, books);
  }

  searchSources(offset: number, q: string, type?: Source['type']) {
    return this.rows<Source>(`SELECT ${sourceSummary} FROM sources s WHERE s.library_id=$1
      AND ($3='' OR strpos(s.search_text,search_key($3))>0)
      AND ($4::text IS NULL OR s.type=$4) ORDER BY lower(s.title),s.id LIMIT 21 OFFSET $2`, offset, q, type);
  }

  async sourceReferences(id: string, offset: number) {
    const [source] = await this.rows<Source>(`SELECT ${sourceSummary} FROM sources s WHERE s.library_id=$1 AND s.id=$2`, id);
    const references = await this.rows<{ storyId: string; versionId: string; title: string; versionTitle: string; pages: string }>(`
      SELECT s.id AS "storyId", v.id AS "versionId", s.title, v.title AS "versionTitle", r.pages FROM version_sources r
      JOIN versions v ON v.library_id=r.library_id AND v.id=r.version_id
      JOIN stories s ON s.library_id=v.library_id AND s.id=v.story_id
      WHERE r.library_id=$1 AND r.source_id=$2 ORDER BY s.title,s.id,v.id LIMIT 21 OFFSET $3`, id, offset);
    return { source: required(source), references };
  }

  async source(id: string): Promise<SourceDetail> {
    const [source] = await this.rows<Source>(`SELECT ${sourceSummary} FROM sources s WHERE s.library_id=$1 AND s.id=$2`, id);
    return { ...required(source), stories: await this.rows<SourceDetail['stories'][number]>(`
      SELECT DISTINCT s.id, s.title, s.archived_at AS "archivedAt" FROM version_sources r
      JOIN versions v ON v.library_id=r.library_id AND v.id=r.version_id
      JOIN stories s ON s.library_id=v.library_id AND s.id=v.story_id
      WHERE r.library_id=$1 AND r.source_id=$2 ORDER BY s.title, s.id`, id) };
  }

  async saveSource(fields: SourceFields, id: string = randomUUID(), revision?: number) {
    if (revision !== undefined) {
      const existing = await this.source(id);
      expectRevision(existing.revision, revision);
      if (existing.type !== fields.type) throw new LibraryError(409, 'SOURCE_TYPE_FIXED');
    }
    await this.rows(`INSERT INTO sources (library_id,id,type,title,author,editor,collector,publisher,isbn,year,url,accessed_at,issue)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (library_id, id) DO UPDATE SET title=excluded.title, author=excluded.author, editor=excluded.editor,
        collector=excluded.collector, publisher=excluded.publisher, isbn=excluded.isbn, year=excluded.year,
        url=excluded.url, accessed_at=excluded.accessed_at, issue=excluded.issue, revision=sources.revision+1`,
    id, fields.type, fields.title, fields.author, fields.editor, fields.collector, fields.publisher,
    fields.isbn, fields.year, fields.url, fields.accessedAt, fields.issue);
    return this.source(id);
  }

  async deleteSource(id: string, revision: number) {
    const source = await this.source(id);
    expectRevision(source.revision, revision);
    if (source.stories.length) throw new LibraryError(409, 'SOURCE_IN_USE');
    await this.rows('DELETE FROM sources WHERE library_id=$1 AND id=$2', id);
  }

  async readingSpeed() {
    const [row] = await this.rows<{ speed: number }>(
      'SELECT reading_speed AS speed FROM library_reading_preferences WHERE library_id=$1');
    return { speed: row?.speed ?? defaultReadingSpeed };
  }

  async setReadingSpeed(speed: number) {
    await this.rows(`INSERT INTO library_reading_preferences VALUES ($1,$2)
      ON CONFLICT (library_id) DO UPDATE SET reading_speed=excluded.reading_speed`, speed);
    return { speed };
  }

  async addInboxOriginal(inboxId: string, revision: number, file: FileUpload) {
    const item = await this.inbox.get(inboxId);
    const [existing] = await this.rows<Attachment>(`SELECT ${attachmentFields} FROM attachments
      WHERE library_id=$1 AND inbox_id=$2 AND sha256=$3 ORDER BY page_position,id LIMIT 1`, inboxId, file.sha256);
    if (existing) return { attachment: { ...existing, sha256: file.sha256 }, revision: item.revision, reused: true };
    const attachment = await this.upload({ inboxId, revision }, file);
    return { attachment: { ...attachment, sha256: file.sha256 }, revision: revision + 1, reused: false };
  }

  async upload(owner: { storyId: string; versionId: string } | { sourceId: string } | { inboxId: string; revision: number }, file: FileUpload) {
    const versionId = 'versionId' in owner ? owner.versionId : null;
    const sourceId = 'sourceId' in owner ? owner.sourceId : null;
    const inboxId = 'inboxId' in owner ? owner.inboxId : null;
    if ('inboxId' in owner) expectRevision((await this.inbox.get(owner.inboxId)).revision, owner.revision);
    if ('versionId' in owner) await this.version(owner.storyId, owner.versionId);
    if ('sourceId' in owner) {
      const source = await this.source(owner.sourceId);
      if (source.type !== 'book') throw new LibraryError(400, 'COVER_REQUIRES_BOOK');
      if (source.cover) throw new LibraryError(409, 'COVER_EXISTS');
    }
    const [usage] = await this.rows<{ used: number; count: number }>(`SELECT
      coalesce(sum(size+octet_length(preview)),0)::float8 AS used,
      count(*) FILTER (WHERE version_id=$2 OR inbox_id=$3)::int AS count FROM attachments WHERE library_id=$1`, versionId, inboxId);
    if (usage.used + file.original.length + file.preview.length > 512 * 1024 * 1024 || usage.count >= 50) {
      throw new LibraryError(413, 'ATTACHMENT_QUOTA');
    }
    const [attachment] = await this.rows<Attachment>(`INSERT INTO attachments
      (library_id,version_id,source_id,original_name,mime,size,sha256,original,preview,inbox_id,page_position)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, CASE WHEN $10::uuid IS NOT NULL THEN
        (SELECT coalesce(max(page_position)+1,0) FROM attachments WHERE library_id=$1 AND inbox_id=$10) END) RETURNING ${attachmentFields}`,
    versionId, sourceId, file.name, file.mime, file.original.length, file.sha256, file.original, file.preview, inboxId);
    if (inboxId) await this.inbox.touch(inboxId);
    await this.markAttachmentChange(versionId, sourceId);
    return attachment;
  }

  async reorderAttachments(storyId: string, versionId: string, ids: string[], revision: number) {
    const version = await this.version(storyId, versionId);
    expectRevision(version.revision, revision);
    const existing = new Set(version.attachments.map(file => file.id));
    if (ids.length !== existing.size || ids.some(id => !existing.has(id))) {
      throw new LibraryError(400, 'INVALID_INPUT');
    }
    await this.rows(`UPDATE attachments a SET page_position = requested.position - 1
      FROM unnest($3::uuid[]) WITH ORDINALITY AS requested(id, position)
      WHERE a.library_id=$1 AND a.version_id=$2 AND a.id=requested.id`, versionId, ids);
    await this.markAttachmentChange(versionId, null);
    return this.version(storyId, versionId);
  }

  async attachment(id: string, original: boolean) {
    return required((await this.rows<Attachment & { bytes: Buffer }>(`SELECT ${attachmentFields},
      ${original ? 'original' : 'preview'} AS bytes FROM attachments a WHERE library_id=$1 AND id=$2
      AND (inbox_id IS NULL OR EXISTS (SELECT 1 FROM inbox_items i
        WHERE i.library_id=a.library_id AND i.id=a.inbox_id AND i.user_id=$3 AND i.draft IS NOT NULL))`, id, this.userId))[0]);
  }

  async deleteAttachment(id: string) {
    const row = required((await this.rows<{ version_id: string | null; source_id: string | null }>(
      'DELETE FROM attachments WHERE library_id=$1 AND id=$2 AND inbox_id IS NULL RETURNING version_id, source_id', id))[0]);
    await this.markAttachmentChange(row.version_id, row.source_id);
  }

  private async markAttachmentChange(versionId: string | null, sourceId: string | null) {
    if (sourceId) await this.rows('UPDATE sources SET revision=revision+1 WHERE library_id=$1 AND id=$2', sourceId);
    if (versionId) {
      const [version] = await this.rows<{ story_id: string }>(`UPDATE versions SET revision=revision+1, updated_at=now()
        WHERE library_id=$1 AND id=$2 RETURNING story_id`, versionId);
      await this.bumpStory(version.story_id);
    }
  }
}

export type FileUpload = {
  original: Buffer; preview: Buffer; name: string; mime: string; sha256: string;
};
