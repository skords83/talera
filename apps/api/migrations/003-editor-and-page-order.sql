ALTER TABLE versions ADD COLUMN rich_content boolean NOT NULL DEFAULT false;
ALTER TABLE attachments ADD COLUMN page_position integer CHECK (page_position >= 0);
