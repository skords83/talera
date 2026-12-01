import { createHash } from 'node:crypto';
import { plainText, sourceFields, storyFields, versionFields } from '@talera/domain';
import type { Attachment, InboxCreate, InboxDraft, InboxItem, InboxMatch, InboxOrigin, InboxPublish, InboxReceipt, InboxSummary } from '@talera/domain';
import { attachmentFields, expectRevision, LibraryError, required } from './library.js';
import type { LibraryService } from './library.js';

type RecordedReceipt = InboxReceipt & { requestHash: string };
const itemFields = 'id, draft, origin, revision, created_at AS "createdAt", updated_at AS "updatedAt"';
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export class InboxService {
  constructor(private readonly library: LibraryService, private readonly userId: string) {}

  private async validateReferences(draft: InboxDraft, previous?: InboxDraft) {
    const kinds = [
      ['origin', draft.originIds, previous?.originIds], ['culture', draft.cultureIds, previous?.cultureIds],
      ['tag', draft.tagIds, previous?.tagIds],
    ] as const;
    for (const [kind, ids, old] of kinds) {
      const added = ids?.filter(id => !old?.includes(id)) ?? [];
      if (!added.length) continue;
      const [row] = await this.library.rows<{ total: number }>(
        'SELECT count(*)::int AS total FROM taxonomy WHERE library_id=$1 AND kind=$2 AND id=ANY($3::uuid[])', kind, added);
      if (row.total !== added.length) throw new LibraryError(400, 'INVALID_TERM');
    }
    const added = draft.sources.map(source => source.sourceId)
      .filter(id => !previous?.sources.some(source => source.sourceId === id));
    if (added.length) {
      const [row] = await this.library.rows<{ total: number }>(
        'SELECT count(*)::int AS total FROM sources WHERE library_id=$1 AND id=ANY($2::uuid[])', added);
      if (row.total !== added.length) throw new LibraryError(400, 'INVALID_SOURCE');
    }
  }

  async count() {
    const [row] = await this.library.rows<{ total: number }>(`SELECT count(*)::int AS total FROM inbox_items
      WHERE library_id=$1 AND user_id=$2 AND draft IS NOT NULL`, this.userId);
    return row;
  }

  list(offset: number, limit = 51) {
    return this.library.rows<InboxSummary>(`SELECT id, draft->>'title' AS title, origin,
      created_at AS "createdAt", updated_at AS "updatedAt", draft->>'sourceNote' AS "sourceNote",
      draft->>'pages' AS pages,
      (SELECT count(*)::int FROM attachments a WHERE a.library_id=i.library_id AND a.inbox_id=i.id) AS "attachmentCount",
      (CASE jsonb_typeof(draft->'content') WHEN 'string' THEN organization_key(draft->>'content')<>''
        ELSE jsonb_path_exists(draft->'content', '$.**.text ? (@ like_regex "[^[:space:]]")') END) AS "hasText",
      ARRAY(SELECT coalesce(nullif(s.title,''), 'Unbekannte Quelle')
        FROM jsonb_array_elements(i.draft->'sources') WITH ORDINALITY AS r(value, position)
        JOIN sources s ON s.library_id=i.library_id AND s.id=(r.value->>'sourceId')::uuid
        ORDER BY r.position) AS "sourceTitles"
      FROM inbox_items i WHERE library_id=$1 AND user_id=$2 AND draft IS NOT NULL
      ORDER BY updated_at DESC, id LIMIT $4 OFFSET $3`, this.userId, offset, limit);
  }

  async get(id: string): Promise<InboxItem> {
    const [item] = await this.library.rows<Omit<InboxItem, 'attachments'>>(`SELECT ${itemFields}
      FROM inbox_items WHERE library_id=$1 AND user_id=$2 AND id=$3 AND draft IS NOT NULL`, this.userId, id);
    return { ...required(item), attachments: await this.library.rows<Attachment>(`SELECT ${attachmentFields} FROM attachments
      WHERE library_id=$1 AND inbox_id=$2 ORDER BY page_position,id`, id) };
  }

  async create({ id, draft }: InboxCreate, origin: InboxOrigin) {
    const requestHash = hash({ draft, origin });
    const [existing] = await this.library.rows<{ request_hash: string }>(
      'SELECT request_hash FROM inbox_items WHERE library_id=$1 AND user_id=$2 AND id=$3', this.userId, id);
    if (existing) {
      if (existing.request_hash !== requestHash) throw new LibraryError(409, 'IMPORT_KEY_CONFLICT');
      return { id };
    }
    await this.validateReferences(draft);
    const inserted = await this.library.rows(`INSERT INTO inbox_items (library_id,user_id,id,origin,draft,request_hash)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`, this.userId, id, origin, draft, requestHash);
    if (!inserted.length) throw new LibraryError(409, 'IMPORT_KEY_CONFLICT');
    return { id };
  }

  async importStatus(id: string) {
    const [row] = await this.library.rows<{ revision: number | null; receipt: RecordedReceipt | null }>(`
      SELECT CASE WHEN draft IS NOT NULL THEN revision END AS revision, receipt FROM inbox_items
      WHERE library_id=$1 AND user_id=$2 AND id=$3`, this.userId, id);
    const item = required(row);
    if (!item.receipt) return { revision: item.revision, publication: null };
    const { storyId, versionId, publishedAt } = item.receipt;
    return { revision: null, publication: { storyId, versionId, publishedAt } };
  }

  async update(id: string, revision: number, draft: InboxDraft) {
    const item = await this.get(id);
    expectRevision(item.revision, revision);
    await this.validateReferences(draft, item.draft);
    await this.library.rows('UPDATE inbox_items SET draft=$4 WHERE library_id=$1 AND user_id=$2 AND id=$3', this.userId, id, draft);
    await this.touch(id);
    return this.get(id);
  }

  async touch(id: string) {
    await this.library.rows(`UPDATE inbox_items SET revision=revision+1, updated_at=now()
      WHERE library_id=$1 AND user_id=$2 AND id=$3 AND draft IS NOT NULL`, this.userId, id);
  }

  async remove(id: string, revision: number) {
    expectRevision((await this.get(id)).revision, revision);
    await this.library.rows('DELETE FROM attachments WHERE library_id=$1 AND inbox_id=$2', id);
    await this.library.rows('UPDATE inbox_items SET draft=NULL WHERE library_id=$1 AND user_id=$2 AND id=$3', this.userId, id);
  }

  async removeAttachment(id: string, attachmentId: string, revision: number) {
    expectRevision((await this.get(id)).revision, revision);
    required((await this.library.rows('DELETE FROM attachments WHERE library_id=$1 AND inbox_id=$2 AND id=$3 RETURNING id',
      id, attachmentId))[0]);
    await this.touch(id);
    return this.get(id);
  }

  async reorder(id: string, ids: string[], revision: number) {
    const item = await this.get(id);
    expectRevision(item.revision, revision);
    const existing = new Set(item.attachments.map(file => file.id));
    if (ids.length !== existing.size || ids.some(id => !existing.has(id))) throw new LibraryError(400, 'INVALID_INPUT');
    await this.library.rows(`UPDATE attachments a SET page_position=requested.position-1
      FROM unnest($3::uuid[]) WITH ORDINALITY AS requested(id, position)
      WHERE a.library_id=$1 AND a.inbox_id=$2 AND a.id=requested.id`, id, ids);
    await this.touch(id);
    return this.get(id);
  }

  async duplicates(id: string) {
    return this.matchDraft((await this.get(id)).draft);
  }

  matchDraft(draft: InboxDraft) {
    return this.library.rows<InboxMatch>(`WITH input AS (
      SELECT search_key($2) AS title, organization_key($3) AS body, organization_key($4) AS note
    ), matched AS (
      SELECT s.id AS "storyId", s.title, v.id AS "versionId", v.title AS "versionTitle", s.archived_at IS NOT NULL AS archived,
        i.title<>'' AND EXISTS (SELECT 1 FROM unnest(array_append(array_append(s.aliases,s.title),v.title)) candidate
          WHERE search_key(candidate)=i.title OR (length(i.title)>=4 AND public.similarity(search_key(candidate),i.title)>=0.38)) AS "similarTitle",
        i.body<>'' AND organization_key(v.plain_text)=i.body AS "sameText",
        EXISTS (SELECT 1 FROM version_sources r JOIN sources b ON b.library_id=r.library_id AND b.id=r.source_id
          WHERE r.library_id=v.library_id AND r.version_id=v.id
          AND (r.source_id=ANY($5::uuid[]) OR (i.note<>'' AND
            (organization_key(b.title)=i.note OR organization_key(r.citation_detail)=i.note)))) AS "sameSource"
      FROM stories s JOIN versions v ON s.library_id=v.library_id AND s.id=v.story_id CROSS JOIN input i WHERE s.library_id=$1
    ) SELECT * FROM matched WHERE "similarTitle" OR "sameText" OR "sameSource"
      ORDER BY "sameText" DESC, "similarTitle" DESC, "sameSource" DESC, title, "storyId", "versionId" LIMIT 25`,
    draft.title, plainText(draft.content), draft.sourceNote, draft.sources.map(source => source.sourceId));
  }

  async publish(id: string, input: InboxPublish): Promise<InboxReceipt> {
    const requestHash = hash(input);
    const [row] = await this.library.rows<{ receipt: RecordedReceipt | null }>(
      'SELECT receipt FROM inbox_items WHERE library_id=$1 AND user_id=$2 AND id=$3', this.userId, id);
    if (row?.receipt) {
      const { requestHash: previous, ...receipt } = row.receipt;
      if (previous !== requestHash) throw new LibraryError(409, 'ALREADY_PUBLISHED');
      return receipt;
    }
    const item = await this.get(id);
    expectRevision(item.revision, input.revision);
    const { draft } = item;
    if (input.mode === 'story' && !draft.title) throw new LibraryError(400, 'INBOX_TITLE_REQUIRED');
    if (input.mode === 'version' && (await this.library.story(input.storyId)).archivedAt) {
      throw new LibraryError(409, 'INBOX_TARGET_ARCHIVED');
    }
    const { title, summary, origin, originIds, cultureIds, tagIds } = draft;
    const metadata = { title, summary, origin, originIds, cultureIds, tagIds };
    const sources = [...draft.sources];
    if (draft.sourceNote.trim() || draft.pages) {
      const provisional = await this.library.saveSource(sourceFields.parse({ type: 'unknown' }));
      sources.push({ sourceId: provisional.id, pages: draft.pages, detail: draft.sourceNote });
    }
    const sample = versionFields.safeParse({
      ...metadata, content: draft.content, writtenTemplate: Boolean(item.attachments.length || draft.sourceNote.trim()), sources,
    });
    if (!sample.success) throw new LibraryError(400, 'INVALID_INPUT');
    let storyId: string;
    let versionId: string;
    if (input.mode === 'story') {
      const story = await this.library.createStory(storyFields.parse({ ...metadata, status: input.status }), sample.data);
      storyId = story.id;
      versionId = story.preferredVersionId;
    } else {
      storyId = input.storyId;
      versionId = (await this.library.createVersion(storyId, sample.data)).id;
    }
    await this.library.rows('UPDATE attachments SET inbox_id=NULL, version_id=$3 WHERE library_id=$1 AND inbox_id=$2', id, versionId);
    const receipt = { storyId, versionId, publishedAt: new Date().toISOString() };
    await this.library.rows(`UPDATE inbox_items SET draft=NULL, receipt=$4, updated_at=now()
      WHERE library_id=$1 AND user_id=$2 AND id=$3`, this.userId, id, { ...receipt, requestHash });
    return receipt;
  }
}
