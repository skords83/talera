CREATE TABLE inbox_items (
  library_id uuid NOT NULL REFERENCES libraries(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  origin text NOT NULL CHECK (origin IN ('manual', 'mcp')),
  draft jsonb,
  request_hash text NOT NULL,
  receipt jsonb,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (library_id, id),
  CHECK (draft IS NULL OR receipt IS NULL)
);
CREATE INDEX inbox_active ON inbox_items (library_id, user_id, updated_at DESC, id) WHERE draft IS NOT NULL;

ALTER TABLE attachments
  ADD COLUMN inbox_id uuid,
  ADD FOREIGN KEY (library_id, inbox_id) REFERENCES inbox_items(library_id, id) ON DELETE CASCADE;
CREATE INDEX attachments_by_inbox ON attachments (library_id, inbox_id) WHERE inbox_id IS NOT NULL;

-- Broaden the existing constraints without rewriting any stored values.
ALTER TABLE attachments
  DROP CONSTRAINT attachments_check1,
  DROP CONSTRAINT attachments_mime_check,
  ADD CHECK (num_nonnulls(version_id, source_id, inbox_id) = 1),
  ADD CHECK ((mime IN ('image/jpeg', 'image/png', 'image/webp') AND octet_length(preview) > 0)
    OR (mime = 'application/pdf' AND source_id IS NULL AND octet_length(preview) = 0));

ALTER TABLE versions ADD COLUMN summary text NOT NULL DEFAULT '';
