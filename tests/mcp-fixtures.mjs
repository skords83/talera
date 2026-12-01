import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';

export const fixtureRedirect = 'http://127.0.0.1:9292/callback';
export const allScopes = ['library:read', 'library:write', 'inbox:read', 'inbox:write', 'inbox:promote', 'attachments:read', 'attachments:write'];

export async function register(origin, redirect = fixtureRedirect) {
  const response = await fetch(origin + '/oauth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'Fiktiver MCP-Client', redirect_uris: [redirect], token_endpoint_auth_method: 'none' }),
  });
  assert.equal(response.status, 201);
  return response.json();
}

export function authorization(origin, client, scopes = allScopes) {
  const verifier = randomBytes(32).toString('base64url');
  const request = {
    response_type: 'code', client_id: client.client_id, redirect_uri: client.redirect_uris[0], state: 'fixture-state',
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    scope: scopes.join(' '), resource: origin + '/mcp',
  };
  return { request, verifier, url: origin + '/oauth/authorize?' + new URLSearchParams(request) };
}

export function exchange(origin, data) {
  return fetch(origin + '/oauth/token', { method: 'POST', body: new URLSearchParams(data) });
}

export async function authorize(origin, cookie, scopes = allScopes) {
  const client = await register(origin);
  const auth = authorization(origin, client, scopes);
  const page = await fetch(auth.url, { redirect: 'manual' });
  assert.equal(page.status, 302);
  assert.match(page.headers.get('location'), /^\/#\/authorize\?/);
  const consent = await fetch(origin + '/api/v1/integrations/consent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', origin, cookie },
    body: JSON.stringify({ request: auth.request, scopes }),
  });
  assert.equal(consent.status, 200);
  const redirect = new URL((await consent.json()).redirect);
  assert.equal(redirect.searchParams.get('iss'), origin);
  assert.equal(redirect.searchParams.get('state'), auth.request.state);
  const codeRequest = {
    client_id: client.client_id, grant_type: 'authorization_code', resource: auth.request.resource,
    code: redirect.searchParams.get('code'), redirect_uri: auth.request.redirect_uri, code_verifier: auth.verifier,
  };
  assert.equal((await exchange(origin, { ...codeRequest, code_verifier: 'X'.repeat(43) })).status, 400);
  const response = await exchange(origin, codeRequest);
  assert.equal(response.status, 200);
  assert.equal((await exchange(origin, codeRequest)).status, 400);
  return { client, ...await response.json() };
}

export async function rpc(origin, method, params, token, headers = {}) {
  const response = await fetch(origin + '/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return response;
}
