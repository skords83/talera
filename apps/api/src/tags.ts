import { createHash } from 'node:crypto';
import type { Collection, TagDetails, TagMatch, TagMerge, TagMergePreview, TagReferences } from '@talera/domain';
import { LibraryError, required } from './library.js';

export type Rows = <T extends object>(sql: string, ...values: unknown[]) => Promise<T[]>;
export const termColumns = 'id, kind, name, parent_id AS "parentId", standard_key AS "standardKey", unclassified, revision';
export const tagDetails = `SELECT t.*, g.name AS "groupName",
  ARRAY(SELECT a.name FROM tag_synonyms a WHERE a.library_id=t.library_id AND a.term_id=t.id ORDER BY a.key) AS synonyms,
  (SELECT count(*)::int FROM story_terms l WHERE l.library_id=t.library_id AND l.term_id=t.id) AS "storyCount",
  (SELECT count(*)::int FROM version_terms l WHERE l.library_id=t.library_id AND l.term_id=t.id) AS "versionCount",
  (SELECT count(*)::int FROM (
    SELECT story_id FROM story_terms l WHERE l.library_id=t.library_id AND l.term_id=t.id
    UNION
    SELECT v.story_id FROM version_terms l JOIN versions v ON (v.library_id,v.id)=(l.library_id,l.version_id)
      WHERE l.library_id=t.library_id AND l.term_id=t.id
  ) used) AS "usageCount", t.created_at::text AS "createdAt", t.updated_at::text AS "updatedAt"
  FROM taxonomy t LEFT JOIN taxonomy g ON (g.library_id,g.id)=(t.library_id,t.parent_id)
  WHERE t.library_id=$1 AND t.kind='tag'`;
export const tagColumns = `${termColumns}, "groupName", synonyms, "storyCount", "versionCount", "usageCount", "createdAt", "updatedAt"`;

function matchRank(label: string, query: string, alias: string) {
  return `CASE
    WHEN NOT ${alias} AND ${label}=${query} THEN 1
    WHEN NOT ${alias} AND organization_key(${label})=organization_key(${query}) THEN 2
    WHEN ${alias} AND organization_key(${label})=organization_key(${query}) THEN 3
    WHEN search_key(${label})=search_key(${query}) OR
      (length(to_tsvector('pg_catalog.german', ${query}))>0 AND
        strip(to_tsvector('pg_catalog.german',${label}))=strip(to_tsvector('pg_catalog.german',${query}))) THEN 4
    WHEN strpos(search_key(${label}),search_key(${query}))>0 THEN CASE WHEN ${alias} THEN 6 ELSE 5 END
    WHEN char_length(${query})>=4 AND public.similarity(search_key(${label}),search_key(${query}))>=0.33 THEN 7
    ELSE 8 END`;
}

export class TagService {
  constructor(private readonly rows: Rows) {}

  list() {
    return this.rows<TagDetails>(`SELECT ${tagColumns} FROM (${tagDetails}) t ORDER BY lower(name),id`);
  }

  private matchQuery() {
    return `SELECT ${tagColumns}, hit.label AS "matchedName",
        (ARRAY['exact','normalized','synonym','variant','partial','partial','similar'])[hit.rank] AS match
      FROM (${tagDetails} AND ($3::uuid[] IS NULL OR t.parent_id=ANY($3))) t
      CROSS JOIN LATERAL (
        SELECT names.name AS label, ${matchRank('names.name', '$2::text', 'names.alias')} AS rank,
          public.similarity(search_key(names.name),search_key($2)) AS score
        FROM (SELECT t.name,false AS alias UNION ALL SELECT unnest(t.synonyms),true) names
        ORDER BY rank,score DESC,label LIMIT 1
      ) hit
      WHERE hit.rank<8`;
  }

  search(q: string, groups?: string[], offset = 0, limit = 21) {
    return this.rows<TagMatch>(`${this.matchQuery()}
      ORDER BY hit.rank,hit.score DESC,lower(t.name),t.id LIMIT $5 OFFSET $4`, q, groups ?? null, offset, limit);
  }

  overlaps() {
    return this.rows<{ id: string }>(`SELECT t.id FROM taxonomy t WHERE t.library_id=$1 AND t.kind='tag'
      AND EXISTS (SELECT FROM taxonomy other WHERE other.library_id=$1 AND other.kind='tag' AND other.id<>t.id
        AND LEAST(${matchRank('other.name', 't.name', 'false')},${matchRank('t.name', 'other.name', 'false')})<8)`);
  }

  async count(q?: string, groups?: string[]) {
    const [result] = q ? await this.rows<{ total: number }>(`SELECT count(*)::int AS total FROM (${this.matchQuery()}) hits`, q, groups ?? null)
      : await this.rows<{ total: number }>(`SELECT count(*)::int AS total FROM taxonomy WHERE library_id=$1 AND kind='tag'
        AND ($2::uuid[] IS NULL OR parent_id=ANY($2))`, groups ?? null);
    return required(result).total;
  }

  async check(input: { name: string; parentId: string | null }) {
    const [existing] = await this.conflicts(input.parentId, [input.name], []);
    const alternatives = (await this.search(input.name, undefined, 0, 9)).filter(tag => tag.id !== existing?.id);
    return { existing: existing ?? null, alternatives: alternatives.slice(0, 8) };
  }

  async conflicts(parent: string | null, names: string[], exclude: string[]) {
    return this.rows<{ name: string; id: string; preferredName: string; match: 'exact' | 'normalized' | 'synonym' }>(`
      SELECT input.name, t.id, t.name AS "preferredName", CASE WHEN t.name=input.name THEN 'exact' WHEN organization_key(t.name)=organization_key(input.name)
        THEN 'normalized' ELSE 'synonym' END AS match
      FROM unnest($3::text[]) input(name)
      JOIN taxonomy t ON t.library_id=$1 AND t.kind='tag' AND t.parent_id IS NOT DISTINCT FROM $2::uuid
      WHERE NOT (t.id=ANY($4::uuid[])) AND (organization_key(t.name)=organization_key(input.name)
        OR EXISTS (SELECT FROM tag_synonyms a WHERE a.library_id=$1 AND a.term_id=t.id AND a.key=organization_key(input.name)))
      ORDER BY input.name,t.id`, parent, names, exclude);
  }

  distinctNames(names: string[]) {
    return this.rows<{ name: string }>(`SELECT DISTINCT ON (organization_key(name)) name
      FROM unnest($2::text[]) WITH ORDINALITY AS input(name, position)
      WHERE $1::uuid IS NOT NULL AND organization_key(name)<>''
      ORDER BY organization_key(name),position`, names);
  }

  async replaceSynonyms(id: string, names: string[]) {
    await this.rows('DELETE FROM tag_synonyms WHERE library_id=$1 AND term_id=$2', id);
    await this.rows(`INSERT INTO tag_synonyms (library_id,term_id,name)
      SELECT $1,$2,name FROM unnest($3::text[]) AS names(name)`, id, names);
  }

  async references(ids: string[]): Promise<TagReferences> {
    const versions = await this.rows<TagReferences['versions'][number]>(`SELECT v.id,v.story_id AS "storyId",v.title,v.revision
      FROM versions v WHERE v.library_id=$1 AND EXISTS (
        SELECT FROM version_terms l WHERE l.library_id=$1 AND l.version_id=v.id AND l.term_id=ANY($2::uuid[]))
      ORDER BY v.id`, ids);
    const stories = await this.rows<TagReferences['stories'][number]>(`SELECT s.id,s.title,s.revision FROM stories s
      WHERE s.library_id=$1 AND (s.id=ANY($3::uuid[]) OR EXISTS (
        SELECT FROM story_terms l WHERE l.library_id=$1 AND l.story_id=s.id AND l.term_id=ANY($2::uuid[])))
      ORDER BY s.id`, ids, versions.map(version => version.storyId));
    return { stories, versions };
  }

  async analysis(offset: number, groups?: string[]) {
    const items = (await this.list()).filter(tag => !groups || tag.parentId && groups.includes(tag.parentId));
    const page = items.slice(offset, offset + 21);
    const summary = new Map<string | null, { id: string | null; name: string | null; total: number; unused: number; once: number; multiple: number }>();
    for (const tag of items) {
      const row = summary.get(tag.parentId) ?? { id: tag.parentId, name: tag.groupName, total: 0, unused: 0, once: 0, multiple: 0 };
      row.total++;
      row[tag.usageCount === 0 ? 'unused' : tag.usageCount === 1 ? 'once' : 'multiple']++;
      summary.set(tag.parentId, row);
    }
    const result = [];
    for (const tag of page) {
      const alternatives = (await this.search(tag.name, undefined, 0, 6)).filter(match => match.id !== tag.id);
      result.push({ ...tag, alternatives: alternatives.map(({ id, name, groupName, parentId, match, matchedName, usageCount }) =>
        ({ id, name, groupName, parentId, match, matchedName, usageCount })) });
    }
    return { total: items.length, groups: [...summary.values()], items: result };
  }

  async preview(input: TagMerge): Promise<TagMergePreview> {
    const tags = await this.rows<TagDetails>(`SELECT ${tagColumns} FROM (${tagDetails} AND t.id=ANY($2::uuid[])) t`,
      [...input.sources, input.into]);
    const target = required(tags.find(tag => tag.id === input.into));
    const sources = [...input.sources].sort().map(id => required(tags.find(tag => tag.id === id)));
    const synonyms = (await this.distinctNames([target.name, ...target.synonyms, ...sources.flatMap(tag =>
      [...tag.synonyms, ...(input.keepNames ? [tag.name] : [])])])).map(item => item.name).filter(name => name !== target.name);
    const conflicts = (await this.conflicts(target.parentId, synonyms, [...input.sources, input.into])).map(item => item.name);
    const references = await this.references(input.sources);
    const collections = await this.rows<Collection>(`SELECT id,name,filter,revision FROM collections WHERE library_id=$1
      AND ((filter->'criteria'->'tags') ?| $2::text[]
        OR EXISTS (
          SELECT FROM regexp_split_to_table(search_key(filter->'criteria'->>'q'), '[^[:alnum:]]+') word
          JOIN unnest($3::text[]) label ON word<>'' AND strpos(search_key(label),word)>0
        )) ORDER BY id`, [...input.sources, input.into],
      [...tags.flatMap(tag => [tag.name, ...tag.synonyms]), ...synonyms]);
    const impacts = { target, sources, synonyms, conflicts, ...references, collections,
      crossGroup: sources.some(source => source.parentId !== target.parentId) };
    const fingerprint = createHash('sha256').update(JSON.stringify(impacts)).digest('hex');
    return { ...impacts, fingerprint };
  }

  async merge(input: TagMerge, fingerprint: string, allowCrossGroup: boolean) {
    const preview = await this.preview(input);
    if (fingerprint !== preview.fingerprint || preview.conflicts.length || preview.crossGroup && !allowCrossGroup) {
      throw new LibraryError(409, 'REVISION_CONFLICT');
    }
    for (const [table, column] of [['story_terms', 'story_id'], ['version_terms', 'version_id']]) {
      await this.rows(`INSERT INTO ${table} (library_id,${column},term_id,kind)
        SELECT library_id,${column},$3,kind FROM ${table} WHERE library_id=$1 AND term_id=ANY($2::uuid[])
        ON CONFLICT DO NOTHING`, input.sources, input.into);
    }
    await this.rows('UPDATE stories SET revision=revision+1,updated_at=now() WHERE library_id=$1 AND id=ANY($2::uuid[])',
      preview.stories.map(story => story.id));
    await this.rows('UPDATE versions SET revision=revision+1,updated_at=now() WHERE library_id=$1 AND id=ANY($2::uuid[])',
      preview.versions.map(version => version.id));
    for (const collection of preview.collections) {
      const filter = collection.filter;
      if (!filter?.criteria.tags.some(id => input.sources.includes(id))) continue;
      filter.criteria.tags = [...new Set(filter.criteria.tags.map(id => input.sources.includes(id) ? input.into : id))];
      await this.rows('UPDATE collections SET filter=$3,revision=revision+1 WHERE library_id=$1 AND id=$2', collection.id, filter);
    }
    await this.rows('DELETE FROM taxonomy WHERE library_id=$1 AND id=ANY($2::uuid[])', input.sources);
    await this.replaceSynonyms(input.into, preview.synonyms);
    await this.rows('UPDATE taxonomy SET revision=revision+1,updated_at=now() WHERE library_id=$1 AND id=$2', input.into);
  }
}
