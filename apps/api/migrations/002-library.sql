CREATE TABLE stories (
  library_id uuid NOT NULL REFERENCES libraries(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  aliases text[] NOT NULL,
  summary text NOT NULL,
  origin text NOT NULL,
  cultures text[] NOT NULL,
  status text NOT NULL CHECK (status IN ('collected', 'planned', 'repertoire')),
  favorite boolean NOT NULL,
  preferred_version_id uuid NOT NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (library_id, id)
);

CREATE TABLE versions (
  library_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  story_id uuid NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  plain_text text NOT NULL,
  language text NOT NULL,
  translator text NOT NULL,
  adapter text NOT NULL,
  origin text NOT NULL,
  written_template boolean NOT NULL,
  word_count integer NOT NULL CHECK (word_count >= 0),
  personal_duration_seconds integer CHECK (personal_duration_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (library_id, id),
  UNIQUE (library_id, story_id, id),
  FOREIGN KEY (library_id, story_id) REFERENCES stories(library_id, id) ON DELETE CASCADE
);

ALTER TABLE stories ADD CONSTRAINT story_preferred_version
  FOREIGN KEY (library_id, id, preferred_version_id)
  REFERENCES versions(library_id, story_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE sources (
  library_id uuid NOT NULL REFERENCES libraries(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('book', 'web', 'journal', 'other', 'unknown')),
  title text NOT NULL CHECK (type = 'unknown' OR length(btrim(title)) > 0),
  author text NOT NULL,
  editor text NOT NULL,
  collector text NOT NULL,
  publisher text NOT NULL,
  isbn text NOT NULL,
  year text NOT NULL,
  url text NOT NULL,
  accessed_at date,
  issue text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (library_id, id)
);

CREATE TABLE version_sources (
  library_id uuid NOT NULL,
  version_id uuid NOT NULL,
  source_id uuid NOT NULL,
  pages text NOT NULL,
  citation_detail text NOT NULL,
  position integer NOT NULL,
  PRIMARY KEY (library_id, version_id, source_id),
  FOREIGN KEY (library_id, version_id) REFERENCES versions(library_id, id) ON DELETE CASCADE,
  FOREIGN KEY (library_id, source_id) REFERENCES sources(library_id, id) ON DELETE NO ACTION
);
CREATE INDEX version_sources_by_source ON version_sources (library_id, source_id);
CREATE INDEX stories_by_title ON stories (library_id, title, id);
CREATE INDEX sources_by_title ON sources (library_id, title, id);

CREATE TABLE attachments (
  library_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  version_id uuid,
  source_id uuid,
  original_name text NOT NULL,
  mime text NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  size integer NOT NULL CHECK (size BETWEEN 1 AND 8388608),
  sha256 text NOT NULL CHECK (length(sha256) = 64),
  original bytea NOT NULL CHECK (octet_length(original) = size),
  preview bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (library_id, id),
  UNIQUE (library_id, source_id),
  CHECK (num_nonnulls(version_id, source_id) = 1),
  FOREIGN KEY (library_id, version_id) REFERENCES versions(library_id, id) ON DELETE CASCADE,
  FOREIGN KEY (library_id, source_id) REFERENCES sources(library_id, id) ON DELETE CASCADE
);
CREATE INDEX attachments_by_version ON attachments (library_id, version_id);

CREATE TABLE library_reading_preferences (
  library_id uuid PRIMARY KEY REFERENCES libraries(id) ON DELETE CASCADE,
  reading_speed integer NOT NULL CHECK (reading_speed BETWEEN 30 AND 1000)
);
