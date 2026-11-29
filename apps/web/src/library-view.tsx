import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { storyFields, sourceFields, versionFields } from '@talera/domain';
import type { Library, Source, SourceDetail, Story, StorySummary, Version } from '@talera/domain';
import { allSources, api, attachmentUrl, useRemote } from './library-api.js';
import type { Page } from './library-api.js';
import { emptySource, emptyStory, emptyVersion, Images, Material, names, SaveForm, SourceInput, StoryInput, VersionInput } from './library-forms.js';
import { libraryText as t, strings } from './strings.js';

const storyPath = (id: string) => '/stories/' + id;
const versionPath = (storyId: string, id: string) => storyPath(storyId) + '/versions/' + id;
const sourcePath = (id: string) => '/sources/' + id;
const go = (path: string) => { window.location.hash = path; };
const Link = ({ to, children }: { to: string; children: ReactNode }) => <a href={'#' + to}>{children}</a>;
type Guard = (value: boolean) => void;

function Remote<T>({ result, children }: { result: ReturnType<typeof useRemote<T>>; children: (data: T) => ReactNode }) {
  if (result.error) return <><p role="alert">{result.error}</p><button onClick={result.reload}>{strings.retry}</button></>;
  if (result.data === undefined) return <p role="status">{strings.loading}</p>;
  return children(result.data);
}

function Catalog<T extends { id: string }>({ endpoint, layout, empty, render }: {
  endpoint: string; layout: string; empty: string; render: (item: T) => ReactNode;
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
      {!items.length ? <p className="empty">{empty}</p> : <ul className={'catalog ' + layout}>
        {items.map(item => <li key={item.id}>{render(item)}</li>)}
      </ul>}
      {error && <p role="alert">{error}</p>}
      {next !== null && <button disabled={busy} onClick={() => void more(next)}>{busy ? strings.loading : t.more}</button>}
    </>;
  }}</Remote>;
}

function Stories({ archived }: { archived: boolean }) {
  const [layout, setLayout] = useState(localStorage.getItem('talera-layout') === 'list' ? 'list' : 'cards');
  return <>
    <div className="section-head"><h2>{archived ? t.archive : t.all}</h2>
      <div className="actions">
        {!archived && <Link to="/new-story">{t.newStory}</Link>}
        <button className="quiet" aria-pressed={layout === 'cards'} onClick={() => { setLayout('cards'); localStorage.setItem('talera-layout', 'cards'); }}>{t.cards}</button>
        <button className="quiet" aria-pressed={layout === 'list'} onClick={() => { setLayout('list'); localStorage.setItem('talera-layout', 'list'); }}>{t.list}</button>
      </div>
    </div>
    <Catalog<StorySummary> endpoint={'/stories?archived=' + archived} layout={layout} empty={t.onlyTitle} render={story => <>
      <h3><Link to={storyPath(story.id)}>{story.title}</Link></h3>
      <p className="metadata">{[t.statusNames[story.status], story.origin, ...story.cultures, story.favorite ? t.favorite : ''].filter(Boolean).join(' · ')}</p>
      {story.summary && <p className="excerpt">{story.summary}</p>}
      <p className="metadata">{story.versionCount} {story.versionCount === 1 ? t.version : t.versions}{story.durationSeconds !== null && ' · ' + t.minutes(story.durationSeconds)}</p>
    </>} />
  </>;
}

function Sources({ books }: { books: boolean }) {
  return <>
    <div className="section-head"><h2>{books ? t.books : t.sources}</h2><Link to={books ? '/new-book' : '/new-source'}>{books ? t.newBook : t.newSource}</Link></div>
    <Catalog<Source> endpoint={'/sources?books=' + books} layout="cards" empty={books ? t.noBooks : t.noSources} render={source => <>
      {source.cover && <img className="cover" src={attachmentUrl(source.cover)} alt={t.cover} loading="lazy" />}
      <h3><Link to={sourcePath(source.id)}>{names.source(source)}</Link></h3>
      <p className="metadata">{[source.author, source.year, t.sourceTypes[source.type]].filter(Boolean).join(' · ')}</p>
    </>} />
  </>;
}

function StoryForm({ story, guard }: { story?: Story; guard: Guard }) {
  const [fields, setFields] = useState(story ? storyFields.strip().parse(story) : emptyStory);
  const [version, setVersion] = useState(emptyVersion);
  return <>
    <h2>{story ? t.edit + ' · ' + story.title : t.newStory}</h2>
    <SaveForm save={async () => {
      const input = { ...fields, aliases: fields.aliases.filter(value => value.trim()), cultures: fields.cultures.filter(value => value.trim()) };
      const saved = story
        ? await api<Story>(storyPath(story.id), 'PUT', { story: input, revision: story.revision, preferredVersionId: story.preferredVersionId, archived: Boolean(story.archivedAt) })
        : await api<Story>('/stories', 'POST', { story: input, version });
      guard(false);
      go(storyPath(saved.id));
    }}>
      <StoryInput value={fields} change={value => { guard(true); setFields(value); }} />
      {!story && <><h3>{t.firstVersion}</h3><SourceChoices>{sources =>
        <VersionInput value={version} change={value => { guard(true); setVersion(value); }} sources={sources} />}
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

function StoryDetail({ initial, selected }: { initial: Story; selected?: string }) {
  const [story, setStory] = useState(initial);
  const action = useAction();
  const active = selected ?? story.preferredVersionId;
  const path = storyPath(story.id);
  async function update(preferredVersionId: string, archived: boolean) {
    setStory(await api<Story>(path, 'PUT', { story: storyFields.strip().parse(story), revision: story.revision, preferredVersionId, archived }));
  }
  return <>
    <div className="story-head">
      <p className="metadata">{[t.statusNames[story.status], story.origin, ...story.cultures, story.favorite ? t.favorite : '', story.archivedAt ? t.archive : ''].filter(Boolean).join(' · ')}</p>
      <h2>{story.title}</h2>
      {story.aliases.length > 0 && <p className="metadata">{story.aliases.join(' · ')}</p>}
      {story.summary && <p className="story-summary">{story.summary}</p>}
      <div className="actions">
        <Link to={path + '/edit'}>{t.edit}</Link>
        <button className="quiet" disabled={action.busy} onClick={() => void action.run(() => update(story.preferredVersionId, !story.archivedAt))}>
          {story.archivedAt ? t.restoreStory : t.archiveStory}</button>
        <button className="quiet destructive" disabled={action.busy} onClick={() => {
          if (confirm(t.confirmDelete(story.title))) void action.run(async () => {
            await api(path, 'DELETE', { revision: story.revision });
            go(story.archivedAt ? '/archive' : '/');
          });
        }}>{t.delete}</button>
      </div>
    </div>
    {action.error}
    <section className="version-index" aria-label={t.versions}>
      <div className="section-head"><h3>{t.versions}</h3><Link to={path + '/new-version'}>{t.newVersion}</Link></div>
      <ul className="version-links">
        {story.versions.map(version => <li key={version.id}><a aria-current={active === version.id ? 'page' : undefined}
          href={'#' + versionPath(story.id, version.id)}>{names.version(version)}{version.id === story.preferredVersionId && ' · ' + t.preferred}</a></li>)}
      </ul>
    </section>
    <VersionDetail key={active} story={story} id={active} preferred={active === story.preferredVersionId}
      disabled={action.busy} makePreferred={() => void action.run(() => update(active, Boolean(story.archivedAt)))} />
  </>;
}

function VersionDetail({ story, id, preferred, makePreferred, disabled }: {
  story: Story; id: string; preferred: boolean; makePreferred: () => void; disabled: boolean;
}) {
  const path = versionPath(story.id, id);
  const result = useRemote<Version>(path);
  return <Remote result={result}>{version => <section className="version-detail">
    <div className="section-head"><h3>{names.version(version)}</h3>
      <div className="actions">
        <Link to={path + '/read'}>{t.read}</Link><Link to={path + '/edit'}>{t.edit + ' · ' + t.version}</Link>
        {!preferred && <button className="quiet" disabled={disabled} onClick={makePreferred}>{t.makePreferred}</button>}
      </div>
    </div>
    <p className="metadata">{[t.words(version.wordCount), version.durationSeconds !== null ? t.minutes(version.durationSeconds) : '',
      version.language, version.origin, version.translator && t.translator + ' · ' + version.translator,
      version.adapter && t.adapter + ' · ' + version.adapter].filter(Boolean).join(' · ')}</p>
    <div className="manuscript">
      <div>
        <section aria-label={t.citations}><h4>{t.citations}</h4>
          {!version.sources.length ? <p>{t.unknown}</p> : <SourceChoices>{sources => <ul>{version.sources.map(citation => {
            const source = sources.find(item => item.id === citation.sourceId);
            return <li key={citation.sourceId}>
              <Link to={sourcePath(citation.sourceId)}>{source ? names.source(source) : t.source}</Link>
              {citation.pages && ' · ' + t.pages + ' ' + citation.pages}
              {citation.detail && <p>{citation.detail}</p>}
            </li>;
          })}</ul>}</SourceChoices>}
        </section>
        <Material content={version.content} />
      </div>
      <Images files={version.attachments} />
    </div>
  </section>}</Remote>;
}

function VersionNew({ storyId, guard }: { storyId: string; guard: Guard }) {
  const [fields, setFields] = useState(emptyVersion);
  return <>
    <h2>{t.newVersion}</h2>
    <SaveForm save={async () => {
      const version = await api<Version>(storyPath(storyId) + '/versions', 'POST', fields);
      guard(false);
      go(versionPath(storyId, version.id) + '/edit');
    }}>
      <SourceChoices>{sources => <VersionInput value={fields} change={value => { guard(true); setFields(value); }} sources={sources} />}</SourceChoices>
    </SaveForm>
  </>;
}

function VersionEdit({ initial, storyId, guard }: { initial: Version; storyId: string; guard: Guard }) {
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(() => versionFields.strip().parse(initial));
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
      void api<Version>(path, 'PUT', { version: fields, revision: saved.revision })
        .then(version => { setSaved(version); setPersisted(changed); })
        .catch(error => setError(error instanceof Error ? error.message : t.saveError))
        .finally(() => setSaving(false));
    }, 800);
    return () => clearTimeout(timer);
  }, [dirty, changed, fields, error, path, saved.revision, saving]);

  useEffect(() => { guard(dirty || saving || fileBusy); }, [guard, dirty, saving, fileBusy]);

  function change(value: typeof fields) {
    guard(true);
    setFields(value);
    setChanged(previous => previous + 1);
    setError('');
  }

  return <>
    <div className="section-head"><h2>{t.edit} · {names.version(saved)}</h2>
      <p role="status">{saving ? t.saving : dirty ? t.pending : t.saved}</p>
    </div>
    {error && <div role="alert">{error} <button className="quiet" onClick={() => setError('')}>{strings.retry}</button></div>}
    <div className="manuscript">
      <fieldset className="form-body" disabled={fileBusy || action.busy}>
        <SourceChoices>{sources => <VersionInput value={fields} change={change} sources={sources} />}</SourceChoices>
      </fieldset>
      <Images files={saved.attachments} endpoint={path + '/attachments'} disabled={dirty || saving || action.busy} onBusy={setFileBusy}
        refresh={async () => {
          const version = await api<Version>(path);
          setSaved(version);
          setFields(versionFields.strip().parse(version));
        }} />
    </div>
    <button className="quiet destructive" disabled={dirty || saving || fileBusy || action.busy} onClick={() => {
      if (confirm(t.confirmDelete(names.version(saved)))) void action.run(async () => {
        await api(path, 'DELETE', { revision: saved.revision });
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
    <SaveForm save={async () => {
      const saved = source
        ? await api<Source>(sourcePath(source.id), 'PUT', { source: fields, revision: source.revision })
        : await api<Source>('/sources', 'POST', fields);
      guard(false);
      go(sourcePath(saved.id));
    }}>
      <SourceInput value={fields} change={value => { guard(true); setFields(value); }} fixed={Boolean(source)} />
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
    <div className="manuscript">
      <div>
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
        <h3>{t.linkedStories}</h3>
        {source.stories.length ? <ul>{source.stories.map(story =>
          <li key={story.id}><Link to={storyPath(story.id)}>{story.title}</Link>{story.archivedAt && ' · ' + t.archive}</li>)}</ul>
          : <p>{t.noLinkedStories}</p>}
      </div>
      {book && <Images cover files={source.cover ? [source.cover] : []} endpoint={path + '/cover'} disabled={action.busy}
        refresh={async () => { setSource(await api<SourceDetail>(path)); }} />}
    </div>
  </>;
}

function WithStory({ id, edit, selected, guard }: { id: string; edit?: boolean; selected?: string; guard: Guard }) {
  const result = useRemote<Story>(storyPath(id));
  return <Remote result={result}>{story => edit ? <StoryForm story={story} guard={guard} /> : <StoryDetail initial={story} selected={selected} />}</Remote>;
}

function WithSource({ id, edit, guard }: { id: string; edit: boolean; guard: Guard }) {
  const result = useRemote<SourceDetail>(sourcePath(id));
  return <Remote result={result}>{source => edit ? <SourceForm source={source} guard={guard} /> : <SourceDisplay initial={source} />}</Remote>;
}

function WithVersion({ storyId, id, guard }: { storyId: string; id: string; guard: Guard }) {
  const result = useRemote<Version>(versionPath(storyId, id));
  return <Remote result={result}>{version => <VersionEdit initial={version} storyId={storyId} guard={guard} />}</Remote>;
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

function Settings({ theme, change }: { theme: string; change: (value: string) => void }) {
  const result = useRemote<{ speed: number }>('/reading-preferences');
  const [speed, setSpeed] = useState<number>();
  const action = useAction();
  return <><h2>{t.settings}</h2><Theme value={theme} change={change} />
    <Remote result={result}>{preferences => <form onSubmit={event => {
      event.preventDefault();
      void action.run(async () => { await api('/reading-preferences', 'PUT', { speed: speed ?? preferences.speed }); result.reload(); });
    }}>
      <label>{t.readingSpeed}<input type="number" required min={30} max={1000}
        value={speed ?? preferences.speed} onChange={event => setSpeed(event.target.valueAsNumber || undefined)} /></label>
      <button disabled={action.busy}>{t.save}</button>
    </form>}</Remote>
    {action.error}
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
  const [, section, id, sub, nestedId, mode] = path.split('/');
  let view: ReactNode;
  if (section === 'stories' && sub === 'versions' && mode === 'read') {
    return <Reader key={path} storyId={id} id={nestedId} theme={theme} />;
  }
  if (section === 'stories' && id) {
    if (sub === 'versions' && mode === 'edit') view = <WithVersion storyId={id} id={nestedId} guard={guard} />;
    else if (sub === 'new-version') view = <VersionNew storyId={id} guard={guard} />;
    else view = <WithStory id={id} edit={sub === 'edit'} selected={sub === 'versions' ? nestedId : undefined} guard={guard} />;
  } else if (section === 'sources' && id) view = <WithSource id={id} edit={sub === 'edit'} guard={guard} />;
  else if (section === 'new-story') view = <StoryForm guard={guard} />;
  else if (section === 'new-book' || section === 'new-source') view = <SourceForm book={section === 'new-book'} guard={guard} />;
  else if (section === 'settings') view = <Settings theme={theme} change={setTheme} />;
  else if (section === 'books' || section === 'sources') view = <Sources books={section === 'books'} />;
  else view = <Stories archived={section === 'archive'} />;
  const navigation = [['/', t.all], ['/books', t.books], ['/sources', t.sources], ['/archive', t.archive], ['/settings', t.settings]];
  const back = section === 'stories' && id ? sub === 'versions' && nestedId && mode === 'edit'
    ? versionPath(id, nestedId) : sub ? storyPath(id) : '/'
    : section === 'sources' && id ? sub === 'edit' ? sourcePath(id) : '/sources'
    : section === 'new-book' ? '/books' : section === 'new-source' ? '/sources' : '/';
  return <div className="library-shell">
    <header className="library-header">
      <a className="wordmark" href="#/">{strings.brand}</a>
      <nav aria-label={library.name}>{navigation.map(([href, label]) =>
        <a key={href} aria-current={path === href ? 'page' : undefined} href={'#' + href}>{label}</a>)}</nav>
      <button className="quiet" disabled={busy} onClick={() => {
        if (!dirty.current || confirm(t.unsaved)) logout();
      }}>{strings.logout}</button>
    </header>
    <main className="library-content" key={path} tabIndex={-1}>
      <h1>{library.name}</h1>
      {!navigation.some(([href]) => href === path) && <p className="back"><Link to={back}>{t.back}</Link></p>}
      {view}
    </main>
  </div>;
}
