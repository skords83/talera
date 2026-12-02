import { savedFilter } from '@talera/domain';
import type { CatalogFilter, Collection, CollectionInput, TagDetails, TagMatch, Term, TermInput } from '@talera/domain';
import { expectRevision, LibraryError, required } from './library.js';

import { TagService, tagColumns, tagDetails, termColumns } from './tags.js';
import type { Rows } from './tags.js';
const collectionColumns = 'id, name, filter, revision';

export class OrganizationService {
  readonly tags = new TagService((sql, ...values) => this.rows(sql, ...values));

  constructor(private readonly rows: Rows) {}

  terms() {
    return this.rows<Term>(`SELECT ${termColumns}, ARRAY(SELECT a.name FROM tag_synonyms a
      WHERE a.library_id=$1 AND a.term_id=taxonomy.id ORDER BY a.key) AS synonyms
      FROM taxonomy WHERE library_id=$1 ORDER BY lower(name),id`);
  }

  async termPage(offset: number, kind?: Term['kind'], q?: string, parentId?: string, groupIds?: string[]): Promise<(Term | TagDetails | TagMatch)[]> {
    const groups = parentId ? [parentId] : groupIds;
    if (kind === 'tag' || groupIds) {
      return q ? this.tags.search(q, groups, offset) : this.rows<TagDetails>(`SELECT ${tagColumns}
        FROM (${tagDetails} AND ($3::uuid[] IS NULL OR t.parent_id=ANY($3))) t
        ORDER BY lower(name),id LIMIT 21 OFFSET $2`, offset, groups ?? null);
    }
    const terms = (start: number, limit: number) => this.rows<Term>(`SELECT ${termColumns} FROM taxonomy WHERE library_id=$1
      AND ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR strpos(search_text,search_key($3))>0)
      AND kind<>'tag' AND ($4::uuid IS NULL OR parent_id=$4)
      ORDER BY lower(name),id LIMIT $5 OFFSET $6`, kind ?? null, q || null, parentId ?? null, limit, start);
    if (kind) return terms(offset, 21);
    const tags = q ? await this.tags.search(q, groups, offset) : await this.rows<TagDetails>(`SELECT ${tagColumns}
      FROM (${tagDetails} AND ($3::uuid[] IS NULL OR t.parent_id=ANY($3))) t ORDER BY lower(name),id LIMIT 21 OFFSET $2`, offset, groups ?? null);
    if (tags.length === 21) return tags;
    const tagCount = tags.length || offset === 0 ? offset + tags.length : await this.tags.count(q, groups);
    return [...tags, ...await terms(Math.max(0, offset - tagCount), 21 - tags.length)];
  }

  collectionPage(offset: number) {
    return this.rows<Collection>(`SELECT ${collectionColumns} FROM collections WHERE library_id=$1
      ORDER BY lower(name),id LIMIT 21 OFFSET $2`, offset);
  }

  async term(id: string) {
    return required((await this.rows<Term>(`SELECT ${termColumns} FROM taxonomy WHERE library_id=$1 AND id=$2`, id))[0]);
  }

  async saveTerm(input: TermInput, id?: string) {
    if (id) {
      const current = await this.term(id);
      expectRevision(current.revision, input.revision ?? 0);
      if (current.kind !== input.kind) throw new LibraryError(400, 'INVALID_INPUT');
    }
    if (input.parentId) {
      const parent = await this.term(input.parentId);
      if (parent.kind !== (input.kind === 'tag' ? 'group' : 'origin')) throw new LibraryError(400, 'INVALID_INPUT');
      if (id && input.kind === 'origin') {
        const [cycle] = await this.rows(`WITH RECURSIVE ancestors AS (
          SELECT id,parent_id FROM taxonomy WHERE library_id=$1 AND id=$2
          UNION ALL SELECT t.id,t.parent_id FROM ancestors a JOIN taxonomy t ON t.library_id=$1 AND t.id=a.parent_id
        ) SELECT id FROM ancestors WHERE id=$3`, input.parentId, id);
        if (cycle) throw new LibraryError(409, 'ORIGIN_CYCLE');
      }
    }
    let synonyms: string[] | undefined;
    if (input.kind === 'tag') {
      const current = id ? (await this.rows<{ name: string }>(
        'SELECT name FROM tag_synonyms WHERE library_id=$1 AND term_id=$2 ORDER BY key', id)).map(item => item.name) : [];
      const names = input.synonyms ?? current;
      const distinct = await this.tags.distinctNames([input.name, ...names]);
      if (distinct.length !== names.length + 1) throw new LibraryError(409, 'DUPLICATE_NAME');
      const conflicts = await this.tags.conflicts(input.parentId, [input.name, ...names], id ? [id] : []);
      if (conflicts.length) throw new LibraryError(409, 'DUPLICATE_NAME');
      synonyms = names;
    } else {
      const [duplicate] = await this.rows(`SELECT id FROM taxonomy WHERE library_id=$1 AND kind=$2 AND
        parent_id IS NOT DISTINCT FROM $3::uuid AND organization_key(name)=organization_key($4)
        AND id IS DISTINCT FROM $5::uuid`, input.kind, input.parentId, input.name, id ?? null);
      if (duplicate) throw new LibraryError(409, 'DUPLICATE_NAME');
    }
    const [term] = id
      ? await this.rows<Term>(`UPDATE taxonomy SET name=$3,parent_id=$4,unclassified=false,revision=revision+1,updated_at=now()
        WHERE library_id=$1 AND id=$2 RETURNING ${termColumns}`, id, input.name, input.parentId)
      : await this.rows<Term>(`INSERT INTO taxonomy (library_id,kind,name,parent_id) VALUES ($1,$2,$3,$4)
        RETURNING ${termColumns}`, input.kind, input.name, input.parentId);
    const saved = required(term);
    if (synonyms !== undefined) await this.tags.replaceSynonyms(saved.id, synonyms);
    return synonyms === undefined ? saved : { ...saved, synonyms };
  }

  async deleteTerm(id: string, revision: number) {
    const term = await this.term(id);
    expectRevision(term.revision, revision);
    if (term.standardKey || (await this.rows('SELECT id FROM taxonomy WHERE library_id=$1 AND parent_id=$2 LIMIT 1', id)).length) {
      throw new LibraryError(409, 'TERM_HAS_CHILDREN');
    }
    await this.bumpTermOwners(id);
    await this.rows('DELETE FROM taxonomy WHERE library_id=$1 AND id=$2', id);
  }

  private async bumpTermOwners(id: string) {
    await this.rows(`UPDATE stories s SET revision=revision+1,updated_at=now() WHERE s.library_id=$1 AND
      (EXISTS (SELECT 1 FROM story_terms l WHERE l.library_id=$1 AND l.story_id=s.id AND l.term_id=$2) OR
       EXISTS (SELECT 1 FROM version_terms l JOIN versions v ON v.library_id=l.library_id AND v.id=l.version_id
         WHERE l.library_id=$1 AND v.story_id=s.id AND l.term_id=$2))`, id);
    await this.rows(`UPDATE versions v SET revision=revision+1,updated_at=now() WHERE v.library_id=$1 AND
      EXISTS (SELECT 1 FROM version_terms l WHERE l.library_id=$1 AND l.version_id=v.id AND l.term_id=$2)`, id);
  }

  async linkTerms(owner: 'story' | 'version', ownerId: string, kind: 'origin' | 'culture' | 'tag', ids: string[] | undefined, legacy?: string[]) {
    if (ids === undefined && legacy === undefined) return;
    const table = owner === 'story' ? 'story_terms' : 'version_terms';
    const column = owner === 'story' ? 'story_id' : 'version_id';
    if (ids === undefined) {
      await this.rows(`INSERT INTO taxonomy (library_id,kind,name,unclassified)
        SELECT $1,$2,name,$2='origin' FROM unnest($3::text[]) name WHERE organization_key(name)<>''
        ON CONFLICT DO NOTHING`, kind, legacy);
    } else {
      const [count] = await this.rows<{ n: number }>(
        'SELECT count(*)::int AS n FROM taxonomy WHERE library_id=$1 AND kind=$2 AND id=ANY($3::uuid[])', kind, ids);
      if (count.n !== ids.length) throw new LibraryError(400, 'INVALID_TERM');
    }
    await this.rows(`DELETE FROM ${table} WHERE library_id=$1 AND ${column}=$2 AND kind=$3`, ownerId, kind);
    await this.rows(`INSERT INTO ${table} (library_id,${column},term_id,kind)
      SELECT $1,$2,id,kind FROM taxonomy WHERE library_id=$1 AND kind=$3 AND
      (id=ANY($4::uuid[]) OR ($4 IS NULL AND parent_id IS NULL AND
        organization_key(name)=ANY(ARRAY(SELECT organization_key(v) FROM unnest($5::text[]) v))))`,
    ownerId, kind, ids ?? null, legacy ?? []);
  }

  sourceChoices() {
    return this.rows<{ id: string; label: string }>(
      "SELECT id,coalesce(nullif(title,''), 'Unbekannte Quelle') AS label FROM sources WHERE library_id=$1 ORDER BY lower(title),id");
  }

  collections() {
    return this.rows<Collection>(`SELECT ${collectionColumns} FROM collections WHERE library_id=$1 ORDER BY lower(name),id`);
  }

  async collection(id: string) {
    return required((await this.rows<Collection>(`SELECT ${collectionColumns} FROM collections WHERE library_id=$1 AND id=$2`, id))[0]);
  }

  async saveCollection(input: CollectionInput, id?: string) {
    const current = id ? await this.collection(id) : undefined;
    if (current) {
      expectRevision(current.revision, input.revision ?? 0);
      if (Boolean(current.filter) !== Boolean(input.filter)) throw new LibraryError(400, 'INVALID_INPUT');
    }
    if (input.filter) {
      const criteria = input.filter.criteria;
      for (const [kind, ids] of [['origin', criteria.origins], ['culture', criteria.cultures], ['tag', criteria.tags]] as const) {
        const [count] = await this.rows<{ n: number }>(
          'SELECT count(*)::int AS n FROM taxonomy WHERE library_id=$1 AND kind=$2 AND id=ANY($3::uuid[])', kind, ids);
        if (count.n !== ids.length) throw new LibraryError(400, 'INVALID_TERM');
      }
      const [count] = await this.rows<{ n: number }>(
        'SELECT count(*)::int AS n FROM sources WHERE library_id=$1 AND id=ANY($2::uuid[])', criteria.sources);
      if (count.n !== criteria.sources.length) throw new LibraryError(400, 'INVALID_SOURCE');
    }
    if (input.filter?.criteria.collections.length) {
      const members = await this.rows<Collection>(`SELECT ${collectionColumns} FROM collections WHERE library_id=$1 AND id=ANY($2::uuid[])`,
        input.filter.criteria.collections);
      if (members.length !== input.filter.criteria.collections.length || members.some(member => member.filter)) {
        throw new LibraryError(400, 'INVALID_COLLECTION_FILTER');
      }
    }
    const [duplicate] = await this.rows(`SELECT id FROM collections WHERE library_id=$1
      AND organization_key(name)=organization_key($2) AND id IS DISTINCT FROM $3::uuid`, input.name, id ?? null);
    if (duplicate) throw new LibraryError(409, 'DUPLICATE_NAME');
    const [collection] = id
      ? await this.rows<Collection>(`UPDATE collections SET name=$3,filter=$4,revision=revision+1
        WHERE library_id=$1 AND id=$2 RETURNING ${collectionColumns}`, id, input.name, input.filter)
      : await this.rows<Collection>(`INSERT INTO collections (library_id,name,filter) VALUES ($1,$2,$3)
        RETURNING ${collectionColumns}`, input.name, input.filter);
    return required(collection);
  }

  async deleteCollection(id: string, revision: number) {
    expectRevision((await this.collection(id)).revision, revision);
    await this.rows('DELETE FROM collections WHERE library_id=$1 AND id=$2', id);
  }

  storyCollections(storyId: string) {
    return this.rows<{ id: string }>('SELECT collection_id AS id FROM collection_stories WHERE library_id=$1 AND story_id=$2', storyId);
  }

  async setMembership(collectionId: string, storyId: string, included: boolean) {
    if ((await this.collection(collectionId)).filter) throw new LibraryError(400, 'DYNAMIC_COLLECTION');
    required((await this.rows('SELECT id FROM stories WHERE library_id=$1 AND id=$2', storyId))[0]);
    if (included) {
      await this.rows(`INSERT INTO collection_stories (library_id,collection_id,story_id,position)
        SELECT $1,$2,$3,coalesce(max(position)+1,0) FROM collection_stories WHERE library_id=$1 AND collection_id=$2
        ON CONFLICT DO NOTHING`, collectionId, storyId);
    } else {
      await this.rows('DELETE FROM collection_stories WHERE library_id=$1 AND collection_id=$2 AND story_id=$3', collectionId, storyId);
    }
  }
}

export const parseSavedFilter = (value: unknown) => savedFilter.parse(value).criteria;

export function termIds(owner: 'story' | 'version', alias: 's' | 'v') {
  const links = `${owner}_terms l WHERE l.library_id=${alias}.library_id AND l.${owner}_id=${alias}.id`;
  return (['origin', 'culture', 'tag'] as const).map(kind =>
    `ARRAY(SELECT term_id FROM ${links} AND l.kind='${kind}' ORDER BY term_id) AS "${kind}Ids"`).join(', ');
}

export function searchTerms(q: string) {
  return [...new Set(q.normalize().toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])];
}

export function catalogQuery(filter: CatalogFilter, selected: Collection | undefined, collections: Collection[], duration: string, sort: CatalogFilter, reservedParameters: number) {
  const values: unknown[] = [];
  const parameter = (value: unknown) => '$' + (values.push(value) + reservedParameters);
  const ctes: string[] = [];
  let searchNumber = 0;
  const manualMembership = (ids: string[]) => `EXISTS (SELECT 1 FROM collection_stories c
    WHERE c.library_id=$1 AND c.story_id=s.id AND c.collection_id=ANY(${parameter(ids)}::uuid[]))`;
  const links = (type: 'origin' | 'culture' | 'tag', selection: string) => `(
    SELECT term_id FROM story_terms WHERE library_id=$1 AND story_id=s.id AND kind='${type}'
    UNION ALL SELECT l.term_id FROM version_terms l JOIN versions f ON f.library_id=l.library_id AND f.id=l.version_id
      WHERE l.library_id=$1 AND f.story_id=s.id AND l.kind='${type}'
    )${selection}`;
  const origins = (ids: string[]) => {
    const name = 'origin_tree_' + ctes.length;
    ctes.push(`${name}(id) AS (
      SELECT id FROM taxonomy WHERE library_id=$1 AND kind='origin' AND id=ANY(${parameter(ids)}::uuid[])
      UNION SELECT t.id FROM taxonomy t JOIN ${name} p ON t.parent_id=p.id WHERE t.library_id=$1 AND t.kind='origin'
    )`);
    return name;
  };
  const cited = `FROM versions f JOIN version_sources vs ON vs.library_id=f.library_id AND vs.version_id=f.id
    JOIN sources sr ON sr.library_id=vs.library_id AND sr.id=vs.source_id WHERE f.library_id=$1 AND f.story_id=s.id`;

  function criteria(input: CatalogFilter, allowDynamic: boolean) {
    const conditions: string[] = [];
    const searches = searchTerms(input.q).map(word => {
      const name = 'search_' + searchNumber++;
      const matchingTerms = name + '_terms';
      const queryKey = `search_key(${parameter(word)}::text)`;
      const pattern = `'%' || ${queryKey} || '%'`;
      const textMatch = `(search_text LIKE ${pattern}
        OR to_tsvector('pg_catalog.german',search_text) @@ plainto_tsquery('pg_catalog.german',${queryKey}))`;
      ctes.push(`${matchingTerms}(id,kind) AS (
        SELECT id,kind FROM taxonomy WHERE library_id=$1 AND search_text LIKE ${pattern}
        UNION SELECT term_id,'tag' FROM tag_synonyms WHERE library_id=$1 AND search_key(name) LIKE ${pattern}
        UNION SELECT t.id,t.kind FROM taxonomy t JOIN ${matchingTerms} a ON t.parent_id=a.id
          WHERE t.library_id=$1 AND a.kind='origin' AND t.kind='origin'
      )`, `${name}(story_id,version_id) AS MATERIALIZED (
        SELECT id,NULL::uuid FROM stories WHERE library_id=$1 AND ${textMatch}
        UNION ALL SELECT story_id,id FROM versions WHERE library_id=$1 AND ${textMatch}
        UNION ALL SELECT f.story_id,f.id FROM sources sr JOIN version_sources l ON l.library_id=sr.library_id AND l.source_id=sr.id
          JOIN versions f ON f.library_id=l.library_id AND f.id=l.version_id WHERE sr.library_id=$1 AND sr.search_text LIKE ${pattern}
        UNION ALL SELECT l.story_id,NULL::uuid FROM ${matchingTerms} t JOIN story_terms l ON l.library_id=$1 AND l.term_id=t.id
        UNION ALL SELECT f.story_id,f.id FROM ${matchingTerms} t JOIN version_terms l ON l.library_id=$1 AND l.term_id=t.id
          JOIN versions f ON f.library_id=l.library_id AND f.id=l.version_id
      )`);
      conditions.push(`s.id IN (SELECT story_id FROM ${name})`);
      return name;
    });
    for (const word of searchTerms(input.titleQuery ?? '')) {
      const match = parameter(word);
      conditions.push(`(EXISTS (SELECT 1 FROM unnest(array_append(s.aliases,s.title)) title
        WHERE strpos(search_key(title),search_key(${match}))>0)
        OR EXISTS (SELECT 1 FROM versions f WHERE f.library_id=$1 AND f.story_id=s.id
          AND strpos(search_key(f.title),search_key(${match}))>0))`);
    }
    const textWords = searchTerms(input.textQuery ?? '');
    if (textWords.length) {
      const matches = textWords.map(word => `strpos(search_key(f.plain_text),search_key(${parameter(word)}))>0`);
      conditions.push(`EXISTS (SELECT 1 FROM versions f WHERE f.library_id=$1 AND f.story_id=s.id AND ${matches.join(' AND ')})`);
    }
    if (input.statuses.length) conditions.push(`s.status=ANY(${parameter(input.statuses)}::text[])`);
    if (input.favorite) conditions.push('s.favorite');
    if (input.origins.length) conditions.push(`EXISTS (SELECT 1 FROM ${links('origin', ' l')} JOIN ${origins(input.origins)} o ON o.id=l.term_id)`);
    if (input.cultures.length) conditions.push(`EXISTS (SELECT 1 FROM ${links('culture', ' l')} WHERE l.term_id=ANY(${parameter(input.cultures)}::uuid[]))`);
    if (input.tags.length) {
      const selectedTags = parameter(input.tags);
      const available = links('tag', ' assigned');
      conditions.push(`NOT EXISTS (
        SELECT 1 FROM unnest(${selectedTags}::uuid[]) wanted(id)
        LEFT JOIN taxonomy t ON t.library_id=$1 AND t.id=wanted.id AND t.kind='tag'
        LEFT JOIN taxonomy g ON g.library_id=$1 AND g.id=t.parent_id
        WHERE t.id IS NULL OR NOT EXISTS (
          SELECT 1 FROM ${available} JOIN taxonomy a ON a.library_id=$1 AND a.id=assigned.term_id
          WHERE (${input.themesAll ? "(g.standard_key='theme' AND a.id=t.id) OR (g.standard_key IS DISTINCT FROM 'theme' AND a.parent_id IS NOT DISTINCT FROM t.parent_id)" : 'a.parent_id IS NOT DISTINCT FROM t.parent_id'})
          AND a.id=ANY(${selectedTags}::uuid[])
        )
      )`);
    }
    const source = [];
    if (input.sources.length) source.push(`EXISTS (SELECT 1 ${cited} AND sr.id=ANY(${parameter(input.sources)}::uuid[]))`);
    if (input.unknownSource) source.push(`EXISTS (SELECT 1 FROM versions f WHERE f.library_id=$1 AND f.story_id=s.id AND
      (NOT EXISTS (SELECT 1 FROM version_sources vs WHERE vs.library_id=$1 AND vs.version_id=f.id) OR
       EXISTS (SELECT 1 FROM version_sources vs JOIN sources sr ON sr.library_id=vs.library_id AND sr.id=vs.source_id
         WHERE vs.library_id=$1 AND vs.version_id=f.id AND sr.type='unknown')))`);
    if (source.length) conditions.push('(' + source.join(' OR ') + ')');
    const bounds = [];
    if (input.minDuration !== undefined) bounds.push(`${duration}>=${parameter(input.minDuration)}::int`);
    if (input.maxDuration !== undefined) bounds.push(`${duration}<=${parameter(input.maxDuration)}::int`);
    if (bounds.length || input.unknownDuration) {
      const range = bounds.length ? ['(' + bounds.join(' AND ') + ')'] : [];
      if (input.unknownDuration) range.push(`${duration} IS NULL`);
      conditions.push('(' + range.join(' OR ') + ')');
    }
    if (input.collections.length) {
      const dynamic = allowDynamic ? collections.filter(c => c.filter && input.collections.includes(c.id)) : [];
      const alternatives = [manualMembership(input.collections), ...dynamic.map(c => criteria(parseSavedFilter(c.filter), false).condition)];
      conditions.push('(' + alternatives.join(' OR ') + ')');
    }
    return { condition: conditions.length ? '(' + conditions.join(' AND ') + ')' : 'true', searches };
  }

  const primary = criteria(filter, true);
  const secondary = selected?.filter ? criteria(parseSavedFilter(selected.filter), false) : undefined;
  const condition = primary.condition + (selected ? ' AND ' + (secondary?.condition ?? manualMembership([selected.id])) : '');
  const matches = [...primary.searches, ...secondary?.searches ?? []];
  const matchingVersions = matches.length ? `(SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'title',f.title)
    ORDER BY f.created_at,f.id),'[]'::jsonb) FROM versions f WHERE f.library_id=$1 AND f.story_id=s.id
    AND f.id<>s.preferred_version_id AND f.id IN (${matches.map(name => 'SELECT version_id FROM ' + name + ' WHERE story_id=s.id').join(' UNION ALL ')}))`
    : "'[]'::jsonb";
  const sorts = {
    title: 'lower(s.title)',
    origin: `(SELECT min(lower(t.name)) FROM ${links('origin', ' l')}
      JOIN taxonomy t ON t.library_id=$1 AND t.id=l.term_id)`,
    duration,
    created: 's.created_at',
    updated: 's.updated_at',
  };
  return { ctes, values, condition, matchingVersions, sortValue: sorts[sort.sort], direction: sort.descending ? 'DESC' : 'ASC' };
}
