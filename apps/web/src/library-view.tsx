import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultReadingSpeed, storyFields, sourceFields, versionFields } from '@talera/domain';
import type { Library, Source, SourceDetail, Story, StorySummary, Version } from '@talera/domain';
import { allSources, api, attachmentUrl, useRemote } from './library-api.js';
import type { Page } from './library-api.js';
import { emptySource, emptyStory, emptyVersion, Favorite, Images, names, SaveForm, SourceInput, StoryInput, VersionInput } from './library-forms.js';
import { libraryText as t, strings } from './strings.js';

import { Archive, BookOpen, BookOpenText, LibraryBig, ChevronLeft, ChevronRight, Ellipsis, FileText,
  LayoutGrid, List, LogOut, Menu, Plus, Settings as SettingsIcon, Star, UserRound, X } from 'lucide-react';
import { Material } from './material.js';

const storyPath = (id: string) => '/stories/' + id;
const versionPath = (storyId: string, id: string) => storyPath(storyId) + '/versions/' + id;
const sourcePath = (id: string) => '/sources/' + id;
const go = (path: string) => { window.location.hash = path; };
const Link = ({ to, children, className }: { to: string; children: ReactNode; className?: string }) =>
  <a className={className} href={'#' + to}>{children}</a>;

function CreateLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="button primary"><Plus aria-hidden="true" />{children}</Link>;
}

function useLayout(key: string) {
  const [layout, setLayout] = useState(localStorage.getItem(key) === 'list' ? 'list' : 'cards');
  return [layout, (value: string) => { setLayout(value); localStorage.setItem(key, value); }] as const;
}

function LayoutSwitch({ layout, setLayout }: { layout: string; setLayout: (value: string) => void }) {
  return <div className="segmented" role="group" aria-label={t.view}>
    <button className="quiet" aria-pressed={layout === 'cards'} onClick={() => setLayout('cards')}><LayoutGrid aria-hidden="true" />{t.cards}</button>
    <button className="quiet" aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List aria-hidden="true" />{t.list}</button>
  </div>;
}
type Guard = (value: boolean) => void;

function Remote<T>({ result, children }: { result: ReturnType<typeof useRemote<T>>; children: (data: T) => ReactNode }) {
  if (result.error) return <><p role="alert">{result.error}</p><button onClick={result.reload}>{strings.retry}</button></>;
  if (result.data === undefined) return <p role="status">{strings.loading}</p>;
  return children(result.data);
}

function Catalog<T extends { id: string }>({ endpoint, layout, empty, render }: {
  endpoint: string; layout: string; empty: ReactNode; render: (item: T) => ReactNode;
}) {
  const first = useRemote<Page<T>>(endpoint);
  const [extra, setExtra] = useState<Page<T>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function more(offset: number) {
    setBusy(true);
    setError('');
    try {
      const next = await api<Page<T>>(endpoint + (endpoint.includes('?') ? '&' : '?') + 'offset=' + offset);
      setExtra({ items: [...extra?.items ?? [], ...next.items], nextOffset: next.nextOffset });
    } catch {
      setError(t.loadError);
    } finally {
      setBusy(false);
    }
  }
  return <Remote result={first}>{page => {
    const items = [...page.items, ...extra?.items ?? []];
    const next = (extra ?? page).nextOffset;
    return <>
      {!items.length ? <div className="empty">{empty}</div> : <ul className={'catalog ' + layout}>
        {items.map(item => <li key={item.id}>{render(item)}</li>)}
      </ul>}
      {error && <p role="alert">{error}</p>}
      {next !== null && <button disabled={busy} onClick={() => void more(next)}>{busy ? strings.loading : t.more}</button>}
    </>;
  }}</Remote>;
}

function Stories({ archived }: { archived: boolean }) {
  const [layout, setLayout] = useLayout('talera-layout');
  return <>
    <div className="section-head page-head"><h2>{archived ? t.archive : t.all}</h2>
      <div className="actions">
        <LayoutSwitch layout={layout} setLayout={setLayout} />
        {!archived && <CreateLink to="/new-story">{t.newStory}</CreateLink>}
      </div>
    </div>
    <Catalog<StorySummary> endpoint={'/stories?archived=' + archived} layout={layout + ' story-catalog'} empty={<>
      <BookOpen aria-hidden="true" /><h3>{t.onlyTitle}</h3>
      <p>{archived ? t.archiveEmpty : t.storyEmpty}</p>
    </>} render={story => <>
      <div className="card-kicker"><span className="status-chip">{t.statusNames[story.status]}</span>
        {story.favorite && <Star className="star-mark" role="img" aria-label={t.favorite} />}</div>
      <h3><Link to={storyPath(story.id)}>{story.title}</Link></h3>
      {(story.origin || story.cultures.length > 0) && <p className="metadata">{[story.origin, ...story.cultures].filter(Boolean).join(' · ')}</p>}
      {story.summary && <p className="excerpt">{story.summary}</p>}
      <p className="metadata card-footer">{story.versionCount} {story.versionCount === 1 ? t.version : t.versions}{story.durationSeconds !== null && ' · ' + t.minutes(story.durationSeconds)}</p>
    </>} />
  </>;
}

function BookCover({ source }: { source: Source }) {
  return source.cover
    ? <img className="book-cover" src={attachmentUrl(source.cover)} alt={t.cover} loading="lazy" />
    : <div className="book-cover cover-placeholder" aria-hidden="true"><BookOpen /><span>{source.title}</span></div>;
}

function Sources({ books }: { books: boolean }) {
  const [layout, setLayout] = useLayout(books ? 'talera-book-layout' : 'talera-source-layout');
  const create = <CreateLink to={books ? '/new-book' : '/new-source'}>{books ? t.newBook : t.newSource}</CreateLink>;
  return <>
    <div className="section-head page-head"><h2>{books ? t.books : t.sources}</h2>
      <div className="actions"><LayoutSwitch layout={layout} setLayout={setLayout} />{create}</div></div>
    <Catalog<Source> endpoint={'/sources?books=' + books} layout={layout + (books ? ' book-catalog' : '')}
      empty={<><BookOpen aria-hidden="true" /><h3>{books ? t.noBooks : t.noSources}</h3></>} render={source => <>
      {books && <BookCover source={source} />}
      <div className="book-info">
        <h3><Link to={sourcePath(source.id)}>{names.source(source)}</Link></h3>
        <p className="metadata">{[source.author || source.editor, source.year, !books && t.sourceTypes[source.type]].filter(Boolean).join(' · ')}</p>
        <p className="metadata card-footer">{t.storyCount(source.storyCount)}</p>
      </div>
    </>} />
  </>;
}

function FormNavigation({ story = false, version = false }: { story?: boolean; version?: boolean }) {
  const sections = [...(story ? [['grundinformationen', t.general], ['einordnung', t.classification]] : []),
    ...(version ? [['fassung', t.edition], ['maerchentext', t.content]] : [])];
  return <div className="form-nav actions" role="group" aria-label={t.formSections}>{sections.map(([id, label]) =>
    <button className="quiet" type="button" key={id} onClick={() => {
      const section = document.getElementById(id);
      section?.scrollIntoView({ block: 'start' });
      section?.querySelector<HTMLElement>('input, [contenteditable]')?.focus({ preventScroll: true });
    }}>{label}</button>)}</div>;
}

function StoryForm({ story, guard, speed }: { story?: Story; guard: Guard; speed: number }) {
  const [fields, setFields] = useState(story ? storyFields.strip().parse(story) : emptyStory);
  const [version, setVersion] = useState(emptyVersion);
  return <>
    <h2>{story ? t.edit + ' · ' + story.title : t.newStory}</h2>
    <SaveForm cancel={story ? storyPath(story.id) : "/"} save={async () => {
      const input = { ...fields, aliases: fields.aliases.filter(value => value.trim()), cultures: fields.cultures.filter(value => value.trim()) };
      const saved = story
        ? await api<Story>(storyPath(story.id), 'PUT', { story: input, revision: story.revision, preferredVersionId: story.preferredVersionId, archived: Boolean(story.archivedAt) })
        : await api<Story>('/stories', 'POST', { story: input, version });
      guard(false);
      go(storyPath(saved.id));
    }}>
      <FormNavigation story version={!story} />
      <StoryInput value={fields} change={value => { guard(true); setFields(value); }} />
      {!story && <><SourceChoices>{sources =>
        <VersionInput value={version} speed={speed} change={value => { guard(true); setVersion(value); }} sources={sources} />}
      </SourceChoices></>}
    </SaveForm>
  </>;
}

function SourceChoices({ children }: { children: (sources: Source[]) => ReactNode }) {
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

function useAction() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try { await work(); }
    catch (error) { setError(error instanceof Error ? error.message : t.saveError); }
    finally { setBusy(false); }
  }
  return { run, busy, error: error && <p role="alert">{error}</p> };
}

function StoryDetail({ initial, selected, guard }: { initial: Story; selected?: string; guard: Guard }) {
  const [story, setStory] = useState(initial);
  const [fileBusy, setFileBusy] = useState(false);
  const action = useAction();
  const active = selected ?? story.preferredVersionId;
  const summary = story.versions.find(version => version.id === active);
  const path = storyPath(story.id);
  const activePath = versionPath(story.id, active);
  const disabled = action.busy || fileBusy;
  useEffect(() => { guard(disabled); }, [disabled, guard]);
  async function update(preferredVersionId: string, archived: boolean, favorite = story.favorite) {
    setStory(await api<Story>(path, 'PUT', { story: { ...storyFields.strip().parse(story), favorite }, revision: story.revision, preferredVersionId, archived }));
  }
  return <>
    <section className="story-head" aria-label={t.overview}>
      <div className="card-kicker"><span className="status-chip">{t.statusNames[story.status]}</span>
        {story.archivedAt && <span className="metadata">{t.archive}</span>}</div>
      <div className="title-row"><h2>{story.title}</h2>
        <Favorite active={story.favorite} disabled={disabled} change={() => void action.run(() => update(story.preferredVersionId, Boolean(story.archivedAt), !story.favorite))} />
      </div>
      <p className="metadata">{[story.origin, ...story.cultures, summary && t.words(summary.wordCount),
        summary?.durationSeconds != null && t.minutes(summary.durationSeconds),
        story.versionCount + ' ' + (story.versionCount === 1 ? t.version : t.versions)].filter(Boolean).join(' · ')}</p>
      {story.aliases.length > 0 && <p className="metadata">{story.aliases.join(' · ')}</p>}
      {story.summary && <p className="story-summary">{story.summary}</p>}
      <div className="actions">
        <Link className="button primary" to={activePath + '/read'}><BookOpen aria-hidden="true" />{t.read}</Link>
        <Link className="button quiet" to={path + '/edit'}>{t.edit}</Link>
        <details className="action-menu"><summary className="button quiet icon-button" aria-label={t.moreActions} title={t.moreActions}><Ellipsis aria-hidden="true" /></summary>
          <div className="menu-panel">
            <button className="quiet" disabled={disabled} onClick={event => {
              event.currentTarget.closest('details')?.removeAttribute('open');
              void action.run(() => update(story.preferredVersionId, !story.archivedAt));
            }}>{story.archivedAt ? t.restoreStory : t.archiveStory}</button>
            <button className="quiet destructive" disabled={disabled} onClick={() => {
              if (confirm(t.confirmDelete(story.title))) void action.run(async () => {
                await api(path, 'DELETE', { revision: story.revision });
                guard(false);
                go(story.archivedAt ? '/archive' : '/');
              });
            }}>{t.delete}</button>
          </div>
        </details>
      </div>
    </section>
    {action.error}
    <section className="version-index" aria-label={t.versions}>
      <div className="section-head"><h3>{t.versions}</h3><Link to={path + '/new-version'}>{t.newVersion}</Link></div>
      <ul className="version-links">
        {story.versions.map(version => <li key={version.id}><a aria-current={active === version.id ? 'page' : undefined}
          href={'#' + versionPath(story.id, version.id)}>{names.version(version, story.title)}{version.id === story.preferredVersionId && ' · ' + t.preferred}</a></li>)}
      </ul>
    </section>
    <VersionDetail key={active} story={story} id={active} preferred={active === story.preferredVersionId}
      disabled={action.busy} onFileBusy={setFileBusy}
      refreshStory={async () => setStory(await api<Story>(path))}
      makePreferred={() => void action.run(() => update(active, Boolean(story.archivedAt)))} />
  </>;
}

function VersionDetail({ story, id, preferred, makePreferred, disabled, onFileBusy, refreshStory }: {
  story: Story; id: string; preferred: boolean; makePreferred: () => void; disabled: boolean;
  onFileBusy: (busy: boolean) => void; refreshStory: () => Promise<void>;
}) {
  const path = versionPath(story.id, id);
  const result = useRemote<Version>(path);
  const [updated, setUpdated] = useState<Version>();
  return <Remote result={result}>{initial => {
    const version = updated ?? initial;
    return <section className="version-detail" aria-label={t.version}>
      <div className="section-head">{version.title && version.title !== story.title && <h3>{version.title}</h3>}
        <div className="actions">
          <Link to={path + '/edit'}>{t.edit + ' · ' + t.version}</Link>
          {!preferred && <button className="quiet" disabled={disabled} onClick={makePreferred}>{t.makePreferred}</button>}
        </div>
      </div>
      <p className="metadata">{[version.language, version.origin, version.translator && t.translator + ' · ' + version.translator,
        version.adapter && t.adapter + ' · ' + version.adapter].filter(Boolean).join(' · ')}</p>
      <div className="manuscript">
        <div>
          <section className="citation-panel" aria-label={t.citations}><h4>{t.citations}</h4>
            {!version.sources.length ? <p>{t.unknown}</p> : <SourceChoices>{sources => <ul>{version.sources.map(citation => {
              const source = sources.find(item => item.id === citation.sourceId);
              return <li key={citation.sourceId}>
                <Link to={sourcePath(citation.sourceId)}>{source ? names.source(source) : t.source}</Link>
                {citation.pages && ' · ' + t.pages + ' ' + citation.pages}
                {citation.detail && <p>{citation.detail}</p>}
              </li>;
            })}</ul>}</SourceChoices>}
            <Link to={path + '/edit?bereich=fassung'}>{t.assignSource}</Link>
          </section>
          <Material content={version.content} />
        </div>
        <Images files={version.attachments} endpoint={path + '/attachments'} disabled={disabled} onBusy={onFileBusy}
          reorder={ids => api(path + '/attachments/order', 'PUT', { ids, revision: version.revision })}
          refresh={async () => { setUpdated(await api<Version>(path)); await refreshStory(); }} />
      </div>
    </section>;
  }}</Remote>;
}

function VersionNew({ storyId, guard, speed }: { storyId: string; guard: Guard; speed: number }) {
  const [fields, setFields] = useState(emptyVersion);
  return <>
    <h2>{t.newVersion}</h2>
    <SaveForm cancel={storyPath(storyId)} save={async () => {
      const version = await api<Version>(storyPath(storyId) + '/versions', 'POST', fields);
      guard(false);
      go(versionPath(storyId, version.id) + '/edit');
    }}>
      <FormNavigation version />
      <SourceChoices>{sources => <VersionInput value={fields} speed={speed} change={value => { guard(true); setFields(value); }} sources={sources} />}</SourceChoices>
    </SaveForm>
  </>;
}

function VersionEdit({ initial, storyId, storyTitle, guard, speed, jump }: {
  initial: Version; storyId: string; storyTitle: string; guard: Guard; speed: number; jump: boolean;
}) {
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(() => versionFields.strip().parse(initial));
  const [immediate, setImmediate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [error, setError] = useState('');
  const [changed, setChanged] = useState(0);
  const [persisted, setPersisted] = useState(0);
  const dirty = changed !== persisted;
  const path = versionPath(storyId, initial.id);
  const action = useAction();

  useEffect(() => {
    if (!dirty || error || saving) return;
    const timer = setTimeout(() => {
      setSaving(true);
      setImmediate(false);
      void api<Version>(path, 'PUT', { version: fields, revision: saved.revision })
        .then(version => { setSaved(version); setPersisted(changed); })
        .catch(error => setError(error instanceof Error ? error.message : t.saveError))
        .finally(() => setSaving(false));
    }, immediate ? 0 : 800);
    return () => clearTimeout(timer);
  }, [dirty, changed, fields, error, path, saved.revision, saving, immediate]);

  useEffect(() => { guard(dirty || saving || fileBusy); }, [guard, dirty, saving, fileBusy]);

  function change(value: typeof fields) {
    guard(true);
    setFields(value);
    setChanged(previous => previous + 1);
    setError('');
  }

  return <>
    <div className="section-head"><h2>{t.edit} · {names.version(saved, storyTitle)}</h2>
    </div>
    {error && <div role="alert">{error} <button className="quiet" onClick={() => setError('')}>{strings.retry}</button></div>}
    <div className="version-editor">
      <fieldset className="form-body" disabled={fileBusy || action.busy}>
        <FormNavigation version />
        <SourceChoices>{sources => <>
          <VersionInput value={fields} speed={speed} change={change} sources={sources} disabled={fileBusy || action.busy} />
          {jump && <FocusSection />}
        </>}</SourceChoices>
        <div className="form-actions actions">
          <Link className="button quiet" to={path}>{dirty ? t.cancel : t.close}</Link>
          <button type="button" disabled={!dirty || saving || fileBusy} onClick={() => {
            setError(''); setImmediate(true);
          }}>{t.save}</button>
          <span className="metadata" role="status">{saving ? t.saving : dirty ? t.pending : t.saved}</span>
        </div>
      </fieldset>
      <Images files={saved.attachments} endpoint={path + '/attachments'} disabled={dirty || saving || action.busy} onBusy={setFileBusy}
        reorder={ids => api(path + '/attachments/order', 'PUT', { ids, revision: saved.revision })}
        refresh={async () => {
          const version = await api<Version>(path);
          setSaved(version);
          setFields(versionFields.strip().parse(version));
        }} />
    </div>
    <button className="quiet destructive" disabled={dirty || saving || fileBusy || action.busy} onClick={() => {
      if (confirm(t.confirmDelete(names.version(saved, storyTitle)))) void action.run(async () => {
        await api(path, 'DELETE', { revision: saved.revision });
        guard(false);
        go(storyPath(storyId));
      });
    }}>{t.delete}</button>
    {action.error}
  </>;
}

function SourceForm({ source, book, guard }: { source?: Source; book?: boolean; guard: Guard }) {
  const [fields, setFields] = useState(source ? sourceFields.strip().parse(source) : emptySource(book ? 'book' : 'other'));
  return <>
    <h2>{source ? t.edit + ' · ' + names.source(source) : book ? t.newBook : t.newSource}</h2>
    <SaveForm cancel={source ? sourcePath(source.id) : book ? '/books' : '/sources'} save={async () => {
      const saved = source
        ? await api<Source>(sourcePath(source.id), 'PUT', { source: fields, revision: source.revision })
        : await api<Source>('/sources', 'POST', fields);
      guard(false);
      go(sourcePath(saved.id));
    }}>
      <div className="form-section fields"><SourceInput value={fields} change={value => { guard(true); setFields(value); }} fixed={Boolean(source)} /></div>
    </SaveForm>
  </>;
}

function SourceDisplay({ initial }: { initial: SourceDetail }) {
  const [source, setSource] = useState(initial);
  const path = sourcePath(source.id);
  const action = useAction();
  const book = source.type === 'book';
  const metadata = [
    [t.author, source.author], [t.editor, source.editor], [t.collector, source.collector], [t.publisher, source.publisher],
    [t.isbn, source.isbn], [t.year, source.year], [t.issue, source.issue], [t.accessedAt, source.accessedAt],
  ];
  return <>
    <p className="metadata">{t.sourceTypes[source.type]}</p>
    <h2>{names.source(source)}</h2>
    <div className="source-details">
      <div className="form-section">
        <dl>{metadata.filter(([, value]) => Boolean(value)).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          {source.url && <div><dt>{t.url}</dt><dd><a href={source.url} target="_blank" rel="noreferrer">{source.url}</a></dd></div>}
        </dl>
        <div className="actions"><Link to={path + '/edit'}>{t.edit}</Link>
          <button className="quiet destructive" disabled={action.busy} onClick={() => {
            if (confirm(t.confirmDelete(names.source(source)))) void action.run(async () => {
              await api(path, 'DELETE', { revision: source.revision });
              go(book ? '/books' : '/sources');
            });
          }}>{t.delete}</button>
        </div>
        {action.error}
        <h3 className="linked-stories">{t.linkedStories}</h3>
        {source.stories.length ? <ul>{source.stories.map(story =>
          <li key={story.id}><Link to={storyPath(story.id)}>{story.title}</Link>{story.archivedAt && ' · ' + t.archive}</li>)}</ul>
          : <p>{t.noLinkedStories}</p>}
      </div>
      {book && <Images cover files={source.cover ? [source.cover] : []} endpoint={path + '/cover'} disabled={action.busy}
        refresh={async () => { setSource(await api<SourceDetail>(path)); }} />}
    </div>
  </>;
}

function WithStory({ id, edit, selected, guard, speed }: { id: string; edit?: boolean; selected?: string; guard: Guard; speed: number }) {
  const result = useRemote<Story>(storyPath(id));
  return <Remote result={result}>{story => edit ? <StoryForm story={story} guard={guard} speed={speed} /> : <StoryDetail initial={story} selected={selected} guard={guard} />}</Remote>;
}

function FocusSection() {
  useEffect(() => {
    const section = document.getElementById('quellenangaben');
    section?.scrollIntoView({ block: 'start' });
    section?.focus({ preventScroll: true });
  }, []);
  return null;
}

function WithVersion({ storyId, id, guard, speed, jump }: { storyId: string; id: string; guard: Guard; speed: number; jump: boolean }) {
  const result = useRemote<Version>(versionPath(storyId, id));
  const story = useRemote<Story>(storyPath(storyId));
  return <Remote result={story}>{story =>
    <Remote result={result}>{version => <VersionEdit initial={version} storyId={storyId} storyTitle={story.title}
      guard={guard} speed={speed} jump={jump} />}</Remote>}</Remote>;
}

function useTheme() {
  const [theme, setTheme] = useState(localStorage.getItem('talera-theme') ?? 'auto');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('talera-theme', theme);
  }, [theme]);
  return [theme, setTheme] as const;
}

function Theme({ value, change, reader }: { value: string; change: (value: string) => void; reader?: boolean }) {
  return <label>{t.theme}<select value={value} onChange={event => change(event.target.value)}>
    <option value="auto">{t.auto}</option><option value="light">{t.light}</option><option value="dark">{t.dark}</option>
    {reader && <option value="sepia">{t.sepia}</option>}
  </select></label>;
}

function Settings({ theme, change, onSpeed }: { theme: string; change: (value: string) => void; onSpeed: (speed: number) => void }) {
  const result = useRemote<{ speed: number }>('/reading-preferences');
  const [speed, setSpeed] = useState<number>();
  const action = useAction();
  return <><h2>{t.settings}</h2><div className="settings-panel"><Theme value={theme} change={change} />
    <Remote result={result}>{preferences => <form onSubmit={event => {
      event.preventDefault();
      void action.run(async () => { const saved = await api<{ speed: number }>('/reading-preferences', 'PUT', { speed: speed ?? preferences.speed }); onSpeed(saved.speed); result.reload(); });
    }}>
      <label>{t.readingSpeed}<input type="number" required min={30} max={1000}
        value={speed ?? preferences.speed} onChange={event => setSpeed(event.target.valueAsNumber || undefined)} /></label>
      <button disabled={action.busy}>{t.save}</button>
    </form>}</Remote>
    {action.error}</div>
  </>;
}

function Reader({ storyId, id, theme }: { storyId: string; id: string; theme: string }) {
  const path = versionPath(storyId, id);
  const result = useRemote<Version>(path);
  const story = useRemote<Story>(storyPath(storyId));
  const [color, setColor] = useState(theme);
  const [size, setSize] = useState('normal');
  const [line, setLine] = useState('normal');
  const [width, setWidth] = useState('normal');
  const action = useAction();
  return <main className="reader" tabIndex={-1} data-theme={color} data-size={size} data-line={line} data-width={width}>
    <div className="reader-tools">
      <Link to={path}>{t.back}</Link>
      <details><summary>{t.readingControls}</summary>
        <div className="fields">
          <Theme value={color} change={setColor} reader />
          {([[t.size, size, setSize], [t.lineHeight, line, setLine], [t.width, width, setWidth]] as const).map(([label, value, setter]) =>
            <label key={label}>{label}<select value={value} onChange={e => setter(e.target.value)}>
              <option value="small">{t.smaller}</option><option value="normal">{t.normal}</option><option value="large">{t.larger}</option>
            </select></label>)}
          {document.fullscreenEnabled && <button className="quiet" onClick={() => void action.run(() =>
            document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>{t.fullscreen}</button>}
          {action.error}
        </div>
      </details>
    </div>
    <Remote result={story}>{story => <article>
      <h1>{story.title}</h1>
      <Remote result={result}>{version => <>
        {version.title && <p className="metadata">{version.title}</p>}
        <Material content={version.content} />
      </>}</Remote>
    </article>}</Remote>
  </main>;
}

export function LibraryView({ library, logout, busy }: { library: Library; logout: () => void; busy: boolean }) {
  const readPath = () => window.location.hash.slice(1) || '/';
  const [path, setPath] = useState(readPath);
  const dirty = useRef(false);
  const guard = useRef<Guard>(value => { dirty.current = value; }).current;
  const [theme, setTheme] = useTheme();
  const preferences = useRemote<{ speed: number }>('/reading-preferences');
  const [chosenSpeed, setChosenSpeed] = useState<number>();
  const speed = chosenSpeed ?? preferences.data?.speed ?? defaultReadingSpeed;
  const [collapsed, setCollapsed] = useState(localStorage.getItem('talera-sidebar') === 'collapsed');
  const drawer = useRef<HTMLDialogElement>(null);
  const navigated = useRef(false);
  useEffect(() => {
    if (navigated.current) document.querySelector('main')?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    const change = () => {
      if (readPath() === path) return;
      if (dirty.current && !confirm(t.unsaved)) {
        history.replaceState(null, '', '#' + path);
        return;
      }
      dirty.current = false;
      navigated.current = true;
      setPath(readPath());
      window.scrollTo(0, 0);
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('hashchange', change);
    window.addEventListener('beforeunload', unload);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('beforeunload', unload);
    };
  }, [path]);
  const [route, query] = path.split('?');
  const [, section, id, sub, nestedId, mode] = route.split('/');
  const currentSource = useRemote<SourceDetail>(section === 'sources' && id ? sourcePath(id) : null);
  const inBooks = section === 'books' || section === 'new-book' || currentSource.data?.type === 'book';
  let view: ReactNode;
  if (section === 'stories' && sub === 'versions' && mode === 'read') {
    return <Reader key={path} storyId={id} id={nestedId} theme={theme} />;
  }
  if (section === 'stories' && id) {
    if (sub === 'versions' && mode === 'edit') view = <WithVersion storyId={id} id={nestedId} guard={guard} speed={speed} jump={query === "bereich=fassung"} />;
    else if (sub === 'new-version') view = <VersionNew storyId={id} guard={guard} speed={speed} />;
    else view = <WithStory id={id} edit={sub === 'edit'} selected={sub === 'versions' ? nestedId : undefined} guard={guard} speed={speed} />;
  } else if (section === 'sources' && id) view = <Remote result={currentSource}>{source =>
    sub === 'edit' ? <SourceForm source={source} guard={guard} /> : <SourceDisplay initial={source} />
  }</Remote>;
  else if (section === 'new-story') view = <StoryForm guard={guard} speed={speed} />;
  else if (section === 'new-book' || section === 'new-source') view = <SourceForm book={section === 'new-book'} guard={guard} />;
  else if (section === 'settings') view = <Settings theme={theme} change={setTheme} onSpeed={setChosenSpeed} />;
  else if (section === 'books' || section === 'sources') view = <Sources books={section === 'books'} />;
  else view = <Stories archived={section === 'archive'} />;
  const groups = [
    { label: t.library, links: [
      ['/', t.all, BookOpenText, route === '/' || section === 'stories' || section === 'new-story'],
      ['/archive', t.archive, Archive, section === 'archive'],
    ] as const },
    { label: t.sourcesGroup, links: [
      ['/books', t.books, LibraryBig, inBooks],
      ['/sources', t.sources, FileText, !inBooks && (section === 'sources' || section === 'new-source')],
    ] as const },
  ];
  function navigation(mobile = false) {
    const close = () => { if (mobile) drawer.current?.close(); };
    return <nav className="sidebar-nav" aria-label={library.name}>
      {groups.map(group => <div className="nav-group" key={group.label}>
        <p>{group.label}</p>
        {group.links.map(([href, label, Icon, active]) => <a key={href} aria-current={active ? 'page' : undefined}
          href={'#' + href} aria-label={label} title={label} onClick={close}><Icon aria-hidden="true" /><span>{label}</span></a>)}
      </div>)}
      <div className="nav-group nav-bottom">
        <p>{t.account}</p>
        <a aria-current={section === 'settings' ? 'page' : undefined} href="#/settings" aria-label={t.settings} title={t.settings} onClick={close}>
          <SettingsIcon aria-hidden="true" /><span>{t.settings}</span></a>
        <button className="quiet" disabled={busy} aria-label={strings.logout} title={strings.logout} onClick={() => {
          if (!dirty.current || confirm(t.unsaved)) { close(); logout(); }
        }}><LogOut aria-hidden="true" /><span>{strings.logout}</span></button>
      </div>
    </nav>;
  }
  const back = section === 'stories' && id ? sub === 'versions' && nestedId && mode === 'edit'
    ? versionPath(id, nestedId) : sub ? storyPath(id) : '/'
    : section === 'sources' && id ? sub === 'edit' ? sourcePath(id) : inBooks ? '/books' : '/sources'
    : section === 'new-book' ? '/books' : section === 'new-source' ? '/sources' : '/';
  return <div className="library-shell" data-collapsed={collapsed}>
    <aside className="sidebar">
      <div className="sidebar-brand">
        <a className="wordmark" href="#/">{strings.brand}</a>
        <button type="button" className="quiet icon-button" aria-label={collapsed ? t.expand : t.collapse}
          title={collapsed ? t.expand : t.collapse} aria-expanded={!collapsed} onClick={() => {
            setCollapsed(!collapsed);
            localStorage.setItem('talera-sidebar', collapsed ? 'expanded' : 'collapsed');
          }}>{collapsed ? <ChevronRight aria-hidden="true" /> : <ChevronLeft aria-hidden="true" />}</button>
      </div>
      {navigation()}
    </aside>
    <header className="mobile-header">
      <button className="quiet icon-button" aria-label={t.navigation} onClick={() => drawer.current?.showModal()}><Menu aria-hidden="true" /></button>
      <a className="wordmark" href="#/">{strings.brand}</a>
    </header>
    <dialog className="nav-drawer" ref={drawer} aria-label={t.navigation} onClick={event => {
      if (event.target === event.currentTarget) drawer.current?.close();
    }}>
      <div className="sidebar-brand">
        <a className="wordmark" href="#/" onClick={() => drawer.current?.close()}>{strings.brand}</a>
        <button className="quiet icon-button" aria-label={t.close} onClick={() => drawer.current?.close()}><X aria-hidden="true" /></button>
      </div>
      {navigation(true)}
    </dialog>
    <main className="library-content" key={path} tabIndex={-1}>
      <div className="workspace-head">
        <h1><UserRound aria-hidden="true" />{library.name}</h1>
        {!['/', '/archive', '/books', '/sources', '/settings'].includes(route) && <Link to={back} className="back"><ChevronLeft aria-hidden="true" />{t.back}</Link>}
      </div>
      {view}
    </main>
  </div>;
}
