import { useEffect, useState } from 'react';
import type { Attachment, Source } from '@talera/domain';
import { libraryText as t } from './strings.js';

export type Page<T> = { items: T[]; nextOffset: number | null };

export class ApiError extends Error {
  constructor(readonly code: string) {
    super(t.errors[code] ?? t.saveError);
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch('/api/v1' + path, {
    method,
    ...(body instanceof File ? {
      body, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(body.name), ...headers },
    } : body !== undefined ? {
      body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
    } : {}),
  });
  if (!response.ok) {
    const code = (await response.json().catch(() => ({}))).code;
    throw new ApiError(code);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function useRemote<T>(path: string | null, serializedBody?: string) {
  const key = path === null ? null : path + (serializedBody ?? '');
  const [result, setResult] = useState<{ path?: string; data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    let current = true;
    api<T>(path, serializedBody === undefined ? 'GET' : 'POST', serializedBody === undefined ? undefined : JSON.parse(serializedBody)).then(
      data => { if (current) setResult({ path: key!, data }); },
      () => { if (current) setResult({ path: key!, error: t.loadError }); },
    );
    return () => { current = false; };
  }, [path, key, serializedBody, attempt]);
  return { ...(result.path === key ? result : {}), reload: () => { setResult({}); setAttempt(previous => previous + 1); } };
}

export async function allSources() {
  const sources: Source[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const result: Page<Source> = await api('/sources?offset=' + offset);
    sources.push(...result.items);
    offset = result.nextOffset;
  }
  return sources;
}

export function attachmentUrl(file: Attachment, download = false) {
  return '/api/v1/attachments/' + file.id + (download ? '?download=1' : '');
}
