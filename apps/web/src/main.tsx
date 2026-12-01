import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { credentials, librarySchema } from '@talera/domain';
import type { Library } from '@talera/domain';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/lora/latin-500.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-400-italic.css';
import './style.css';
import { LibraryView } from './library-view.js';
import { integrationText, strings as t } from './strings.js';

type View = { mode: 'loading' | 'login' | 'unavailable' } | { mode: 'library'; library: Library };

async function load(): Promise<View> {
  try {
    const reply = await fetch('/api/v1/library');
    if (reply.status === 401) return { mode: 'login' };
    if (reply.ok) return { mode: 'library', library: librarySchema.parse(await reply.json()) };
  } catch {
    return { mode: 'unavailable' };
  }
  return { mode: 'unavailable' };
}

function App() {
  const [view, setView] = useState<View>({ mode: 'loading' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setView({ mode: 'loading' });
    setView(await load());
  }

  useEffect(() => { void refresh(); }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = { login: form.get('login'), password: form.get('password') };
    const input = credentials.safeParse(fields);
    if (!input.success) {
      setError(t.invalid);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const reply = await fetch('/api/v1/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input.data),
      });
      if (reply.ok) await refresh();
      else setError(reply.status === 401 ? t.denied : reply.status === 429 ? t.limited : t.unavailable);
    } catch {
      setError(t.unavailable);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError('');
    try {
      const reply = await fetch('/api/v1/session', { method: 'DELETE' });
      if (!reply.ok) throw new Error();
      setView({ mode: 'login' });
    } catch {
      setError(t.unavailable);
    } finally {
      setBusy(false);
    }
  }

  if (view.mode === 'library') return <>
    <LibraryView library={view.library} busy={busy} logout={() => void signOut()} />
    {error && <p role="alert">{error}</p>}
  </>;

  return (
    <div className="shell">
      <header className="wordmark">{t.brand}</header>
      <main className="surface">
        {view.mode === 'loading' && <p role="status">{t.loading}</p>}
        {view.mode === 'unavailable' && <>
          <h1>{t.unavailable}</h1>
          <button onClick={refresh}>{t.retry}</button>
        </>}
        {view.mode === 'login' && <>
          <h1>{t.title}</h1>
          {window.location.hash.startsWith('#/authorize?') && <p>{integrationText.consentLogin}</p>}
          <form onSubmit={signIn} aria-busy={busy}>
            <label>{t.login}<input name="login" autoComplete="username" required maxLength={64} /></label>
            <label>{t.password}<input name="password" type="password" autoComplete="current-password" required maxLength={256} /></label>
            <button disabled={busy}>{t.title}</button>
          </form>
        </>}
        {error && <p role="alert">{error}</p>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
