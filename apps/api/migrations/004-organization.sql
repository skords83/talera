CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE FUNCTION organization_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN lower(btrim(regexp_replace(normalize(value), '[[:space:]]+', ' ', 'g')));

CREATE FUNCTION search_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN replace(replace(replace(replace(organization_key(value), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss');

CREATE TABLE taxonomy (
  library_id uuid NOT NULL REFERENCES libraries(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('group','tag','origin','culture')),
  name text NOT NULL CHECK (organization_key(name) <> ''),
  parent_id uuid,
  parent_kind text GENERATED ALWAYS AS (CASE kind WHEN 'tag' THEN 'group' WHEN 'origin' THEN 'origin' END) STORED,
  standard_key text,
  unclassified boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (library_id, id),
  UNIQUE (library_id, id, kind),
  UNIQUE (library_id, standard_key),
  CHECK (parent_id IS NULL OR parent_kind IS NOT NULL),
  FOREIGN KEY (library_id, parent_id, parent_kind) REFERENCES taxonomy(library_id,id,kind)
);
CREATE UNIQUE INDEX taxonomy_unique_name ON taxonomy
  (library_id,kind,parent_id,organization_key(name)) NULLS NOT DISTINCT;
CREATE INDEX taxonomy_parent ON taxonomy (library_id,parent_id);

CREATE TABLE story_terms (
  library_id uuid NOT NULL,
  story_id uuid NOT NULL,
  term_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tag','origin','culture')),
  PRIMARY KEY (library_id,story_id,term_id),
  FOREIGN KEY (library_id,story_id) REFERENCES stories(library_id,id) ON DELETE CASCADE,
  FOREIGN KEY (library_id,term_id,kind) REFERENCES taxonomy(library_id,id,kind) ON DELETE CASCADE
);
CREATE INDEX story_terms_by_term ON story_terms (library_id,term_id,story_id);

CREATE TABLE version_terms (
  library_id uuid NOT NULL,
  version_id uuid NOT NULL,
  term_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tag','origin','culture')),
  PRIMARY KEY (library_id,version_id,term_id),
  FOREIGN KEY (library_id,version_id) REFERENCES versions(library_id,id) ON DELETE CASCADE,
  FOREIGN KEY (library_id,term_id,kind) REFERENCES taxonomy(library_id,id,kind) ON DELETE CASCADE
);
CREATE INDEX version_terms_by_term ON version_terms (library_id,term_id,version_id);

CREATE FUNCTION seed_taxonomy(target uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO taxonomy (library_id, kind, standard_key, name)
  SELECT target, 'group', key, name FROM (VALUES
    ('theme','Themen'), ('motif','Motive'), ('character','Figuren'), ('mood','Atmosphäre'),
    ('audience','Zielgruppe'), ('occasion','Anlass'), ('season','Jahreszeit')
  ) AS defaults(key,name);
$$;
SELECT seed_taxonomy(id) FROM libraries;
CREATE FUNCTION seed_library_taxonomy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_taxonomy(NEW.id);
  RETURN NEW;
END
$$;
CREATE TRIGGER seed_library_taxonomy AFTER INSERT ON libraries
FOR EACH ROW EXECUTE FUNCTION seed_library_taxonomy();

INSERT INTO taxonomy (library_id, kind, name, unclassified)
SELECT library_id, kind, name, kind='origin' FROM (
  SELECT library_id, 'origin' AS kind, origin AS name FROM stories
  UNION ALL SELECT library_id, 'origin', origin FROM versions
  UNION ALL SELECT library_id, 'culture', unnest(cultures) FROM stories
) legacy
WHERE organization_key(name) <> ''
ORDER BY name COLLATE "C"
ON CONFLICT DO NOTHING;

INSERT INTO story_terms (library_id, story_id, term_id, kind)
SELECT DISTINCT s.library_id, s.id, t.id, t.kind
FROM stories s JOIN taxonomy t ON t.library_id=s.library_id AND t.parent_id IS NULL AND
  ((t.kind='origin' AND organization_key(t.name)=organization_key(s.origin)) OR
   (t.kind='culture' AND organization_key(t.name)=ANY(ARRAY(SELECT organization_key(name) FROM unnest(s.cultures) name))));

INSERT INTO version_terms (library_id, version_id, term_id, kind)
SELECT v.library_id, v.id, t.id, 'origin'
FROM versions v JOIN taxonomy t ON t.library_id=v.library_id AND t.kind='origin'
  AND t.parent_id IS NULL AND organization_key(t.name)=organization_key(v.origin);

CREATE TABLE collections (
  library_id uuid NOT NULL REFERENCES libraries(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (organization_key(name) <> ''),
  filter jsonb,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (library_id,id)
);
CREATE UNIQUE INDEX collections_unique_name ON collections(library_id,organization_key(name));

CREATE TABLE collection_stories (
  library_id uuid NOT NULL,
  collection_id uuid NOT NULL,
  story_id uuid NOT NULL,
  position integer NOT NULL,
  PRIMARY KEY (library_id,collection_id,story_id),
  FOREIGN KEY (library_id,collection_id) REFERENCES collections(library_id,id) ON DELETE CASCADE,
  FOREIGN KEY (library_id,story_id) REFERENCES stories(library_id,id) ON DELETE CASCADE
);
CREATE INDEX collection_stories_by_story ON collection_stories(library_id,story_id,collection_id);

CREATE FUNCTION story_search_text(title text, aliases text[], summary text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN search_key(title || ' ' || array_to_string(aliases, ' ') || ' ' || summary);

ALTER TABLE stories ADD COLUMN search_text text GENERATED ALWAYS AS
  (story_search_text(title,aliases,summary)) STORED;
ALTER TABLE versions ADD COLUMN search_text text GENERATED ALWAYS AS
  (search_key(title || ' ' || plain_text)) STORED;
ALTER TABLE sources ADD COLUMN search_text text GENERATED ALWAYS AS
  (search_key(title || ' ' || author || ' ' || editor || ' ' || collector || ' ' || publisher || ' ' || isbn || ' ' || issue || ' ' || url || ' ' || year)) STORED;
ALTER TABLE taxonomy ADD COLUMN search_text text GENERATED ALWAYS AS (search_key(name)) STORED;
CREATE INDEX stories_search_german ON stories USING gin(to_tsvector('pg_catalog.german', search_text));
CREATE INDEX versions_search_german ON versions USING gin(to_tsvector('pg_catalog.german', search_text));
CREATE INDEX stories_search_trgm ON stories USING gin(search_text public.gin_trgm_ops);
CREATE INDEX versions_search_trgm ON versions USING gin(search_text public.gin_trgm_ops);
CREATE INDEX sources_search_trgm ON sources USING gin(search_text public.gin_trgm_ops);
CREATE INDEX taxonomy_search_trgm ON taxonomy USING gin(search_text public.gin_trgm_ops);
CREATE INDEX stories_catalog ON stories (library_id,(archived_at IS NOT NULL),lower(title),id);
