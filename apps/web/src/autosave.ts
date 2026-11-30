import { useEffect, useState } from 'react';
import { libraryText as t } from './strings.js';

export function useAutosave<Record extends { revision: number }, Fields>(
  initial: Record,
  toFields: (record: Record) => Fields,
  write: (fields: Fields, revision: number) => Promise<Record>,
  paused: boolean,
) {
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(() => toFields(initial));
  const [immediate, setImmediate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error>();
  const [changed, setChanged] = useState(0);
  const [persisted, setPersisted] = useState(0);
  const dirty = changed !== persisted;

  useEffect(() => {
    if (!dirty || error || saving || paused) return;
    const timer = setTimeout(() => {
      setSaving(true);
      setImmediate(false);
      void write(fields, saved.revision)
        .then(record => { setSaved(record); setPersisted(changed); })
        .catch(error => setError(error instanceof Error ? error : new Error(t.saveError)))
        .finally(() => setSaving(false));
    }, immediate ? 0 : 800);
    return () => clearTimeout(timer);
  }, [dirty, changed, fields, error, saved.revision, saving, immediate, paused, write]);

  return {
    saved, fields, dirty, saving, error,
    change(value: Fields) { setFields(value); setChanged(previous => previous + 1); setError(undefined); },
    save() { setError(undefined); setImmediate(true); },
    replace(record: Record) {
      setSaved(record);
      setFields(toFields(record));
      setPersisted(changed);
      setError(undefined);
    },
  };
}
