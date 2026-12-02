ALTER TABLE taxonomy ADD COLUMN created_at timestamptz;
ALTER TABLE taxonomy ADD COLUMN updated_at timestamptz;
ALTER TABLE taxonomy ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE taxonomy ALTER COLUMN updated_at SET DEFAULT now();

CREATE TABLE tag_synonyms (
  library_id uuid NOT NULL,
  term_id uuid NOT NULL,
  kind text GENERATED ALWAYS AS ('tag'::text) STORED,
  name text NOT NULL CHECK (organization_key(name) <> ''),
  key text GENERATED ALWAYS AS (organization_key(name)) STORED,
  PRIMARY KEY (library_id, term_id, key),
  FOREIGN KEY (library_id, term_id, kind) REFERENCES taxonomy(library_id,id,kind) ON DELETE CASCADE
);

CREATE FUNCTION seed_fairy_tale_type(target uuid) RETURNS void LANGUAGE sql AS $$
  INSERT INTO taxonomy (library_id,kind,standard_key,name)
  VALUES (target,'group','fairy-tale-type','Märchenart') ON CONFLICT DO NOTHING;
$$;

SELECT seed_fairy_tale_type(id) FROM libraries;

CREATE OR REPLACE FUNCTION seed_library_taxonomy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM seed_taxonomy(NEW.id);
  PERFORM seed_fairy_tale_type(NEW.id);
  RETURN NEW;
END
$$;
