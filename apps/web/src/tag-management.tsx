import { useState } from 'react';
import type { TagDetails, TagMatch, TagMergePreview, TagReferences, Term } from '@talera/domain';
import { api, useRemote } from './library-api.js';
import { termChoices } from './organization-controls.js';
import { libraryText as t, organizationText as o, strings, tagText as w } from './strings.js';

export function TagMatchList({ matches }: { matches: TagMatch[] }) {
  return <ul>{matches.map(match => <li key={match.id}>{match.name} · {match.groupName ?? o.ungrouped} ·
    {' '}{w.match[match.match]}{match.matchedName !== match.name && ' · ' + match.matchedName}</li>)}</ul>;
}

function ReferenceList({ references }: { references: TagReferences }) {
  return <>
    <p className="metadata">{w.usageCount(references.stories.length, references.versions.length)}</p>
    <ul>{references.stories.map(story => <li key={story.id}><a href={'#/stories/' + story.id}>{story.title}</a></li>)}
      {references.versions.map(version => <li key={version.id}>
        <a href={'#/stories/' + version.storyId + '/versions/' + version.id}>{version.title || w.referenceVersion}</a>
        {' · '}{references.stories.find(story => story.id === version.storyId)?.title}
      </li>)}
    </ul>
  </>;
}

export function TagUsage({ tag }: { tag: TagDetails }) {
  const [open, setOpen] = useState(false);
  const references = useRemote<TagReferences>(open ? '/taxonomy/tags/' + tag.id + '/references' : null);
  const [similarOpen, setSimilarOpen] = useState(false);
  const similar = useRemote<TagMatch[]>(similarOpen ? '/taxonomy/tags/search' : null, JSON.stringify({ q: tag.name }));
  const similarTags = similar.data?.filter(match => match.id !== tag.id).slice(0, 8);
  return <div className="tag-usage">
    <small className="metadata">{w.usageCount(tag.usageCount, tag.versionCount)}</small>
    {tag.synonyms.length > 0 && <small className="metadata">{w.alternativeNames} · {tag.synonyms.join(', ')}</small>}
    <div className="tag-row-details">
      {tag.usageCount > 0 && <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>{w.references}</summary>
        {references.data ? <ReferenceList references={references.data} /> : <p role="status">{references.error ?? strings.loading}</p>}
      </details>}
      <details onToggle={event => setSimilarOpen(event.currentTarget.open)}>
        <summary>{w.overlaps}</summary>
        {similarTags ? similarTags.length ? <TagMatchList matches={similarTags} /> : <p>{o.noMatches}</p>
          : <p role="status">{similar.error ?? strings.loading}</p>}
      </details>
    </div>
  </div>;
}

export function TagMergeForm({ term, terms, run, done }: {
  term: Term; terms: Term[]; run: (action: () => Promise<void>) => Promise<void>; done: () => void;
}) {
  const [into, setInto] = useState('');
  const [extraSources, setExtraSources] = useState<string[]>([]);
  const [keepNames, setKeepNames] = useState(false);
  const [crossGroupFingerprint, setCrossGroupFingerprint] = useState('');
  const [confirmFingerprint, setConfirmFingerprint] = useState('');
  const selection = { sources: [term.id, ...extraSources], into, keepNames };
  const result = useRemote<TagMergePreview>(into ? '/taxonomy/tags/merge-preview' : null, JSON.stringify(selection));
  const preview = result.data;
  const allowCrossGroup = Boolean(preview && crossGroupFingerprint === preview.fingerprint);
  const choices = termChoices(terms, 'tag');
  return <div className="merge-form">
    <label>{o.destination}<select value={into} onChange={event => {
      setInto(event.target.value);
      setExtraSources(current => current.filter(id => id !== event.target.value));
    }}>
      <option value="">—</option>
      {choices.filter(choice => choice.id !== term.id).map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
    </select></label>
    {into && <>
      <label>{w.extraSource}<select value="" disabled={extraSources.length >= 9}
        onChange={event => setExtraSources([...extraSources, event.target.value])}>
        <option value="">—</option>
        {choices.filter(choice => !selection.sources.includes(choice.id) && choice.id !== into).map(choice =>
          <option key={choice.id} value={choice.id}>{choice.label}</option>)}
      </select></label>
      {extraSources.map(id => <button type="button" className="quiet" key={id}
        onClick={() => setExtraSources(extraSources.filter(source => source !== id))}>
        {t.removeEntry(choices.find(choice => choice.id === id)?.label ?? o.missing)}
      </button>)}
      <label className="check"><input type="checkbox" checked={keepNames} onChange={event => setKeepNames(event.target.checked)} />{w.keepNames}</label>
      {preview ? <div className="tag-merge-preview">
        <h4>{w.mergePreview}</h4>
        <p>{w.mergeInto} · {preview.target.name} ({preview.target.groupName ?? o.ungrouped})</p>
        <p>{w.mergeFrom} · {preview.sources.map(source => `${source.name} (${source.groupName ?? o.ungrouped})`).join(', ')}</p>
        <ReferenceList references={preview} />
        <p>{w.alternativeNames} · {preview.synonyms.join(', ') || w.none}</p>
        <p>{w.collections} · {preview.collections.map(item => item.name).join(', ') || w.none}</p>
        {preview.collections.length > 0 && <p className="metadata">{w.filtersNote}</p>}
        {preview.conflicts.length > 0 && <p role="alert">{w.conflicts} · {preview.conflicts.join(', ')}</p>}
        {preview.crossGroup && <label className="check"><input type="checkbox" checked={allowCrossGroup}
          onChange={event => setCrossGroupFingerprint(event.target.checked ? preview.fingerprint : '')} />{w.crossGroup}</label>}
      </div> : <p role="status">{result.error ?? strings.loading}</p>}
      {preview && confirmFingerprint === preview.fingerprint ? <div className="tag-confirmation">
        <p role="status">{o.confirmMerge(preview.sources.map(source => source.name).join(', '), preview.target.name)}</p>
        <div className="actions">
          <button type="button" className="quiet destructive" disabled={preview.crossGroup && !allowCrossGroup}
            onClick={() => void run(async () => {
              try {
                await api('/taxonomy/tags/merge', 'POST', { selection, fingerprint: preview.fingerprint, confirmed: true, allowCrossGroup });
                done();
              } catch (error) {
                setConfirmFingerprint('');
                setCrossGroupFingerprint('');
                result.reload();
                throw error;
              }
            })}>{w.confirmMerge}</button>
          <button type="button" className="quiet" onClick={() => setConfirmFingerprint('')}>{t.cancel}</button>
        </div>
      </div> : <button type="button" disabled={!preview || !!preview.conflicts.length || preview.crossGroup && !allowCrossGroup}
        onClick={() => setConfirmFingerprint(preview?.fingerprint ?? '')}>{o.merge}</button>}
    </>}
  </div>;
}
