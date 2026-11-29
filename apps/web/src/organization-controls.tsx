import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CatalogFilter, Collection, Term } from '@talera/domain';
import { catalogFilter } from '@talera/domain';
import { X } from 'lucide-react';
import { useRemote } from './library-api.js';
import { libraryText as t, organizationText as o, strings } from './strings.js';

export type Choice = { id: string; label: string };
export type FilterOptions = { terms: Term[]; collections: Collection[]; sources: Choice[] };
export const emptyFilter = catalogFilter.parse({});

export function termLabel(term: Term, byId: ReadonlyMap<string, Term>) {
  const parts = [term.name];
  for (let parent = term.parentId; parent;) {
    const ancestor = byId.get(parent);
    if (!ancestor) break;
    parts.unshift(ancestor.name);
    parent = ancestor.parentId;
  }
  return parts.join(' / ') + (term.unclassified ? ' · ' + o.unclassified : '');
}

export function termChoices(terms: Term[], kind: Term['kind']) {
  const byId = new Map(terms.map(item => [item.id, item]));
  return terms.filter(term => term.kind === kind)
    .map(term => ({ id: term.id, label: termLabel(term, byId) }))
    .sort((left, right) => left.label.localeCompare(right.label, 'de'));
}

export function useFilterOptions() {
  return useRemote<FilterOptions>('/catalog/options');
}

const normalized = (text: string) => text.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replaceAll('ß', 'ss');

function Check({ children, checked, change, disabled }: {
  children: ReactNode; checked: boolean; change: (checked: boolean) => void; disabled?: boolean;
}) {
  return <label className="check filter-check"><input type="checkbox" checked={checked} disabled={disabled}
    onChange={event => change(event.target.checked)} />{children}</label>;
}

export function ChoiceList({ label, choices, selected, change, initialOpen = false, limit = 100 }: {
  label: string; choices: Choice[]; selected: string[]; change: (ids: string[]) => void; initialOpen?: boolean; limit?: number;
}) {
  const [query, setQuery] = useState('');
  const shown = choices.filter(choice => selected.includes(choice.id) || normalized(choice.label).includes(normalized(query.trim())));
  return <details className="filter-group" open={initialOpen || undefined}>
    <summary>{label}{selected.length > 0 && <span className="filter-number">{selected.length}</span>}</summary>
    {choices.length > 7 && <input type="search" aria-label={o.termSearch(label)} placeholder={o.termSearch(label)}
      value={query} onChange={event => setQuery(event.target.value)} />}
    <div className="filter-options">
      {shown.length ? shown.map(choice => <Check key={choice.id} checked={selected.includes(choice.id)}
        disabled={selected.length >= limit && !selected.includes(choice.id)}
        change={active => change(active ? [...selected, choice.id] : selected.filter(id => id !== choice.id))}>{choice.label}</Check>)
        : <p className="metadata">{choices.length ? o.noMatches : o.empty}</p>}
    </div>
  </details>;
}

export function TermPicker({ label, choices, selected, change }: {
  label: string; choices: Choice[]; selected: string[]; change: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const suggestions = choices.filter(choice => !selected.includes(choice.id) && normalized(choice.label).includes(normalized(query.trim()))).slice(0, 12);
  function add(id: string) {
    change([...selected, id]);
    setQuery('');
  }
  return <fieldset className="term-picker">
    <legend>{label}</legend>
    <div className="filter-chips">
      {selected.map(id => {
        const name = choices.find(choice => choice.id === id)?.label ?? o.missing;
        return <button type="button" className="quiet filter-chip" key={id} aria-label={t.removeEntry(name)}
          onClick={() => change(selected.filter(value => value !== id))}>{name}<X aria-hidden="true" /></button>;
      })}
    </div>
    <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <input ref={input} type="search" aria-label={o.termSearch(label)} placeholder={o.termSearch(label)} value={query}
        onFocus={() => setOpen(true)} onChange={event => { setQuery(event.target.value); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape') setOpen(false);
          if (event.key === 'Enter' && open && suggestions.length) { event.preventDefault(); add(suggestions[0].id); }
        }} disabled={selected.length >= 100} />
      {open && <div className="term-suggestions" aria-label={label}>
        {suggestions.length ? suggestions.map(choice => <button type="button" className="quiet" key={choice.id}
          onClick={() => { input.current?.focus(); add(choice.id); }}>{choice.label}</button>) : <p className="metadata">{choices.length ? o.noMatches : o.empty}</p>}
      </div>}
    </div>
  </fieldset>;
}

export function Classification<T extends { originIds?: string[]; cultureIds?: string[]; tagIds?: string[] }>({ value, change }: {
  value: T; change: (value: T) => void;
}) {
  const result = useRemote<Term[]>('/taxonomy');
  const terms = result.data ?? [];
  if (result.error) return <p role="alert">{result.error} <button type="button" onClick={result.reload}>{strings.retry}</button></p>;
  if (!result.data) return <p role="status">{strings.loading}</p>;
  return <div className="classification-input">
    {([['originIds', 'origin', o.origins], ['cultureIds', 'culture', o.cultures], ['tagIds', 'tag', o.tags]] as const).map(([key, kind, label]) =>
      <TermPicker key={key} label={label} choices={termChoices(terms, kind)} selected={value[key] ?? []}
        change={ids => change({ ...value, [key]: ids })} />)}
  </div>;
}

export function ClassificationText({ value }: { value: { originIds?: string[]; cultureIds?: string[]; tagIds?: string[] } }) {
  const { data } = useRemote<Term[]>('/taxonomy');
  const byId = new Map(data?.map(item => [item.id, item]));
  const ids = [...value.originIds ?? [], ...value.cultureIds ?? [], ...value.tagIds ?? []];
  const labels = ids.flatMap(id => {
    const term = byId.get(id);
    return term ? [termLabel(term, byId)] : [];
  });
  return labels.length ? <p className="metadata">{labels.join(' · ')}</p> : null;
}

export function SortControls({ filter, change }: { filter: CatalogFilter; change: (filter: CatalogFilter) => void }) {
  return <div className="sort-controls">
    <label>{o.order}<select value={filter.sort} onChange={event => change({ ...filter, sort: event.target.value as CatalogFilter['sort'] })}>
      {Object.entries(o.sort).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
    </select></label>
    <button type="button" className="quiet" aria-pressed={filter.descending}
      onClick={() => change({ ...filter, descending: !filter.descending })}>{filter.descending ? o.descending : o.ascending}</button>
  </div>;
}

export function Filters({ filter, change, options, fixedStatus, fixedFavorite }: {
  filter: CatalogFilter; change: (filter: CatalogFilter) => void; options: FilterOptions;
  fixedStatus?: boolean; fixedFavorite?: boolean;
}) {
  const { terms, collections, sources } = options;
  const update = <K extends keyof CatalogFilter>(key: K, value: CatalogFilter[K]) => change({ ...filter, [key]: value });
  const groups = [...terms.filter(term => term.kind === 'group'), null];
  const tagsByGroup = new Map<string | null, Term[]>();
  for (const tag of terms.filter(term => term.kind === 'tag')) {
    const tags = tagsByGroup.get(tag.parentId) ?? [];
    tags.push(tag);
    tagsByGroup.set(tag.parentId, tags);
  }
  const bounds = (minDuration?: number, maxDuration?: number) => change({ ...filter, minDuration, maxDuration });
  function bound(key: 'minDuration' | 'maxDuration', value: number) {
    const seconds = Number.isFinite(value) ? Math.max(0, Math.min(86400, Math.round(value * 60))) : undefined;
    update(key, seconds);
  }
  return <div className="filter-controls">
    {!fixedFavorite && <Check checked={filter.favorite} change={value => update('favorite', value)}>{o.favorites}</Check>}
    {!fixedStatus && <ChoiceList label={t.status} choices={Object.entries(t.statusNames).map(([id, label]) => ({ id, label }))}
      selected={filter.statuses} change={ids => update('statuses', ids as CatalogFilter['statuses'])} initialOpen />}
    <ChoiceList label={o.origins} choices={termChoices(terms, 'origin')} selected={filter.origins} change={ids => update('origins', ids)} />
    <ChoiceList label={o.cultures} choices={termChoices(terms, 'culture')} selected={filter.cultures} change={ids => update('cultures', ids)} />
    <details className="filter-group"><summary>{o.tags}{filter.tags.length > 0 && <span className="filter-number">{filter.tags.length}</span>}</summary>
      {groups.map(group => {
        const tags = tagsByGroup.get(group?.id ?? null);
        if (!tags?.length) return null;
        const ids = new Set(tags.map(tag => tag.id));
        return <div key={group?.id ?? 'ungrouped'}>
          <ChoiceList label={group?.name ?? o.ungrouped} choices={tags.map(tag => ({ id: tag.id, label: tag.name }))}
            selected={filter.tags.filter(id => ids.has(id))} change={next => {
              const tags = [...filter.tags.filter(id => !ids.has(id)), ...next];
              if (tags.length <= 100) update('tags', tags);
            }} />
          {group?.standardKey === 'theme' && <Check checked={filter.themesAll} change={value => update('themesAll', value)}>{o.themesAll}</Check>}
        </div>;
      })}
      {!terms.some(term => term.kind === 'tag') && <p className="metadata">{o.empty}</p>}
    </details>
    <details className="filter-group"><summary>{o.duration}</summary>
      <div className="duration-shortcuts">
        {([[o.short, undefined, 300], [o.medium, 300, 900], [o.long, 900, undefined]] as const).map(([label, min, max]) =>
          <button key={label} type="button" className="quiet" aria-pressed={filter.minDuration === min && filter.maxDuration === max}
            onClick={() => bounds(min, max)}>{label}</button>)}
      </div>
      <div className="duration-bounds">
        <label>{o.min}<input type="number" min={0} max={1440} step="any" value={filter.minDuration === undefined ? '' : filter.minDuration / 60}
          onChange={event => bound('minDuration', event.target.valueAsNumber)} /></label>
        <label>{o.max}<input type="number" min={0} max={1440} step="any" value={filter.maxDuration === undefined ? '' : filter.maxDuration / 60}
          onChange={event => bound('maxDuration', event.target.valueAsNumber)} /></label>
      </div>
      <Check checked={filter.unknownDuration} change={value => update('unknownDuration', value)}>{o.unknownDuration}</Check>
    </details>
    <ChoiceList label={t.sourcesGroup} choices={[{ id: 'unknown', label: t.unknown }, ...sources]}
      selected={[...filter.sources, ...filter.unknownSource ? ['unknown'] : []]}
      change={ids => change({ ...filter, sources: ids.filter(id => id !== 'unknown'), unknownSource: ids.includes('unknown') })} />
    <ChoiceList label={o.collections} choices={collections.map(collection => ({ id: collection.id, label: collection.name }))}
      selected={filter.collections} change={ids => update('collections', ids)} />
  </div>;
}

export function ActiveFilters({ filter, change, options }: { filter: CatalogFilter; change: (filter: CatalogFilter) => void; options: FilterOptions }) {
  const chips: { key: string; label: string; remove: () => void }[] = [];
  const add = (key: string, label: string, patch: Partial<CatalogFilter>) =>
    chips.push({ key, label, remove: () => change({ ...filter, ...patch }) });
  if (filter.q.trim()) add('q', filter.q.trim(), { q: '' });
  for (const status of filter.statuses) add(status, t.statusNames[status], { statuses: filter.statuses.filter(item => item !== status) });
  if (filter.favorite) add('favorite', o.favorites, { favorite: false });
  if (filter.themesAll) add('themesAll', o.themesAll, { themesAll: false });
  if (filter.unknownDuration) add('unknownDuration', o.unknownDuration, { unknownDuration: false });
  if (filter.unknownSource) add('unknownSource', t.unknown, { unknownSource: false });
  if (filter.minDuration !== undefined || filter.maxDuration !== undefined)
    add('duration', o.range(filter.minDuration, filter.maxDuration), { minDuration: undefined, maxDuration: undefined });
  const choices = {
    origins: termChoices(options.terms, 'origin'), cultures: termChoices(options.terms, 'culture'),
    tags: termChoices(options.terms, 'tag'), sources: options.sources,
    collections: options.collections.map(collection => ({ id: collection.id, label: collection.name })),
  };
  for (const key of ['origins', 'cultures', 'tags', 'sources', 'collections'] as const)
    for (const id of filter[key]) add(id, choices[key].find(item => item.id === id)?.label ?? o.missing,
      { [key]: filter[key].filter(item => item !== id) });
  return chips.length ? <div className="filter-chips" aria-label={o.active}>
    {chips.map(chip => <button type="button" className="quiet filter-chip" key={chip.key}
      aria-label={t.removeEntry(chip.label)} onClick={chip.remove}>{chip.label}<X aria-hidden="true" /></button>)}
    <button type="button" className="quiet" onClick={() => change({ ...emptyFilter, sort: filter.sort, descending: filter.descending })}>{o.reset}</button>
  </div> : null;
}
