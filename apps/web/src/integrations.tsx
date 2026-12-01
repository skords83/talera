import { useRef, useState } from 'react';
import { Copy, Unplug } from 'lucide-react';
import type { McpScope } from '@talera/domain';
import { api, useRemote } from './library-api.js';
import { integrationText as t, strings } from './strings.js';

type Client = { name: string; scopes: McpScope[]; redirectUri: string };
type Connection = Client & { id: string; authorizedAt: string; lastUsedAt: string | null };
type Integrations = { enabled: boolean; endpoint: string; connections: Connection[] };
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const format = (value: string) => date.format(new Date(value));

export function IntegrationSettings() {
  const result = useRemote<Integrations>('/integrations');
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<Connection>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function revoke() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/integrations/' + selected.id, 'DELETE');
      dialog.current?.close();
      setStatus(t.revoked);
      result.reload();
    } catch {
      setError(t.saveError);
    } finally {
      setBusy(false);
    }
  }

  return <section className="settings-panel integrations-panel" aria-labelledby="integrations-title">
    <h3 id="integrations-title">{t.title}</h3>
    {status && <p role="status">{status}</p>}
    {result.error && <p role="alert">{t.loadError}</p>}
    {!result.data && !result.error && <p role="status">{strings.loading}</p>}
    {result.data && <>
      <p>{result.data.enabled ? t.enabled : t.disabled}</p>
      {result.data.enabled && <>
        <label>{t.endpoint}<input readOnly value={result.data.endpoint} /></label>
        <div className="actions"><button type="button" className="quiet" onClick={async () => {
          try {
            await navigator.clipboard.writeText(result.data!.endpoint);
            setStatus(t.copied);
          } catch { setStatus(t.copyError); }
        }}><Copy aria-hidden="true" />{t.copy}</button></div>
      </>}
      <h4>{t.connections}</h4>
      {!result.data.connections.length && <p>{t.empty}</p>}
      {result.data.connections.map(client => <article key={client.id} className="integration-client">
        <h5>{client.name}</h5>
        <p>{new URL(client.redirectUri).host}</p>
        <ul>{client.scopes.map(scope => <li key={scope}>{t.scopeLabels[scope]}</li>)}</ul>
        <dl><dt>{t.authorized}</dt><dd>{format(client.authorizedAt)}</dd>
          <dt>{t.lastUsed}</dt><dd>{client.lastUsedAt ? format(client.lastUsedAt) : t.never}</dd></dl>
        <button type="button" className="quiet" onClick={() => {
          select(client);
          setError('');
          dialog.current?.showModal();
        }}><Unplug aria-hidden="true" />{t.revoke}</button>
      </article>)}
      {result.data.enabled && <details><summary>{t.guide}</summary><ol>{t.steps.map(step => <li key={step}>{step}</li>)}</ol></details>}
    </>}
    <dialog ref={dialog} className="term-dialog" aria-labelledby="revoke-title" onCancel={event => {
      if (busy) event.preventDefault();
    }}>
      <h3 id="revoke-title">{t.revokeTitle}</h3>
      <p>{selected?.name}</p><p>{t.revokeMessage}</p>
      {error && <p role="alert">{error}</p>}
      <div className="actions"><button className="quiet" type="button" autoFocus disabled={busy}
        onClick={() => dialog.current?.close()}>{t.cancel}</button>
        <button type="button" disabled={busy} onClick={() => void revoke()}>{t.revoke}</button></div>
    </dialog>
  </section>;
}

export function IntegrationConsent({ query }: { query: string }) {
  const pending = useRemote<Client>('/integrations/consent?' + query);
  return <section className="settings-panel integrations-panel">
    <h2>{t.consent}</h2>
    {pending.error ? <p role="alert">{t.consentError}</p>
      : pending.data ? <ConsentForm client={pending.data} query={query} />
        : <p role="status">{strings.loading}</p>}
  </section>;
}

function ConsentForm({ client, query }: { client: Client; query: string }) {
  const [selected, setSelected] = useState(client.scopes.filter(scope => scope.endsWith(':read')));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function submit(scopes: McpScope[] | null) {
    setBusy(true);
    setError(false);
    try {
      const request: Record<string, string> = {};
      new URLSearchParams(query).forEach((value, key) => { request[key] = value; });
      const result = await api<{ redirect: string }>('/integrations/consent', 'POST', {
        request, scopes,
      });
      window.location.assign(result.redirect);
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  return <form onSubmit={event => { event.preventDefault(); void submit(selected); }}>
    <h3>{client.name}</h3>
    <p>{t.destination} · {new URL(client.redirectUri).host}</p>
    <p>{t.grantWarning}</p>
    {client.scopes.map(scope => <label key={scope} className="integration-check">
      <input type="checkbox" checked={selected.includes(scope)} disabled={busy} onChange={event => {
        setSelected(event.target.checked ? [...selected, scope] : selected.filter(item => item !== scope));
      }} />{t.scopeLabels[scope]}
    </label>)}
    {error && <p role="alert">{t.saveError}</p>}
    <div className="actions"><button type="button" className="quiet" disabled={busy} onClick={() => void submit(null)}>{t.deny}</button>
      <button disabled={busy || !selected.length}>{t.allow}</button></div>
  </form>;
}
