import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { catalogFilter, defaultReadingSpeed, storyFields, sourceFields, versionFields } from '@talera/domain';
import type { CatalogFilter, Collection, Library, Source, SourceDetail, Story, StorySummary, Version } from '@talera/domain';
import { api, attachmentUrl, useRemote } from './library-api.js';
import type { Page } from './library-api.js';
import { emptySource, emptyStory, emptyVersion, Favorite, Images, names, SaveForm, SourceChoices, SourceInput, StoryInput, VersionInput } from './library-forms.js';
import { inboxText as i, libraryText as t, organizationText as o, strings } from './strings.js';
import { ActiveFilters, ClassificationText, emptyFilter, Filters, SortControls, useFilterOptions } from './organization-controls.js';
import type { FilterOptions } from './organization-controls.js';
import { CollectionsView, StoryCollections, TaxonomyView } from './organization-views.js';

import { Archive, BookOpen, Clock3, Layers, BookOpenText, LibraryBig, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, FileText, Inbox,
  LayoutGrid, List, LogOut, Menu, Plus, Settings as SettingsIcon, SlidersHorizontal, Tags, Globe, Users, Folder, UserRound, X } from 'lucide-react';
import { InboxView } from './inbox-view.js';
import { useAutosave } from './autosave.js';
import { Material } from './material.js';
import { IntegrationConsent, IntegrationSettings } from './integrations.js';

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

function LayoutSwitch({ layout, setLayout, compact }: { layout: string; setLayout: (value: string) => void; compact?: boolean }) {
  return <div className={compact ? 'segmented compact-switch' : 'segmented'} role="group" aria-label={t.view}>
    <button className="quiet" aria-label={t.cards} title={t.cards} aria-pressed={layout === 'cards'} onClick={() => setLayout('cards')}><LayoutGrid aria-hidden="true" />{!compact && t.cards}</button>
    <button className="quiet" aria-label={t.list} title={t.list} aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List aria-hidden="true" />{!compact && t.list}</button>
  </div>;
}
type Guard = (value: boolean) => void;

function Remote<T>({ result, children }: { result: ReturnType<typeof useRemote<T>>; children: (data: T) => ReactNode }) {
  if (result.error) return <><p role="alert">{result.error}</p><button onClick={result.reload}>{strings.retry}</button></>;
  if (result.data === undefined) return <p role="status">{strings.loading}</p>;
  return children(result.data);
}

type CatalogPage<T> = Page<T> & { total?: number };

function Catalog<T extends { id: string }>({ endpoint, layout, empty, render, input, count, result }: {
  endpoint: string; layout: string; empty: ReactNode; render: (item: T) => ReactNode;
  input?: object; count?: (total: number) => string; result?: ReturnType<typeof useRemote<CatalogPage<T>>>;
}) {
  const first = useRemote<CatalogPage<T>>(result ? null : endpoint, input ? JSON.stringify(input) : undefined);
  const [extra, setExtra] = useState<Page<T>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function more(offset: number) {
    setBusy(true);
    setError('');
    try {
      const next = input
        ? await api<CatalogPage<T>>(endpoint, 'POST', { ...input, offset })
        : await api<CatalogPage<T>>(endpoint + (endpoint.includes('?') ? '&' : '?') + 'offset=' + offset);
      setExtra({ items: [...extra?.items ?? [], ...next.items], nextOffset: next.nextOffset });
    } catch {
      setError(t.loadError);
    } finally {
      setBusy(false);
    }
  }
  return <Remote result={result ?? first}>{page => {
    const items = [...page.items, ...extra?.items ?? []];
    const next = (extra ?? page).nextOffset;
    return <>
      {count && page.total !== undefined && <p className="result-count" role="status">{count(page.total)}</p>}
      {!items.length ? <div className="empty">{empty}</div> : <ul className={'catalog ' + layout}>
        {items.map(item => <li key={item.id}>{render(item)}</li>)}
      </ul>}
      {error && <p role="alert">{error}</p>}
      {next !== null && <button disabled={busy} onClick={() => void more(next)}>{busy ? strings.loading : t.more}</button>}
    </>;
  }}</Remote>;
}

function updateStory(story: StorySummary, preferredVersionId: string, archived: boolean, favorite: boolean) {
  return api<Story>(storyPath(story.id), 'PUT', {
    story: { ...storyFields.strip().parse(story), favorite }, revision: story.revision, preferredVersionId, archived,
  });
}

function CardFavorite({ initial, refresh }: { initial: StorySummary; refresh?: () => void }) {
  const [story, setStory] = useState(initial);
  const action = useAction();
  return <div className="card-favorite">
    <Favorite active={story.favorite} label={o.storyFavorite(story.title)} disabled={action.busy} change={() => void action.run(async () => {
      setStory(await updateStory(story, story.preferredVersionId, Boolean(story.archivedAt), !story.favorite));
      refresh?.();
    })} />
    {action.error}
  </div>;
}

type Status = CatalogFilter['statuses'][number];

const isAdministration = (path: string) => /^\/(archive|taxonomy)([/?]|$)/.test(path);

function libraryPath(path: string) {
  const [route, query] = path.split('?');
  const params = new URLSearchParams(query);
  if (route === '/favorites') params.set('favorite', 'true');
  else if (route === '/collected' || route === '/planned' || route === '/repertoire') params.set('status', route.slice(1));
  else return path;
  return '/?' + params.toString();
}

function QuickFilters({ filter, change }: { filter: CatalogFilter; change: (next: CatalogFilter) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const pressed = useRef<HTMLButtonElement[]>([]);
  function reveal(button: HTMLButtonElement | undefined) {
    const container = strip.current;
    if (!container || !button) return;
    const bounds = container.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    if (target.left < bounds.left + 3) container.scrollLeft += target.left - bounds.left - 3;
    else if (target.right > bounds.right - 3) container.scrollLeft += target.right - bounds.right + 3;
  }
  useEffect(() => {
    const buttons = Array.from(strip.current?.querySelectorAll<HTMLButtonElement>('button[aria-pressed="true"]') ?? []);
    const newlyPressed = buttons.findLast(button => !pressed.current.includes(button));
    pressed.current = buttons;
    const focused = document.activeElement;
    reveal(focused instanceof HTMLButtonElement && strip.current?.contains(focused) ? focused : newlyPressed ?? buttons.at(-1));
  }, [filter.favorite, filter.statuses]);

  return <div ref={strip} className="quick-filters" role="group" aria-label={o.quickFilters}>
    <button type="button" className="quiet" aria-pressed={!filter.favorite && !filter.statuses.length}
      onFocus={event => reveal(event.currentTarget)} onClick={() => change({ ...filter, favorite: false, statuses: [] })}>{t.all}</button>
    <button type="button" className="quiet" aria-pressed={filter.favorite}
      onFocus={event => reveal(event.currentTarget)} onClick={() => change({ ...filter, favorite: !filter.favorite })}>{o.favorites}</button>
    {(Object.keys(t.statusNames) as Status[]).map(status => {
      const active = filter.statuses.includes(status);
      return <button key={status} type="button" className="quiet" aria-pressed={active}
        onFocus={event => reveal(event.currentTarget)} onClick={() => change({
          ...filter, statuses: active ? filter.statuses.filter(value => value !== status) : [status],
        })}>{t.statusNames[status]}</button>;
    })}
  </div>;
}

function Stories({ archived, status, favorite, collectionId }: {
  archived: boolean; status?: StorySummary['status']; favorite?: boolean; collectionId?: string;
}) {
  const result = useFilterOptions();
  return <Remote result={result}>{options => {
    const collection = options.collections.find(item => item.id === collectionId);
    return collectionId && !collection ? <p role="alert">{t.loadError}</p>
      : <StoryResults archived={archived} status={status} favorite={favorite} collection={collection} options={options} />;
  }}</Remote>;
}

function StoryResults({ archived, status, favorite, collection, options }: {
  archived: boolean; status?: StorySummary['status']; favorite?: boolean; collection?: Collection; options: FilterOptions;
}) {
  const [layout, setLayout] = useLayout('talera-layout');
  const [filter, setFilter] = useState<CatalogFilter>(() => ({
    ...emptyFilter, statuses: status ? [status] : [], favorite: Boolean(favorite),
    sort: collection?.filter?.criteria.sort ?? 'title', descending: collection?.filter?.criteria.descending ?? false,
  }));
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const [wideOpen, setWideOpen] = useState(localStorage.getItem('talera-filters') !== 'collapsed');
  const dialog = useRef<HTMLDialogElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setFilter(previous => ({ ...previous, q: query })), 220);
    return () => window.clearTimeout(timer);
  }, [query]);
  function change(next: CatalogFilter) {
    if (next.q !== filter.q) setQuery(next.q);
    setFilter(next);
  }
  const criteria = catalogFilter.safeParse(filter);
  const input = { archived, filter: criteria.data, collectionId: collection?.id };
  const serializedInput = JSON.stringify(input);
  const results = useRemote<CatalogPage<StorySummary>>(criteria.success ? '/catalog/search' : null, serializedInput);
  const filtered = Boolean(filter.q || filter.statuses.length || filter.favorite || filter.origins.length || filter.cultures.length ||
    filter.tags.length || filter.themesAll || filter.sources.length || filter.unknownSource || filter.collections.length || filter.unknownDuration ||
    filter.minDuration !== undefined || filter.maxDuration !== undefined);
  const termNames = new Map(options.terms.map(term => [term.id, term]));
  const favoriteAffectsResults = filter.favorite || collection?.filter?.criteria.favorite
    || filter.collections.length > 0 || filter.sort === 'updated';
  function refreshFavorite() {
    if (!favoriteAffectsResults) return;
    searchInput.current?.focus({ preventScroll: true });
    setCatalogRevision(revision => revision + 1);
    results.reload();
  }
  const controls = <Filters filter={filter} change={change} options={options} />;
  return <div className={'story-workspace' + (wideOpen ? ' filters-expanded' : '')}>
    {wideOpen && <aside className="catalog-filters" aria-label={o.filters}>
      <div className="section-head"><h3>{o.filters}</h3>
        <button type="button" className="quiet icon-button" aria-label={o.hideFilters} onClick={() => {
          setWideOpen(false);
          localStorage.setItem('talera-filters', 'collapsed');
          requestAnimationFrame(() => document.getElementById('show-catalog-filters')?.focus());
        }}><ChevronLeft aria-hidden="true" /></button>
      </div>
      {controls}
    </aside>}
    <dialog className="filter-dialog" ref={dialog} aria-label={o.filters} onClose={() => setDialogOpen(false)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="filter-dialog-body">
        <div className="section-head"><h3>{o.filters}</h3>
          <button type="button" className="quiet icon-button" aria-label={t.close} onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
        </div>
        <div className="filter-dialog-scroll">{dialogOpen && controls}</div>
        <div className="filter-dialog-footer">
          {criteria.success ? results.error && <p role="alert">{results.error} <button type="button" onClick={results.reload}>{strings.retry}</button></p>
            : <p role="alert">{t.errors.INVALID_INPUT}</p>}
          <div className="actions">
            <button type="button" className="quiet" onClick={() => {
              setQuery('');
              change({ ...emptyFilter, sort: filter.sort, descending: filter.descending });
            }}>{o.resetPanel}</button>
            <button type="button" className="primary" aria-live="polite" disabled={results.data?.total === undefined}
              onClick={() => dialog.current?.close()}>
              {results.data?.total === undefined ? strings.loading : o.showStories(results.data.total)}
            </button>
          </div>
        </div>
      </div>
    </dialog>
    <section className="story-results">
      <div className="section-head page-head"><h2>{collection?.name ?? (archived ? t.archive : t.library)}</h2>
        {collection ? <Link className="button quiet" to={'/collections/' + collection.id + '/edit'}>{o.editCollection}</Link>
            : !archived && <a className="button primary story-create" href="#/new-story" aria-label={t.newStory} title={t.newStory}>
              <Plus aria-hidden="true" /><span className="create-full">{t.newStory}</span><span className="create-compact">{o.shortStory}</span>
            </a>}
      </div>
      {!archived && !collection && <QuickFilters filter={filter} change={change} />}
      <div className="catalog-toolbar">
        <input ref={searchInput} type="search" aria-label={o.search} placeholder={o.search} value={query} maxLength={160}
          onChange={event => setQuery(event.target.value)} />
        <div className="actions catalog-tools">
          {!wideOpen && <button type="button" id="show-catalog-filters" className="desktop-filter-toggle"
            onClick={() => {
              setWideOpen(true);
              localStorage.setItem('talera-filters', 'expanded');
              requestAnimationFrame(() => document.querySelector<HTMLElement>('.catalog-filters button')?.focus());
            }}><SlidersHorizontal aria-hidden="true" />{o.openFilters}</button>}
          <button type="button" className="mobile-filter-toggle" data-active={filtered} aria-haspopup="dialog" aria-expanded={dialogOpen} onClick={() => {
            setDialogOpen(true);
            dialog.current?.showModal();
          }}><SlidersHorizontal aria-hidden="true" />{o.filters}</button>
          <SortControls filter={filter} change={change} />
          <LayoutSwitch layout={layout} setLayout={setLayout} compact />
        </div>
      </div>
      <ActiveFilters filter={filter} change={change} options={options} />
      {criteria.success ? <Catalog<StorySummary> key={serializedInput + catalogRevision} endpoint="/catalog/search" input={input} result={results}
        count={o.results} layout={layout + ' story-catalog'} empty={<>
          <BookOpen aria-hidden="true" /><h3>{t.onlyTitle}</h3>
          <p>{filtered ? o.filterEmpty : archived ? t.archiveEmpty : collection ? o.empty : t.storyEmpty}</p>
        </>} render={story => {
          const geography = [...story.originIds ?? [], ...story.cultureIds ?? []].flatMap(id => {
            const term = termNames.get(id);
            return term ? [term.name + (term.unclassified ? ' (' + o.unclassified + ')' : '')] : [];
          });
          const tags = (story.tagIds ?? []).flatMap(id => termNames.get(id)?.name ?? []);
          return <>
            <div className="card-kicker"><span className="status-chip">{t.statusNames[story.status]}</span>
              <CardFavorite initial={story} refresh={refreshFavorite} /></div>
            <h3><Link className="card-link" to={storyPath(story.id)}>{story.title}</Link></h3>
            {geography.length > 0 && <p className="card-geography">{geography.join(o.classificationSeparator)}</p>}
            {story.summary && <p className="excerpt">{story.summary}</p>}
            {tags.length > 0 && <p className="card-tags">{tags.slice(0, 4).join(o.classificationSeparator)}
              {tags.length > 4 && o.classificationSeparator + o.additionalTerms(tags.length - 4)}</p>}
            {story.matchingVersions?.length ? <ul className="match-versions" aria-label={o.match}>{story.matchingVersions.map(version =>
              <li key={version.id}><Link to={versionPath(story.id, version.id)}>{o.match + ' · ' + (version.title || o.untitled)}</Link></li>)}</ul> : null}
            <p className="metadata card-footer">
              <span><Layers aria-hidden="true" />{story.versionCount} {story.versionCount === 1 ? t.version : t.versions}</span>
              {story.durationSeconds !== null && <span><Clock3 aria-hidden="true" />{t.minutes(story.durationSeconds)}
                {' · ' + (story.durationMeasured ? o.measured : o.estimated)}</span>}
            </p>
          </>;
        }} /> : <p role="alert">{t.errors.INVALID_INPUT}</p>}
    </section>
  </div>;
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
    setStory(await updateStory(story, preferredVersionId, archived, favorite));
  }
  return <>
    <section className="story-head" aria-label={t.overview}>
      <div className="card-kicker"><span className="status-chip">{t.statusNames[story.status]}</span>
        {story.archivedAt && <span className="metadata">{t.archive}</span>}</div>
      <div className="title-row"><h2>{story.title}</h2>
        <Favorite active={story.favorite} disabled={disabled} change={() => void action.run(() => update(story.preferredVersionId, Boolean(story.archivedAt), !story.favorite))} />
      </div>
      <p className="metadata">{[summary && t.words(summary.wordCount),
        summary?.durationSeconds != null && t.minutes(summary.durationSeconds),
        story.versionCount + ' ' + (story.versionCount === 1 ? t.version : t.versions)].filter(Boolean).join(' · ')}</p>
      <ClassificationText value={story} />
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
    <StoryCollections storyId={story.id} />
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
      <p className="metadata">{[version.language, version.translator && t.translator + ' · ' + version.translator,
        version.adapter && t.adapter + ' · ' + version.adapter].filter(Boolean).join(' · ')}</p>
      {version.summary && version.summary !== story.summary && <p className="story-summary">{version.summary}</p>}
      <ClassificationText value={version} />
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
  const [fileBusy, setFileBusy] = useState(false);
  const path = versionPath(storyId, initial.id);
  const action = useAction();
  const write = useCallback((version: ReturnType<typeof versionFields.parse>, revision: number) =>
    api<Version>(path, 'PUT', { version, revision }), [path]);
  const autosave = useAutosave(initial, record => versionFields.strip().parse(record), write, fileBusy || action.busy);
  const { saved, fields, dirty, saving, error } = autosave;
  useEffect(() => { guard(dirty || saving || fileBusy); }, [guard, dirty, saving, fileBusy]);

  function change(value: typeof fields) {
    guard(true);
    autosave.change(value);
  }

  return <>
    <div className="section-head"><h2>{t.edit} · {names.version(saved, storyTitle)}</h2>
    </div>
    {error && <div role="alert">{error.message} <button className="quiet" onClick={autosave.save}>{strings.retry}</button></div>}
    <div className="version-editor">
      <fieldset className="form-body" disabled={fileBusy || action.busy}>
        <FormNavigation version />
        <SourceChoices>{sources => <>
          <VersionInput value={fields} speed={speed} change={change} sources={sources} disabled={fileBusy || action.busy} showSummary />
          {jump && <FocusSection />}
        </>}</SourceChoices>
        <div className="form-actions actions">
          <Link className="button quiet" to={path}>{dirty ? t.cancel : t.close}</Link>
          <button type="button" disabled={!dirty || saving || fileBusy} onClick={autosave.save}>{t.save}</button>
          <span className="metadata" role="status">{saving ? t.saving : dirty ? t.pending : t.saved}</span>
        </div>
      </fieldset>
      <Images files={saved.attachments} endpoint={path + '/attachments'} disabled={dirty || saving || action.busy} onBusy={setFileBusy}
        reorder={ids => api(path + '/attachments/order', 'PUT', { ids, revision: saved.revision })}
        refresh={async () => {
          autosave.replace(await api<Version>(path));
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
    <IntegrationSettings />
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
  const [path, setPath] = useState(() => libraryPath(readPath()));
  const [adminOpen, setAdminOpen] = useState(() => localStorage.getItem('talera-admin') === 'expanded'
    || isAdministration(readPath()));
  const dirty = useRef(false);
  const guard = useRef<Guard>(value => { dirty.current = value; }).current;
  const [theme, setTheme] = useTheme();
  const preferences = useRemote<{ speed: number }>('/reading-preferences');
  const [inboxTotal, setInboxTotal] = useState(0);
  const inboxRequest = useRef(0);
  const refreshInbox = useCallback(() => {
    const request = ++inboxRequest.current;
    void api<{ total: number }>('/inbox/count').then(result => {
      if (request === inboxRequest.current) setInboxTotal(result.total);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    refreshInbox();
    window.addEventListener('focus', refreshInbox);
    return () => window.removeEventListener('focus', refreshInbox);
  }, [refreshInbox]);
  const [chosenSpeed, setChosenSpeed] = useState<number>();
  const speed = chosenSpeed ?? preferences.data?.speed ?? defaultReadingSpeed;
  const [collapsed, setCollapsed] = useState(localStorage.getItem('talera-sidebar') === 'collapsed');
  const drawer = useRef<HTMLDialogElement>(null);
  const navigated = useRef(false);
  useEffect(() => {
    const mobile = matchMedia('(max-width: 47rem)');
    const closeOnDesktop = () => { if (!mobile.matches) drawer.current?.close(); };
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, []);
  useEffect(() => {
    if (libraryPath(readPath()) === path && readPath() !== path) history.replaceState(history.state, '', '#' + path);
    if (navigated.current) document.querySelector('main')?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    const change = () => {
      const next = libraryPath(readPath());
      if (next === path) {
        if (readPath() !== path) history.replaceState(history.state, '', '#' + path);
        return;
      }
      if (dirty.current && !confirm(t.unsaved)) {
        history.replaceState(null, '', '#' + path);
        return;
      }
      dirty.current = false;
      navigated.current = true;
      if (isAdministration(next)) setAdminOpen(true);
      setPath(next);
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
  else if (section === 'inbox') view = <InboxView id={id || undefined} speed={speed} guard={guard} countChanged={refreshInbox} />;
  else if (section === 'new-story') view = <StoryForm guard={guard} speed={speed} />;
  else if (section === 'new-book' || section === 'new-source') view = <SourceForm book={section === 'new-book'} guard={guard} />;
  else if (section === 'authorize') view = <IntegrationConsent key={query} query={query ?? ''} />;
  else if (section === 'settings') view = <Settings theme={theme} change={setTheme} onSpeed={setChosenSpeed} />;
  else if (section === 'books' || section === 'sources') view = <Sources books={section === 'books'} />;
  else if (section === 'taxonomy') view = <TaxonomyView kind={id === 'origin' || id === 'culture' || id === 'group' ? id : 'tag'} />;
  else if (section === 'collections' && (!id || id === 'new' || sub === 'edit'))
    view = <CollectionsView id={sub === 'edit' ? id : undefined} create={id === 'new'} guard={guard} />;
  else {
    const params = new URLSearchParams(query);
    const status = params.get('status');
    view = <Stories archived={section === 'archive'} favorite={route === '/' && params.get('favorite') === 'true'}
      status={route === '/' && (status === 'collected' || status === 'planned' || status === 'repertoire') ? status : undefined}
      collectionId={section === 'collections' ? id : undefined} />;
  }
  const primaryLinks = [
    ['/', t.library, BookOpenText, route === '/' || section === 'stories' || section === 'new-story'],
    ['/inbox', i.title, Inbox, section === 'inbox'],
    ['/collections', o.collections, Folder, section === 'collections'],
    ['/books', t.books, LibraryBig, inBooks],
    ['/sources', t.sources, FileText, !inBooks && (section === 'sources' || section === 'new-source')],
  ] as const;
  const adminLinks = [
    ['/taxonomy/tag', o.tags, Tags, section === 'taxonomy' && (id === 'tag' || id === 'group')],
    ['/taxonomy/origin', o.origins, Globe, section === 'taxonomy' && id === 'origin'],
    ['/taxonomy/culture', o.cultures, Users, section === 'taxonomy' && id === 'culture'],
    ['/archive', t.archive, Archive, section === 'archive'],
  ] as const;
  function navigation(mobile = false) {
    const close = () => { if (mobile) drawer.current?.close(); };
    const adminId = mobile ? 'mobile-admin-links' : 'desktop-admin-links';
    const renderLink = ([href, label, Icon, active]: (typeof primaryLinks | typeof adminLinks)[number]) =>
      <a key={href} aria-current={active ? 'page' : undefined} href={'#' + href}
        aria-label={label} title={href === '/inbox' && inboxTotal ? label + ' · ' + i.count(inboxTotal) : label}
        aria-description={href === '/inbox' && inboxTotal ? i.count(inboxTotal) : undefined}
        onClick={close}><Icon aria-hidden="true" /><span>{label}</span>
        {href === '/inbox' && inboxTotal > 0 && <small className="nav-count" aria-hidden="true">{inboxTotal > 99 ? '99+' : inboxTotal}</small>}
      </a>;
    return <nav className="sidebar-nav" aria-label={library.name}>
      <div className="nav-scroll">
        <div className="nav-group">
          {primaryLinks.map(renderLink)}
          <button type="button" className="quiet nav-admin" aria-label={o.administration} title={o.administration}
            aria-controls={adminId} aria-expanded={adminOpen} data-current={adminLinks.some(link => link[3])}
            onClick={() => {
              setAdminOpen(!adminOpen);
              localStorage.setItem('talera-admin', adminOpen ? 'collapsed' : 'expanded');
            }}>
            <SlidersHorizontal aria-hidden="true" /><span>{o.administration}</span>
            {adminOpen ? <ChevronDown className="nav-chevron" aria-hidden="true" /> : <ChevronRight className="nav-chevron" aria-hidden="true" />}
          </button>
          <div id={adminId} className="nav-group nav-admin-links" hidden={!adminOpen}>{adminLinks.map(renderLink)}</div>
        </div>
      </div>
      <div className="nav-group nav-bottom">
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
    : section === 'new-book' ? '/books' : section === 'new-source' ? '/sources'
    : section === 'inbox' ? '/inbox'
    : section === 'collections' ? (sub === 'edit' ? '/collections/' + id : '/collections') : '/';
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
    <main className={'library-content' + (['/', '/archive'].includes(route)
      || (section === 'collections' && id && id !== 'new' && !sub) ? ' catalog-content' : '')} key={path} tabIndex={-1}>
      <div className="workspace-head">
        <h1><UserRound aria-hidden="true" />{library.name}</h1>
        {!['/', '/archive', '/books', '/sources', '/settings', '/collections', '/inbox'].includes(route) && <Link to={back} className="back"><ChevronLeft aria-hidden="true" />{t.back}</Link>}
      </div>
      {view}
    </main>
  </div>;
}
