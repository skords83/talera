import { useState } from 'react';
import type { FormEvent } from 'react';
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

function TermForm({ kind, term, terms, done }: {
  kind: Term['kind']; term?: Term; terms: Term[]; done: () => void;
}) {
  const [name, setName] = useState(term?.name ?? '');
  const [parentId, setParentId] = useState(term?.parentId ?? '');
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

const taxonomyNames = { tag: o.tags, group: o.groups, origin: o.origins, culture: o.cultures };
export function TaxonomyView({ kind }: { kind: Term['kind'] }) {
  const result = useRemote<Term[]>('/taxonomy');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string>();
  const [formVersion, setFormVersion] = useState(0);
  function done() {
    setEditing(undefined);
    setFormVersion(value => value + 1);
    result.reload();
  }
  const terms = result.data ?? [];
  const byId = new Map(terms.map(term => [term.id, term]));
  const choices = termChoices(terms, kind).filter(option => option.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <h2>{taxonomyNames[kind]}</h2>
    {kind === 'tag' || kind === 'group' ? <div className="actions taxonomy-tabs">
      <a href="#/taxonomy/tag" aria-current={kind === 'tag' ? 'page' : undefined}>{o.tags}</a>
      <a href="#/taxonomy/group" aria-current={kind === 'group' ? 'page' : undefined}>{o.groups}</a>
    </div> : null}
    {result.error ? <p role="alert">{result.error} <button onClick={result.reload}>{strings.retry}</button></p>
      : !result.data ? <p role="status">{strings.loading}</p> : <div className="management-layout">
        <section className="form-section">
          <h3>{o.add}</h3>
          <TermForm key={formVersion} kind={kind} terms={terms} done={done} />
        </section>
        <section className="form-section">
          <h3>{taxonomyNames[kind]}</h3>
          <input type="search" aria-label={o.termSearch(taxonomyNames[kind])} placeholder={o.termSearch(taxonomyNames[kind])}
            value={query} onChange={event => setQuery(event.target.value)} />
          {choices.length ? <ul className="management-list">{choices.map(choice => {
            const term = byId.get(choice.id)!;
            return <li key={term.id}>
              <div className="management-row"><span>{choice.label}</span>
                <button className="quiet" aria-expanded={editing === term.id} onClick={() => setEditing(editing === term.id ? undefined : term.id)}>{t.edit}</button></div>
              {editing === term.id && <TermForm kind={kind} term={term} terms={terms} done={done} />}
            </li>;
          })}</ul> : <p className="metadata">{query ? o.noMatches : o.empty}</p>}
        </section>
      </div>}
  </>;
}

export function CollectionsView({ id, create, guard }: { id?: string; create?: boolean; guard: (dirty: boolean) => void }) {
  const result = useFilterOptions();
  const [query, setQuery] = useState('');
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
    <section className="form-section">
      <input type="search" aria-label={o.termSearch(o.collections)} placeholder={o.termSearch(o.collections)} value={query}
        onChange={event => setQuery(event.target.value)} />
      {visible.length ? <ul className="management-list">{visible.map(item => <li className="management-row" key={item.id}>
        <div><a href={'#/collections/' + item.id}>{item.name}</a><p className="metadata">{item.filter ? o.dynamic : o.manual}</p></div>
        <a href={'#/collections/' + item.id + '/edit'} aria-label={o.editCollection + ' · ' + item.name}>{t.edit}</a>
      </li>)}</ul> : <p className="metadata">{options.collections.length ? o.noMatches : o.empty}</p>}
    </section>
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
  const invalid = filter.minDuration !== undefined && filter.maxDuration !== undefined && filter.minDuration > filter.maxDuration;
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
    <form className="organization-form form-section" onSubmit={submit}>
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
      </fieldset>
      {action.error && <p role="alert">{action.error}</p>}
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
