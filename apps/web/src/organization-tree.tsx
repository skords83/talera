import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Term } from '@talera/domain';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { organizationText as o } from './strings.js';

export const normalized = (text: string) => text.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replaceAll('ß', 'ss');

export function groupTags(terms: Term[]) {
  const tags = new Map<string | null, Term[]>();
  for (const term of terms) {
    if (term.kind !== 'tag') continue;
    const group = tags.get(term.parentId) ?? [];
    group.push(term);
    tags.set(term.parentId, group);
  }
  return [...terms.filter(term => term.kind === 'group'), null].map(group => ({
    id: group?.id ?? 'ungrouped', label: group?.name ?? o.ungrouped,
    tags: tags.get(group?.id ?? null) ?? [], isTheme: group?.standardKey === 'theme',
  }));
}

type Branch = { term: Term; children: Branch[]; selected: boolean };

function TreeBranch({ branch, depth, searching, openDepth, render }: {
  branch: Branch; depth: number; searching: boolean; openDepth: number; render: (term: Term) => ReactNode;
}) {
  const [expanded, setExpanded] = useState<boolean>();
  const { term, children, selected } = branch;
  const open = expanded ?? (searching || selected || depth < openDepth);
  return <li>
    <div className="tree-row">
      {children.length > 0 ? <button type="button" className="quiet icon-button tree-toggle" aria-expanded={open}
        aria-label={o.toggleBranch(term.name, open)} onClick={() => setExpanded(!open)}>
        {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
      </button> : <span aria-hidden="true" className="tree-spacer" />}
      {render(term)}
    </div>
    {open && children.length > 0 && <ul className="origin-tree" data-deep={depth >= 4}>{children.map(child =>
      <TreeBranch key={child.term.id} branch={child} depth={depth + 1} searching={searching} openDepth={openDepth} render={render} />)}
    </ul>}
  </li>;
}

export function OriginTree({ terms, query, selected = [], openDepth = 0, render }: {
  terms: Term[]; query: string; selected?: string[]; openDepth?: number; render: (term: Term) => ReactNode;
}) {
  const children = new Map<string | null, Term[]>();
  for (const term of terms) {
    if (term.kind !== 'origin') continue;
    const siblings = children.get(term.parentId) ?? [];
    siblings.push(term);
    children.set(term.parentId, siblings);
  }
  const needle = normalized(query.trim());
  const active = new Set(selected);
  function branches(parent: string | null, path: string): Branch[] {
    return (children.get(parent) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'de')).flatMap(term => {
      const name = normalized(term.name);
      const currentPath = path ? path + ' / ' + name : name;
      const matches = currentPath.includes(needle) || (term.unclassified && normalized(o.unclassified).includes(needle));
      const nested = branches(term.id, currentPath);
      const selected = active.has(term.id) || nested.some(child => child.selected);
      return matches || selected || nested.length ? [{ term, children: nested, selected }] : [];
    });
  }
  const tree = branches(null, '');
  return tree.length ? <ul className="origin-tree" key={needle}>{tree.map(branch =>
    <TreeBranch key={branch.term.id} branch={branch} render={render} depth={0} searching={Boolean(needle)} openDepth={openDepth} />)}
  </ul> : <p className="metadata">{needle ? o.noMatches : o.empty}</p>;
}

export function OriginName({ term }: { term: Term }) {
  return <>{term.name}{term.unclassified && <small className="unclassified">{o.unclassified}</small>}</>;
}
