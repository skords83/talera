import { useCallback, useEffect, useRef, useState } from 'react';
import { Inbox, Plus, X } from 'lucide-react';
import type { InboxDraft, InboxItem, InboxMatch, InboxPublish, InboxReceipt, InboxSummary, StoryFields, StorySummary } from '@talera/domain';
import { useAutosave } from './autosave.js';
import { ApiError, api, useRemote } from './library-api.js';
import type { Page } from './library-api.js';
import { Citations, Fields, FormSection, Images, ManuscriptEditor, SourceChoices } from './library-forms.js';
import { Classification } from './organization-controls.js';
import { inboxText as i, libraryText as t, strings } from './strings.js';

const listPath = '/inbox';
const inboxPath = (id: string) => listPath + '/' + id;
const storyPath = (story: string, version: string) => '/stories/' + story + '/versions/' + version;
const go = (path: string) => { window.location.hash = path; };
const dateFormat = new Intl.DateTimeFormat('de', { dateStyle: 'medium', timeStyle: 'short' });
const date = (value: string) => <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
const message = (error: unknown) => error instanceof Error ? error.message : t.saveError;

function InboxList({ countChanged }: { countChanged: () => void }) {
  const [offset, setOffset] = useState(0);
  const page = useRemote<Page<InboxSummary>>(listPath + '?offset=' + offset);
  const request = useRef<string>(crypto.randomUUID());
  const busy = useRef(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  async function create() {
    if (busy.current) return;
    busy.current = true;
    setCreating(true);
    setError('');
    try {
      const result = await api<{ id: string }>(listPath, 'POST', { id: request.current });
      countChanged();
      go(inboxPath(result.id));
    } catch (error) {
      setError(message(error));
    } finally {
      busy.current = false;
      setCreating(false);
    }
  }
  return <>
    <div className="section-head page-head"><h2>{i.title}</h2>
      <button disabled={creating} onClick={() => void create()}><Plus aria-hidden="true" />{i.add}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {page.error && <p role="alert">{page.error} <button className="quiet" onClick={page.reload}>{strings.retry}</button></p>}
    {!page.data && !page.error && <p role="status">{strings.loading}</p>}
    {page.data && <>
      {page.data.items.length === 0 && <div className="inbox-empty"><Inbox aria-hidden="true" /><p>{i.empty}</p></div>}
      <ul className="inbox-list">{page.data.items.map(item => {
        const sources = [...item.sourceTitles, item.sourceNote, item.pages && t.pages + ' ' + item.pages].filter(Boolean);
        return <li key={item.id}>
          <a href={'#' + inboxPath(item.id)}>{item.title || i.untitled}</a>
          <p className="metadata">{i[item.origin]} · {i.attachments(item.attachmentCount)} · {item.hasText ? i.textAvailable : i.noText}</p>
          {sources.length > 0 && <p>{sources.join(' · ')}</p>}
          <p className="metadata">{i.created} {date(item.createdAt)} · {i.updated} {date(item.updatedAt)}</p>
        </li>;
      })}</ul>
      <div className="actions">
        {offset > 0 && <button className="quiet" onClick={() => setOffset(Math.max(0, offset - 50))}>{t.back}</button>}
        {page.data.nextOffset !== null && <button className="quiet" onClick={() => setOffset(page.data!.nextOffset!)}>{i.more}</button>}
      </div>
    </>}
  </>;
}

function StoryChoice({ selected, choose }: { selected?: StorySummary; choose: (story: StorySummary) => void }) {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const result = useRemote<Page<StorySummary>>('/catalog/search', JSON.stringify({ offset, filter: { q: query } }));
  return <fieldset>
    <legend>{i.selectStory}</legend>
    <label>{i.searchStory}<input type="search" maxLength={160} value={query}
      onChange={event => { setQuery(event.target.value); setOffset(0); }} /></label>
    {selected && !result.data?.items.some(story => story.id === selected.id) && <p><strong>{selected.title}</strong></p>}
    {result.error && <p role="alert">{result.error} <button className="quiet" onClick={result.reload}>{strings.retry}</button></p>}
    {!result.data && !result.error && <p role="status">{strings.loading}</p>}
    {result.data?.items.length === 0 && <p className="metadata">{i.noStories}</p>}
    <div className="inbox-story-results">
      {result.data?.items.map(story => <label className="check" key={story.id}>
        <input type="radio" name="inbox-target" checked={selected?.id === story.id} onChange={() => choose(story)} />{story.title}
      </label>)}
    </div>
    <div className="actions">
      {offset > 0 && <button className="quiet" onClick={() => setOffset(Math.max(0, offset - 50))}>{t.back}</button>}
      {result.data?.nextOffset != null && <button className="quiet" onClick={() => setOffset(result.data!.nextOffset!)}>{i.moreStories}</button>}
    </div>
  </fieldset>;
}

function Review({ item, publish, busy, close }: {
  item: InboxItem; publish: (input: InboxPublish) => void; busy: boolean; close: () => void;
}) {
  const matches = useRemote<InboxMatch[]>(inboxPath(item.id) + '/duplicates');
  const [mode, setMode] = useState<InboxPublish['mode']>(item.draft.title ? 'story' : 'version');
  const [status, setStatus] = useState<StoryFields['status']>('collected');
  const [selected, setSelected] = useState<StorySummary>();
  return <>
    <div className="section-head"><h3 id="inbox-review-title">{i.review}</h3>
      <button className="quiet icon-button" disabled={busy} aria-label={t.close} onClick={close}><X aria-hidden="true" /></button>
    </div>
    <section className="inbox-matches">
      <h4>{i.duplicate}</h4>
      {matches.error && <p role="alert">{matches.error} <button className="quiet" onClick={matches.reload}>{strings.retry}</button></p>}
      {!matches.data && !matches.error && <p role="status">{strings.loading}</p>}
      {matches.data?.length === 0 && <p className="metadata">{i.noDuplicate}</p>}
      {!!matches.data?.length && <ul>{matches.data.map(match => <li key={match.versionId}>
        <a href={'#' + storyPath(match.storyId, match.versionId)} target="_blank" rel="noopener">{match.title}{match.versionTitle && match.versionTitle !== match.title ? ' · ' + match.versionTitle : ''}</a>
        <p className="metadata">{[match.similarTitle && i.matchTitle, match.sameText && i.matchText,
          match.sameSource && i.matchSource, match.archived && i.archived].filter(Boolean).join(' · ')}</p>
      </li>)}</ul>}
    </section>
    <fieldset disabled={busy}>
      <div className="segmented inbox-modes" role="group" aria-label={i.review}>
        <button className="quiet" aria-pressed={mode === 'story'} onClick={() => setMode('story')}>{i.newStory}</button>
        <button className="quiet" aria-pressed={mode === 'version'} onClick={() => setMode('version')}>{i.addVersion}</button>
      </div>
      {mode === 'story' ? <>
        {!item.draft.title && <p>{i.missingTitle}</p>}
        <label>{t.status}<select value={status} onChange={event => setStatus(event.target.value as StoryFields['status'])}>
          {Object.entries(t.statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </> : <StoryChoice selected={selected} choose={setSelected} />}
      <div className="actions inbox-review-actions">
        <button disabled={busy || !matches.data || (mode === 'story' ? !item.draft.title : !selected)} onClick={() => {
          if (mode === 'story') publish({ mode, status, revision: item.revision });
          else if (selected) publish({ mode, storyId: selected.id, revision: item.revision });
        }}>{busy ? t.saving : i.publish}</button>
      </div>
    </fieldset>
  </>;
}

type Shared = { speed: number; guard: (value: boolean) => void; countChanged: () => void };

function InboxEditor({ initial, speed, guard, countChanged }: Shared & { initial: InboxItem }) {
  const path = inboxPath(initial.id);
  const [fileBusy, setFileBusy] = useState(false);
  const [acting, setActing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [actionError, setActionError] = useState('');
  const active = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const write = useCallback((draft: InboxDraft, revision: number) => api<InboxItem>(path, 'PUT', { draft, revision }), [path]);
  const autosave = useAutosave(initial, item => item.draft, write, fileBusy || acting);
  const { fields, saved, dirty, saving, error } = autosave;
  const locked = fileBusy || acting;
  const unavailable = locked || dirty || saving;
  useEffect(() => { guard(dirty || saving || locked); }, [guard, dirty, saving, locked]);

  function change(value: InboxDraft) {
    guard(true);
    autosave.change(value);
  }

  async function act(work: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setActing(true);
    setActionError('');
    try {
      await work();
    } catch (error) {
      setActionError(message(error));
    } finally {
      active.current = false;
      setActing(false);
    }
  }

  async function refresh() {
    autosave.replace(await api<InboxItem>(path));
  }

  return <>
    <div className="section-head page-head"><h2>{saved.draft.title || (saved.revision === 1 ? i.add : i.untitled)}</h2>
      <button disabled={unavailable} onClick={() => {
        setActionError('');
        setReviewing(true);
        dialog.current?.showModal();
      }}>{i.review}</button>
    </div>
    <div className="inbox-entry-tools actions">
      <p className="metadata">{i[saved.origin]} · {i.updated} {date(saved.updatedAt)}</p>
      <button className="quiet" onClick={() => {
        const originals = document.getElementById('originalseiten');
        originals?.scrollIntoView({ block: 'start' });
        originals?.focus({ preventScroll: true });
      }}>{t.originals}</button>
    </div>
    {error && <div role="alert">{error.message}{' '}
      {error instanceof ApiError && error.code === 'REVISION_CONFLICT'
        ? <button className="quiet" disabled={locked} onClick={() => {
          if (confirm(i.discard)) void act(refresh);
        }}>{i.reload}</button>
        : <button className="quiet" disabled={locked} onClick={autosave.save}>{strings.retry}</button>}
    </div>}
    <div className="version-editor inbox-editor">
      <fieldset className="form-body" disabled={locked}>
        <FormSection title={t.general}>
          <Fields value={fields} onChange={change} fields={[
            { key: 'title', label: i.draftTitle }, { key: 'summary', label: t.summary, type: 'long' },
          ]} />
        </FormSection>
        <ManuscriptEditor content={fields.content} change={content => change({ ...fields, content })} speed={speed} disabled={locked} />
        <FormSection title={t.classification}>
          <Fields value={fields} onChange={change} fields={[{ key: 'origin', label: t.origin }]} />
          <Classification value={fields} change={change} />
        </FormSection>
        <FormSection title={t.source}>
          <Fields value={fields} onChange={change} fields={[
            { key: 'sourceNote', label: i.sourceNote, type: 'long' }, { key: 'pages', label: t.pages },
          ]} />
          <SourceChoices>{sources => <Citations sources={sources} value={fields.sources}
            change={sources => change({ ...fields, sources })} />}</SourceChoices>
        </FormSection>
        <div className="actions">
          <button disabled={!dirty || saving || locked || (error instanceof ApiError && error.code === 'REVISION_CONFLICT')}
            onClick={autosave.save}>{t.save}</button>
          <span className="metadata" role="status">{saving ? t.saving : dirty ? t.pending : t.saved}</span>
        </div>
      </fieldset>
      <Images files={saved.attachments} endpoint={path + '/attachments'} disabled={unavailable} refresh={refresh} onBusy={setFileBusy}
        reorder={ids => api(path + '/attachments/order', 'PUT', { ids, revision: saved.revision })}
        inbox={{
          upload: (file, index) => api(path + '/attachments', 'POST', file, { 'X-Inbox-Revision': String(saved.revision + index) }),
          remove: id => api(path + '/attachments/' + id, 'DELETE', { revision: saved.revision }),
        }} />
    </div>
    {!reviewing && actionError && <p role="alert">{actionError}</p>}
    <button className="quiet destructive inbox-delete" disabled={unavailable} onClick={() => {
      if (confirm(i.confirmRemove)) void act(async () => {
        await api(path, 'DELETE', { revision: saved.revision });
        countChanged();
        guard(false);
        go(listPath);
      });
    }}>{i.remove}</button>
    <dialog ref={dialog} className="inbox-review" aria-labelledby="inbox-review-title"
      onCancel={event => { if (acting) event.preventDefault(); }}
      onClose={() => { setReviewing(false); setActionError(''); }}>
      {reviewing && <Review item={saved} busy={acting} close={() => dialog.current?.close()} publish={input => void act(async () => {
        const receipt = await api<InboxReceipt>(path + '/publish', 'POST', input);
        countChanged();
        guard(false);
        go(storyPath(receipt.storyId, receipt.versionId));
      })} />}
      {reviewing && actionError && <p role="alert">{actionError}</p>}
    </dialog>
  </>;
}

export function InboxView({ id, ...shared }: Shared & { id?: string }) {
  const item = useRemote<InboxItem>(id ? inboxPath(id) : null);
  if (!id) return <InboxList countChanged={shared.countChanged} />;
  if (item.error) return <p role="alert">{item.error} <button className="quiet" onClick={item.reload}>{strings.retry}</button></p>;
  return item.data ? <InboxEditor key={id} initial={item.data} {...shared} /> : <p role="status">{strings.loading}</p>;
}
