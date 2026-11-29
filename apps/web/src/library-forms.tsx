import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { formattedLines, storyFields, sourceFields, versionFields } from '@talera/domain';
import type { Attachment, Citation, Source, SourceFields, StoryFields, VersionFields } from '@talera/domain';
import { api, attachmentUrl } from './library-api.js';
import { libraryText as t, strings } from './strings.js';

export const emptyVersion = versionFields.parse({});
export const emptyStory = { ...storyFields.parse({ title: '—' }), title: '' };
export function emptySource(type: SourceFields['type']) {
  return { ...sourceFields.parse({ type, title: '—' }), title: '' };
}

export const names = {
  version: (version: { title: string }) => version.title || t.unnamed,
  source: (source: Source) => source.title || t.unknown,
};

export function Fields<T extends object>({ value, onChange, fields }: {
  value: T; onChange: (value: T) => void;
  fields: { key: keyof T; label: string; type?: 'text' | 'long' | 'lines' | 'date' | 'url' | 'number'; required?: boolean }[];
}) {
  return fields.map(({ key, label, type = 'text', required }) => {
    const raw = value[key];
    const display = Array.isArray(raw) ? raw.join('\n') : String(raw ?? '');
    const change = (input: string) => onChange({
      ...value, [key]: type === 'lines' ? input.split('\n') : type === 'date' ? input || null
        : type === 'number' ? input ? Number(input) : null : input,
    });
    return <label key={String(key)}>{label}
      {type === 'long' || type === 'lines'
        ? <textarea value={display} rows={type === 'long' ? 4 : 2} maxLength={5000} onChange={e => change(e.target.value)} />
        : <input type={type} value={display} required={required} maxLength={type === 'url' ? 2048 : 300}
          min={type === 'number' ? 1 : undefined} max={type === 'number' ? 86400 : undefined}
          onChange={e => change(e.target.value)} />}
    </label>;
  });
}

export function StoryInput({ value, change }: { value: StoryFields; change: (value: StoryFields) => void }) {
  return <>
    <Fields value={value} onChange={change} fields={[
      { key: 'title', label: t.title, required: true }, { key: 'aliases', label: t.alternate, type: 'lines' },
      { key: 'summary', label: t.summary, type: 'long' }, { key: 'origin', label: t.origin },
      { key: 'cultures', label: t.cultures, type: 'lines' },
    ]} />
    <label>{t.status}<select value={value.status} onChange={e => change({ ...value, status: e.target.value as StoryFields['status'] })}>
      {Object.entries(t.statusNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label className="check"><input type="checkbox" checked={value.favorite}
      onChange={e => change({ ...value, favorite: e.target.checked })} />{t.favorite}</label>
  </>;
}

export function Material({ content }: { content: string }) {
  return <div className="literary">
    {formattedLines(content).map(({ level, parts }, index) => {
      if (!parts.length) return null;
      const Tag = level === 1 ? 'h2' : level === 2 ? 'h3' : level === 3 ? 'h4' : 'p';
      return <Tag key={index}>{parts.map(({ style, text }, part) => style === 'bold'
        ? <strong key={part}>{text}</strong> : style === 'italic' ? <em key={part}>{text}</em> : text)}</Tag>;
    })}
    {!content.trim() && <p>{t.noText}</p>}
  </div>;
}

export function TextEditor({ content, change }: { content: string; change: (content: string) => void }) {
  const editor = useRef<HTMLTextAreaElement>(null);

  function format(marker: string, heading = false) {
    const field = editor.current;
    if (!field) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const line = start === 0 ? 0 : content.lastIndexOf('\n', start - 1) + 1;
    const from = heading ? line : start;
    const suffix = heading ? '' : marker;
    const next = content.slice(0, from) + marker + content.slice(from, end) + suffix + content.slice(end);
    if (next.length > 250000) return;
    change(next);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + marker.length, end + marker.length);
    });
  }

  return <div className="text-editor">
    <p>{t.formatHelp}</p>
    <div className="actions" role="group" aria-label={t.formatting}>
      <button type="button" className="quiet" onClick={() => format('# ', true)}>{t.heading}</button>
      <button type="button" className="quiet" onClick={() => format('**')}>{t.bold}</button>
      <button type="button" className="quiet" onClick={() => format('*')}>{t.italic}</button>
    </div>
    <label>{t.content}<textarea ref={editor} rows={12} maxLength={250000} value={content}
      onChange={e => change(e.target.value)} /></label>
    <details className="preview"><summary>{t.preview}</summary><Material content={content} /></details>
  </div>;
}

function Citations({ value, change, sources }: { value: Citation[]; change: (items: Citation[]) => void; sources: Source[] }) {
  function update(index: number, next: Citation) {
    change(value.map((item, position) => position === index ? next : item));
  }
  const [adding, setAdding] = useState(false);
  const available = sources.filter(source => !value.some(item => item.sourceId === source.id));
  return <fieldset>
    <legend>{t.citations}</legend>
    {!value.length && <p>{t.unknown}</p>}
    {value.map((item, index) => <div className="citation" key={index}>
      <label>{t.chooseSource}<select value={item.sourceId} onChange={e => update(index, { ...item, sourceId: e.target.value })}>
        {sources.filter(source => source.id === item.sourceId || !value.some(citation => citation.sourceId === source.id))
          .map(source => <option key={source.id} value={source.id}>{names.source(source)} · {t.sourceTypes[source.type]}</option>)}
      </select></label>
      <Fields fields={[{ key: 'pages', label: t.pages }, { key: 'detail', label: t.detail, type: 'long' }]}
        value={item} onChange={next => update(index, next)} />
      <button type="button" className="quiet" onClick={() => change(value.filter((_, position) => position !== index))}>{t.removeCitation}</button>
    </div>)}
    {available.length > 0 && value.length < 30 && (adding
      ? <label>{t.addCitation}<select value="" onChange={e => {
        if (e.target.value) {
          change([...value, { sourceId: e.target.value, pages: '', detail: '' }]);
          setAdding(false);
        }
      }}><option value="">{t.chooseSource}</option>
        {available.map(source => <option key={source.id} value={source.id}>{names.source(source)} · {t.sourceTypes[source.type]}</option>)}
      </select></label>
      : <button type="button" className="quiet" onClick={() => setAdding(true)}>{t.addCitation}</button>)}
  </fieldset>;
}

export function VersionInput({ value, change, sources }: { value: VersionFields; change: (value: VersionFields) => void; sources: Source[] }) {
  return <>
    <TextEditor content={value.content} change={content => change({ ...value, content })} />
    <div className="fields">
      <Fields value={value} onChange={change} fields={[
        { key: 'title', label: t.version + ' · ' + t.title }, { key: 'language', label: t.language },
        { key: 'translator', label: t.translator }, { key: 'adapter', label: t.adapter },
        { key: 'origin', label: t.origin }, { key: 'personalDurationSeconds', label: t.duration, type: 'number' },
      ]} />
    </div>
    <Citations value={value.sources} change={sources => change({ ...value, sources })} sources={sources} />
    <label className="check"><input type="checkbox" checked={value.writtenTemplate}
      onChange={e => change({ ...value, writtenTemplate: e.target.checked })} />{t.writtenTemplate}</label>
  </>;
}

export function SourceInput({ value, change, fixed }: { value: SourceFields; change: (value: SourceFields) => void; fixed?: boolean }) {
  return <>
    <label>{t.sourceType}<select disabled={fixed} value={value.type}
      onChange={e => change({ ...value, type: e.target.value as SourceFields['type'] })}>
      {Object.entries(t.sourceTypes).filter(([key]) => fixed || (key === 'book') === (value.type === 'book'))
        .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <Fields value={value} onChange={change} fields={[
      { key: 'title', label: t.title, required: value.type !== 'unknown' }, { key: 'author', label: t.author },
      { key: 'editor', label: t.editor }, { key: 'collector', label: t.collector },
      { key: 'publisher', label: t.publisher }, { key: 'isbn', label: t.isbn }, { key: 'year', label: t.year },
      { key: 'issue', label: t.issue }, { key: 'url', label: t.url, type: 'url' },
      { key: 'accessedAt', label: t.accessedAt, type: 'date' },
    ]} />
  </>;
}

export function Images({ files, endpoint, refresh, disabled, onBusy, cover = false }: {
  files: Attachment[]; endpoint?: string; refresh?: () => Promise<void>; disabled?: boolean; onBusy?: (value: boolean) => void; cover?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function action(work: () => Promise<unknown>) {
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      await work();
      await refresh?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : t.saveError);
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = new FormData(form).get('file');
    if (endpoint && input instanceof File && input.size) {
      void action(async () => { await api(endpoint, 'POST', input); form.reset(); });
    }
  }
  return <section className="originals" aria-label={cover ? t.cover : t.originals}>
    <h2>{cover ? t.cover : t.originals}</h2>
    {!files.length && !cover && <p>{t.noOriginals}</p>}
    {files.map(file => <figure key={file.id}>
      <a href={attachmentUrl(file)} target="_blank" rel="noreferrer"><img src={attachmentUrl(file)} alt={file.name} loading="lazy" /></a>
      <figcaption><a href={attachmentUrl(file, true)}>{t.originalDownload}</a>
        {endpoint && <button type="button" className="quiet" disabled={disabled || busy}
          onClick={() => { if (confirm(t.confirmImage(file.name))) void action(() => api('/attachments/' + file.id, 'DELETE')); }}>{t.removeImage}</button>}
      </figcaption>
    </figure>)}
    {endpoint && (!cover || !files.length) && <form onSubmit={upload}>
      <label>{t.selectFile}<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required disabled={disabled || busy} /></label>
      <small>{t.uploadHelp}</small>
      <button disabled={disabled || busy}>{t.upload}</button>
    </form>}
    {busy && <p role="status">{strings.loading}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function SaveForm({ children, save }: { children: ReactNode; save: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await save(); }
    catch (error) { setError(error instanceof Error ? error.message : t.saveError); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy} className="form-body">{children}<button>{t.save}</button></fieldset>
    {error && <p role="alert">{error}</p>}
  </form>;
}
