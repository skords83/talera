import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { storyFields, sourceFields, versionFields } from '@talera/domain';
import type { Attachment, Citation, Source, SourceFields, StoryFields, VersionFields } from '@talera/domain';
import { Classification } from './organization-controls.js';
import { allSources, api, attachmentUrl } from './library-api.js';
import { ArrowDown, ArrowUp, FileText, Plus, Star, Upload, X } from 'lucide-react';
import { libraryText as t, inboxText as i, strings } from './strings.js';

const TextEditor = lazy(() => import('./text-editor.js').then(module => ({ default: module.TextEditor })));

export const emptyVersion = versionFields.parse({});
export const emptyStory = { ...storyFields.parse({ title: '—' }), title: '' };
export function emptySource(type: SourceFields['type']) {
  return { ...sourceFields.parse({ type, title: '—' }), title: '' };
}

export const names = {
  version: (version: { title: string }, fallback: string) => version.title || fallback,
  source: (source: Source) => source.title || t.unknown,
};

export function Fields<T extends object>({ value, onChange, fields }: {
  value: T; onChange: (value: T) => void;
  fields: { key: keyof T; label: string; type?: 'text' | 'long' | 'date' | 'url' | 'number'; required?: boolean }[];
}) {
  return fields.map(({ key, label, type = 'text', required }) => {
    const raw = value[key];
    const display = String(raw ?? '');
    const change = (input: string) => onChange({
      ...value, [key]: type === 'date' ? input || null
        : type === 'number' ? input ? Number(input) : null : input,
    });
    return <label key={String(key)}>{label}
      {type === 'long'
        ? <textarea value={display} rows={4} maxLength={5000} onChange={e => change(e.target.value)} />
        : <input type={type} value={display} required={required} maxLength={type === 'url' ? 2048 : 300}
          min={type === 'number' ? 1 : undefined} max={type === 'number' ? 86400 : undefined}
          onChange={e => change(e.target.value)} />}
    </label>;
  });
}

function Entries({ label, value, change }: { label: string; value: string[]; change: (items: string[]) => void }) {
  const id = useId();
  return <fieldset className="entries">
    <legend>{label}</legend>
    {value.map((entry, index) => <div className="entry" key={index}>
      <input aria-label={label + ' ' + (index + 1)} id={id + index} value={entry} maxLength={300}
        onChange={event => change(value.map((item, position) => index === position ? event.target.value : item))} />
      <button type="button" className="quiet icon-button" aria-label={t.removeEntry(entry)}
        onClick={() => change(value.filter((_, position) => position !== index))}><X aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="quiet" disabled={value.length >= 30} onClick={() => {
      change([...value, '']);
      requestAnimationFrame(() => document.getElementById(id + value.length)?.focus());
    }}><Plus aria-hidden="true" />{t.addEntry}</button>
  </fieldset>;
}

export function Favorite({ active, change, disabled, label = t.favorite }: {
  active: boolean; change: () => void; disabled?: boolean; label?: string;
}) {
  return <button type="button" className="quiet icon-button favorite" aria-label={label} title={t.favorite}
    aria-pressed={active} onClick={change} disabled={disabled}><Star aria-hidden="true" /></button>;
}

export function FormSection({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return <section className="form-section" id={id}><h3>{title}</h3>{children}</section>;
}

export function StoryInput({ value, change }: { value: StoryFields; change: (value: StoryFields) => void }) {
  return <>
    <FormSection id="grundinformationen" title={t.general}>
      <div className="fields">
        <Fields value={value} onChange={change} fields={[{ key: 'title', label: t.title, required: true }]} />
        <div className="status-field"><label>{t.status}<select value={value.status} onChange={e => change({ ...value, status: e.target.value as StoryFields['status'] })}>
          {Object.entries(t.statusNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <Favorite active={value.favorite} change={() => change({ ...value, favorite: !value.favorite })} /></div>
      </div>
      <Entries label={t.alternate} value={value.aliases} change={aliases => change({ ...value, aliases })} />
      <Fields value={value} onChange={change} fields={[{ key: 'summary', label: t.summary, type: 'long' }]} />
    </FormSection>
    <FormSection id="einordnung" title={t.classification}>
      <Classification value={value} change={change} />
    </FormSection>
  </>;
}

export function Citations({ value, change, sources }: { value: Citation[]; change: (items: Citation[]) => void; sources: Source[] }) {
  function update(index: number, next: Citation) {
    change(value.map((item, position) => position === index ? next : item));
  }
  const [adding, setAdding] = useState(false);
  const available = sources.filter(source => !value.some(item => item.sourceId === source.id));
  return <fieldset id="quellenangaben" tabIndex={-1}>
    <legend>{t.citations}</legend>
    {!value.length && <p>{t.unknown}</p>}
    {value.map((item, index) => <div className="citation" key={index}>
      <label>{t.chooseSource}<select value={item.sourceId} onChange={e => update(index, { ...item, sourceId: e.target.value })}>
        {!sources.some(source => source.id === item.sourceId) && <option value={item.sourceId}>{t.errors.INVALID_SOURCE}</option>}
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

export function VersionInput({ value, change, sources, speed, disabled, showSummary = false }: {
  value: VersionFields; change: (value: VersionFields) => void; sources: Source[]; speed: number; disabled?: boolean; showSummary?: boolean;
}) {
  const duration = value.personalDurationSeconds ?? 0;
  const minutes = Math.floor(duration / 60);
  const seconds = duration % 60;
  function setDuration(next: number) {
    change({ ...value, personalDurationSeconds: Math.min(next, 86400) || null });
  }
  return <>
    <FormSection id="fassung" title={t.edition}>
      <div className="fields">
        <Fields value={value} onChange={change} fields={[
          { key: 'title', label: t.version + ' · ' + t.title }, { key: 'language', label: t.language },
          { key: 'translator', label: t.translator }, { key: 'adapter', label: t.adapter },
        ]} />
        <fieldset className="duration-field">
          <legend>{t.duration}</legend>
          <label>{t.minutesLabel}<input type="number" min={0} max={1440} value={minutes || ''}
            onChange={event => setDuration(Math.max(0, Math.trunc(event.target.valueAsNumber || 0)) * 60 + seconds)} /></label>
          <label>{t.secondsLabel}<input type="number" min={0} max={59} value={seconds || ''}
            onChange={event => setDuration(minutes * 60 + Math.max(0, Math.min(59, Math.trunc(event.target.valueAsNumber || 0))))} /></label>
        </fieldset>
      </div>
      {showSummary && <Fields value={value} onChange={change} fields={[{ key: 'summary', label: t.summary, type: 'long' }]} />}
      <Classification value={value} change={change} />
      <Citations value={value.sources} change={sources => change({ ...value, sources })} sources={sources} />
      <label className="check"><input type="checkbox" checked={value.writtenTemplate}
        onChange={e => change({ ...value, writtenTemplate: e.target.checked })} />{t.writtenTemplate}</label>
    </FormSection>
    <ManuscriptEditor content={value.content} change={content => change({ ...value, content })} speed={speed} disabled={disabled} />
  </>;
}

export function ManuscriptEditor(props: {
  content: VersionFields['content']; change: (content: VersionFields['content']) => void; speed: number; disabled?: boolean;
}) {
  return <FormSection id="maerchentext" title={t.content}>
    <Suspense fallback={<p className="editor-loading" role="status">{strings.loading}</p>}>
      <TextEditor {...props} />
    </Suspense>
  </FormSection>;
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

export function Images({ files, endpoint, refresh, disabled, onBusy, cover = false, reorder, inbox }: {
  files: Attachment[]; endpoint?: string; refresh?: () => Promise<void>; disabled?: boolean;
  inbox?: { upload: (file: File, index: number) => Promise<unknown>; remove: (id: string) => Promise<unknown> };
  onBusy?: (value: boolean) => void; cover?: boolean; reorder?: (ids: string[]) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Attachment>();
  const [dragging, setDragging] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  async function action(work: () => Promise<unknown>) {
    if (busyRef.current || disabled) return;
    busyRef.current = true;
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      await work();
      await refresh?.();
    } catch (error) {
      setError(error instanceof Error ? error.message : t.saveError);
      try { await refresh?.(); } catch { /* Keep the original error visible. */ }
    } finally {
      busyRef.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }
  function upload(inputs: File[]) {
    if (!endpoint || !inputs.length) return;
    void action(async () => {
      for (const [index, input] of (cover ? inputs.slice(0, 1) : inputs).entries()) {
        try {
          await (inbox ? inbox.upload(input, index) : api(endpoint, 'POST', input));
        } catch (error) {
          if (!inbox || !(error instanceof Error)) throw error;
          throw new Error(i.fileError(input.name, error.message));
        }
      }
    });
  }
  function move(index: number, offset: number) {
    if (!reorder) return;
    const ids = files.map(file => file.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    void action(() => reorder(ids));
  }
  return <section className={'originals' + (cover ? ' cover-panel' : '')} id={cover ? undefined : 'originalseiten'} tabIndex={inbox ? -1 : undefined} aria-label={cover ? t.cover : t.originals}>
    <h3>{cover ? t.cover : t.originals}</h3>
    {!files.length && !cover && <p className="metadata">{t.noOriginals}</p>}
    {!!files.length && <div className="page-grid">{files.map((file, index) => <figure key={file.id}>
      {file.mime === 'application/pdf' ? <div className="pdf-preview"><FileText aria-hidden="true" /> PDF</div>
        : <button type="button" className="page-preview" aria-label={t.enlarge(file.name)} onClick={() => {
        setPreview(file);
        dialog.current?.showModal();
      }}><img src={attachmentUrl(file)} alt={file.name} loading="lazy" /></button>}
      <figcaption>
        <span>{file.name}</span>
        <a href={attachmentUrl(file, true)}>{t.originalDownload}</a>
        {endpoint && <div className="actions">
          {reorder && <>
            <button type="button" className="quiet icon-button" aria-label={t.moveUp} title={t.moveUp}
              disabled={disabled || busy || index === 0} onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></button>
            <button type="button" className="quiet icon-button" aria-label={t.moveDown} title={t.moveDown}
              disabled={disabled || busy || index === files.length - 1} onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></button>
          </>}
          <button type="button" className="quiet icon-button" aria-label={inbox || file.mime === 'application/pdf' ? i.removeFile : t.removeImage} title={inbox || file.mime === 'application/pdf' ? i.removeFile : t.removeImage} disabled={disabled || busy}
            onClick={() => { if (confirm(t.confirmImage(file.name))) void action(() => inbox ? inbox.remove(file.id) : api('/attachments/' + file.id, 'DELETE')); }}><X aria-hidden="true" /></button>
        </div>}
      </figcaption>
    </figure>)}</div>}
    {endpoint && (!cover || !files.length) && <form className="drop-zone" data-dragging={dragging} onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      upload(new FormData(form).getAll('file').filter((item): item is File => item instanceof File && !!item.size));
      form.reset();
    }} onDragOver={event => { event.preventDefault(); if (!disabled && !busy) setDragging(true); }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={event => { event.preventDefault(); setDragging(false); if (!disabled && !busy) upload(Array.from(event.dataTransfer.files)); }}>
      <div className="upload-caption"><Upload aria-hidden="true" />{inbox ? i.dropFiles : t.dropImages}</div>
      <label>{inbox ? i.selectFile : t.selectFile}<input name="file" type="file" accept={'image/jpeg,image/png,image/webp' + (inbox ? ',application/pdf' : '')} required multiple={!cover} disabled={disabled || busy} /></label>
      {inbox && <label className="camera-input">{i.camera}<input type="file" accept="image/*" capture="environment" disabled={disabled || busy}
        onChange={event => {
          upload(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }} /></label>}
      <small>{inbox ? i.uploadHelp : t.uploadHelp}</small>
      <button disabled={disabled || busy}>{inbox ? i.upload : cover ? t.upload : t.uploadPages}</button>
    </form>}
    <dialog className="image-dialog" ref={dialog} aria-label={preview?.name} onClose={() => setPreview(undefined)}>
      <button type="button" className="quiet icon-button" aria-label={t.close} onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
      {preview && <img src={attachmentUrl(preview)} alt={preview.name} />}
    </dialog>
    {busy && <p role="status">{strings.loading}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function SaveForm({ children, save, cancel }: { children: ReactNode; save: () => Promise<void>; cancel: string }) {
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
    <fieldset disabled={busy} className="form-body">{children}</fieldset>
    <div className="form-actions">
      {error && <p role="alert">{error}</p>}
      <div className="actions"><a className="button quiet" href={'#' + cancel} aria-disabled={busy} onClick={event => { if (busy) event.preventDefault(); }}>{t.cancel}</a>
        <button disabled={busy}>{busy ? t.saving : t.save}</button></div>
    </div>
  </form>;
}

export function SourceChoices({ children }: { children: (sources: Source[]) => ReactNode }) {
  const [sources, setSources] = useState<Source[]>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    allSources().then(items => { if (current) setSources(items); }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [attempt]);
  if (sources) return children(sources);
  if (error) return <><p role="alert">{t.loadError}</p><button type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>{strings.retry}</button></>;
  return <p role="status">{strings.loading}</p>;
}
