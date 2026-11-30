import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { catalogFilter } from '@talera/domain';
import { Ellipsis, Folder, SlidersHorizontal, X } from 'lucide-react';
import { groupTags, normalized, OriginName, OriginTree } from './organization-tree.js';
import type { Collection, Term } from '@talera/domain';
import { api, useRemote } from './library-api.js';
import { ActiveFilters, ChoiceList, emptyFilter, Filters, SortControls, termChoices, useFilterOptions } from './organization-controls.js';
import { libraryText as t, organizationText as o, strings } from './strings.js';

function useMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : t.saveError); }
    finally { setBusy(false); }
  }
  return { run, busy, error };
}

function TermForm({ kind, term, terms, done, cancel, parent }: {
  kind: Term['kind']; term?: Term; parent?: string; terms: Term[]; done: () => void; cancel: () => void;
}) {
  const [name, setName] = useState(term?.name ?? '');
  const [parentId, setParentId] = useState(term?.parentId ?? parent ?? '');
  const [mergeId, setMergeId] = useState('');
  const action = useMutation();
  const parentKind = kind === 'origin' ? 'origin' : 'group';
  const childIds = new Set(term ? [term.id] : []);
  if (kind === 'origin' && term) {
    for (let size = 0; size < childIds.size;) {
      size = childIds.size;
      for (const item of terms) if (item.parentId && childIds.has(item.parentId)) childIds.add(item.id);
    }
  }
  const path = '/taxonomy' + (term ? '/' + term.id : '');
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await api(path, term ? 'PUT' : 'POST', { kind, name, parentId: parentId || null, ...(term ? { revision: term.revision } : {}) });
      done();
    });
  }
  return <form className="organization-form" onSubmit={submit}>
    <fieldset disabled={action.busy}>
      <label>{o.name}<input value={name} maxLength={300} required onChange={event => setName(event.target.value)} /></label>
      {(kind === 'origin' || kind === 'tag') && <label>{kind === 'origin' ? o.parent : o.group}
        <select value={parentId} onChange={event => setParentId(event.target.value)}>
          <option value="">{kind === 'origin' ? o.root : o.ungrouped}</option>
          {termChoices(terms, parentKind).filter(option => !childIds.has(option.id)).map(option =>
            <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>}
      <div className="actions">
        <button className="primary">{term ? t.save : o.add}</button>
        <button type="button" className="quiet" onClick={cancel}>{t.cancel}</button>
        {term && !term.standardKey && <button type="button" className="quiet destructive" onClick={() => {
          if (confirm(o.confirmTerm(term.name))) void action.run(async () => {
            await api(path, 'DELETE', { revision: term.revision });
            done();
          });
        }}>{o.delete}</button>}
      </div>
      {term?.kind === 'tag' && <div className="merge-form">
        <label>{o.destination}<select value={mergeId} onChange={event => setMergeId(event.target.value)}>
          <option value="">—</option>
          {termChoices(terms, 'tag').filter(option => option.id !== term.id).map(option =>
            <option key={option.id} value={option.id}>{option.label}</option>)}
        </select></label>
        <button type="button" disabled={!mergeId} onClick={() => {
          const target = terms.find(item => item.id === mergeId);
          if (target && confirm(o.confirmMerge(term.name, target.name))) void action.run(async () => {
            await api(path + '/merge', 'POST', { into: target.id, revision: term.revision, targetRevision: target.revision });
            done();
          });
        }}>{o.merge}</button>
      </div>}
    </fieldset>
    {action.error && <p role="alert">{action.error}</p>}
  </form>;
}

function RowActions({ name, children }: { name: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const label = o.rowActions(name);
  const close = () => { if (details.current) details.current.open = false; };
  return <details className="row-actions" ref={details}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !details.current?.open) return;
      event.stopPropagation();
      close();
      details.current.querySelector('summary')?.focus();
    }}>
    <summary className="icon-button" aria-label={label} title={label}><Ellipsis aria-hidden="true" /></summary>
    <div className="row-menu" onClick={event => {
      if ((event.target as HTMLElement).closest('button, a')) {
        details.current?.querySelector('summary')?.focus();
        close();
      }
    }}>{children}</div>
  </details>;
}

const taxonomyNames = { tag: o.tags, group: o.groups, origin: o.origins, culture: o.cultures };
export function TaxonomyView({ kind }: { kind: Term['kind'] }) {
  const result = useRemote<Term[]>('/taxonomy');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<{ term?: Term; parent?: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const restoreSearch = useRef(false);
  useEffect(() => {
    if (!form || !dialog.current || dialog.current.open) return;
    dialog.current.showModal();
    dialog.current.querySelector('input')?.focus();
  }, [form]);
  useEffect(() => {
    if (result.data && restoreSearch.current) {
      restoreSearch.current = false;
      search.current?.focus();
    }
  }, [result.data]);
  const terms = result.data ?? [];
  const matches = (text: string) => normalized(text).includes(normalized(query.trim()));
  const title = form?.term ? o.editTerm : form?.parent ? o.addChild : o.addTerm[kind];
  function row(term: Term) {
    return <>
      <span>{kind === 'origin' ? <OriginName term={term} /> : term.name}</span>
      <RowActions name={term.name}>
        <button type="button" className="quiet" onClick={() => setForm({ term })}>{t.edit}</button>
        {kind === 'origin' && <button type="button" className="quiet" onClick={() => setForm({ parent: term.id })}>{o.addChild}</button>}
      </RowActions>
    </>;
  }
  function list(items: Term[]) {
    return <ul className="management-list">{items.map(term =>
      <li key={term.id} className="management-row">{row(term)}</li>)}</ul>;
  }
  const groups = kind === 'tag' ? groupTags(terms).flatMap(group => {
    const tags = matches(group.label) ? group.tags : group.tags.filter(tag => matches(tag.name));
    return tags.length ? [{ ...group, tags }] : [];
  }) : [];
  const visible = terms.filter(term => term.kind === kind && matches(term.name));
  return <>
    <div className="section-head page-head"><h2>{taxonomyNames[kind]}</h2>
      <button className="primary" disabled={!result.data} onClick={() => setForm({})}>{o.addTerm[kind]}</button></div>
    {(kind === 'tag' || kind === 'group') && <nav className="actions taxonomy-tabs" aria-label={o.organization}>
      <a href="#/taxonomy/tag" aria-current={kind === 'tag' ? 'page' : undefined}>{o.tags}</a>
      <a href="#/taxonomy/group" aria-current={kind === 'group' ? 'page' : undefined}>{o.groups}</a>
    </nav>}
    {result.error ? <p role="alert">{result.error} <button onClick={result.reload}>{strings.retry}</button></p>
      : !result.data ? <p role="status">{strings.loading}</p> : <div className="taxonomy-content">
        <input ref={search} type="search" aria-label={o.termSearch(taxonomyNames[kind])}
          placeholder={o.termSearch(taxonomyNames[kind])} value={query} onChange={event => setQuery(event.target.value)} />
        {kind === 'origin' ? <OriginTree terms={terms} query={query} openDepth={2} render={row} />
          : kind === 'tag' && groups.length ? groups.map(group => <details key={group.id + query.trim()} className="taxonomy-group" open>
            <summary>{group.label}<span className="filter-number">{group.tags.length}</span></summary>
            {list(group.tags)}
          </details>)
          : kind !== 'tag' && visible.length ? list(visible) : <p className="metadata">{query ? o.noMatches : o.empty}</p>}
      </div>}
    <dialog ref={dialog} className="term-dialog" aria-labelledby="term-dialog-title" onClose={() => setForm(undefined)}>
      {form && <>
        <div className="section-head"><h3 id="term-dialog-title">{title}</h3>
          <button type="button" className="quiet icon-button" aria-label={t.close} onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
        </div>
        <TermForm kind={kind} term={form.term} parent={form.parent} terms={terms} cancel={() => dialog.current?.close()} done={() => {
          dialog.current?.close();
          restoreSearch.current = true;
          result.reload();
        }} />
      </>}
    </dialog>
  </>;
}

export function CollectionsView({ id, create, guard }: { id?: string; create?: boolean; guard: (dirty: boolean) => void }) {
  const result = useFilterOptions();
  const [query, setQuery] = useState('');
  const counts = useRemote<Record<string, number>>(id || create ? null : '/collections/counts');
  if (result.error) return <p role="alert">{result.error} <button onClick={result.reload}>{strings.retry}</button></p>;
  if (!result.data) return <p role="status">{strings.loading}</p>;
  const options = result.data;
  const current = options.collections.find(item => item.id === id);
  if (id && !current) return <p role="alert">{t.loadError}</p>;
  if (create || current) return <CollectionForm collection={current}
    options={{ ...options, collections: options.collections.filter(item => !item.filter && item.id !== id) }} guard={guard} />;
  const visible = options.collections.filter(item => item.name.toLowerCase().includes(query.toLowerCase().trim()));
  return <>
    <div className="section-head page-head"><h2>{o.collections}</h2><a className="button primary" href="#/collections/new">{o.newCollection}</a></div>
    <div className="collections-overview">
      <input type="search" aria-label={o.termSearch(o.collections)} placeholder={o.termSearch(o.collections)} value={query}
        onChange={event => setQuery(event.target.value)} />
      {counts.error && <p role="alert">{counts.error} <button onClick={counts.reload}>{strings.retry}</button></p>}
      {!counts.error && !counts.data && <p role="status">{strings.loading}</p>}
      {visible.length ? <ul className="catalog cards collection-catalog">{visible.map(item => <li key={item.id}>
        <div className="section-head collection-kicker">
          {item.filter ? <SlidersHorizontal aria-hidden="true" /> : <Folder aria-hidden="true" />}
          <RowActions name={item.name}><a href={'#/collections/' + item.id + '/edit'}>{t.edit}</a></RowActions>
        </div>
        <h3><a className="card-link" href={'#/collections/' + item.id}>{item.name}</a></h3>
        <p className="metadata">{item.filter ? o.dynamic : o.manual}
          {counts.data?.[item.id] !== undefined && ' · ' + t.storyCount(counts.data[item.id])}</p>
      </li>)}</ul> : <p className="metadata">{options.collections.length ? o.noMatches : o.empty}</p>}
    </div>
  </>;
}

function CollectionForm({ collection, options, guard }: {
  collection?: Collection; options: NonNullable<ReturnType<typeof useFilterOptions>['data']>; guard: (dirty: boolean) => void;
}) {
  const [name, setName] = useState(collection?.name ?? '');
  const [dynamic, setDynamic] = useState(Boolean(collection?.filter));
  const [filter, setFilter] = useState(collection?.filter?.criteria ?? emptyFilter);
  const action = useMutation();
  const path = '/collections' + (collection ? '/' + collection.id : '');
  const valid = catalogFilter.safeParse(filter);
  const invalid = !valid.success;
  const [previewInput, setPreviewInput] = useState('');
  const input = dynamic && valid.success ? JSON.stringify({ filter: valid.data }) : '';
  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewInput(input), 220);
    return () => window.clearTimeout(timer);
  }, [input]);
  const preview = useRemote<{ total: number }>(input && input === previewInput ? '/catalog/count' : null, previewInput);
  function submit(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      const saved = await api<Collection>(path, collection ? 'PUT' : 'POST', {
        name, filter: dynamic ? { version: 1, criteria: filter } : null, ...(collection ? { revision: collection.revision } : {}),
      });
      guard(false);
      window.location.hash = '/collections/' + saved.id;
    });
  }
  function change(next: typeof filter) { guard(true); setFilter(next); }
  return <>
    <h2>{collection ? o.editCollection : o.newCollection}</h2>
    <form className="organization-form collection-form" onSubmit={submit}>
      <fieldset disabled={action.busy}>
        <label>{o.name}<input required maxLength={300} value={name} onChange={event => { guard(true); setName(event.target.value); }} /></label>
        <label>{o.collectionType}<select disabled={Boolean(collection)} value={dynamic ? 'dynamic' : 'manual'}
          onChange={event => { guard(true); setDynamic(event.target.value === 'dynamic'); }}>
          <option value="manual">{o.manual}</option><option value="dynamic">{o.dynamic}</option>
        </select></label>
        {dynamic && <>
          <label>{o.search}<input type="search" maxLength={160} value={filter.q} onChange={event => change({ ...filter, q: event.target.value })} /></label>
          <SortControls filter={filter} change={change} />
          <ActiveFilters filter={filter} change={change} options={options} />
          <Filters filter={filter} change={change} options={options} />
        </>}
        {dynamic && invalid && <p role="alert">{t.errors.INVALID_INPUT}</p>}
        <div className="collection-form-footer">
          {dynamic && !invalid && (preview.error ? <p role="alert">{preview.error} <button type="button" onClick={preview.reload}>{strings.retry}</button></p>
            : <p className="result-count" role="status">{preview.data ? o.results(preview.data.total) : strings.loading}</p>)}
          {action.error && <p role="alert">{action.error}</p>}
          <div className="actions">
            <button className="primary" disabled={dynamic && invalid}>{t.save}</button>
            <a className="button quiet" href={'#' + path}>{t.cancel}</a>
            {collection && <button type="button" className="quiet destructive" onClick={() => {
              if (confirm(o.confirmCollection(collection.name))) void action.run(async () => {
                await api(path, 'DELETE', { revision: collection.revision });
                guard(false);
                window.location.hash = '/collections';
              });
            }}>{o.delete}</button>}
          </div>
        </div>
      </fieldset>
    </form>
  </>;
}

export function StoryCollections({ storyId }: { storyId: string }) {
  const collections = useRemote<Collection[]>('/collections');
  const memberships = useRemote<{ id: string }[]>('/stories/' + storyId + '/collections');
  const [selection, setSelection] = useState<string[]>();
  const action = useMutation();
  const choices = (collections.data ?? []).filter(item => !item.filter).map(item => ({ id: item.id, label: item.name }));
  const selected = selection ?? memberships.data?.map(item => item.id) ?? [];
  return <section className="story-collections" aria-label={o.memberships}>
    {collections.error || memberships.error ? <p role="alert">{t.loadError}</p>
      : !collections.data || !memberships.data ? <p role="status">{strings.loading}</p>
        : choices.length ? <fieldset disabled={action.busy}>
          <ChoiceList label={o.memberships} limit={Infinity} choices={choices} selected={selected} change={next => void action.run(async () => {
            const id = [...next, ...selected].find(id => next.includes(id) !== selected.includes(id));
            if (!id) return;
            await api('/collections/' + id + '/stories/' + storyId, 'PUT', { included: next.includes(id) });
            setSelection(next);
          })} />
        </fieldset> : <p className="metadata"><a href="#/collections/new">{o.noManual}</a></p>}
    {action.error && <p role="alert">{action.error}</p>}
  </section>;
}
