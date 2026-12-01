import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { id, mcpScopes, type McpScope } from '@talera/domain';
import { sessionActor, sessionToken } from './auth.js';
import { readLibrary, transaction } from './database.js';

const authMethods = ['none', 'client_secret_basic', 'client_secret_post'] as const;
const random = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest();
const opaque = /^[\w-]{43}$/;
const state = z.string().min(1).max(1024).optional();
const scopeList = z.array(z.enum(mcpScopes)).min(1).max(mcpScopes.length);
const authRequest = z.object({
  response_type: z.literal('code'), client_id: id, redirect_uri: z.string().max(2048),
  resource: z.string().max(2048), state,
  code_challenge: z.string().regex(opaque), code_challenge_method: z.literal('S256'),
  scope: z.string().max(256).optional(),
});
const registration = z.object({
  redirect_uris: z.array(z.string().max(2048)).length(1),
  client_name: z.string().trim().min(1).max(100).refine(name => !/\p{C}/u.test(name)).default('MCP-Anwendung'),
  token_endpoint_auth_method: z.enum(authMethods).default('client_secret_basic'),
  grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).optional(),
  response_types: z.tuple([z.literal('code')]).optional(),
});
const exchange = z.object({
  grant_type: z.enum(['authorization_code', 'refresh_token']),
  resource: z.string(), client_id: id.optional(), client_secret: z.string().max(256).optional(),
  redirect_uri: z.string().optional(), code: z.string().regex(opaque).optional(),
  code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/).optional(),
  refresh_token: z.string().regex(opaque).optional(), scope: z.string().max(256).optional(),
});
type Client = { id: string; name: string; redirect_uri: string; auth_method: typeof authMethods[number]; secret_hash: Buffer | null };
export type McpGrant = { id: string; userId: string; clientId: string; scopes: McpScope[] };
export type McpConfig = { enabled: boolean; redirects?: string[]; fileOrigins?: string[] };

export async function activeMcpScope(pool: Pool, grant: McpGrant, scope: McpScope) {
  const match = await pool.query(`SELECT 1 FROM mcp_grants WHERE id=$1 AND access_expires_at>now()
    AND expires_at>now() AND $2=ANY(scopes)`, [grant.id, scope]);
  return Boolean(match.rowCount);
}

export async function markMcpToolUsed(pool: Pool, grant: McpGrant) {
  await pool.query('UPDATE mcp_grants SET last_used_at=now() WHERE id=$1', [grant.id]);
}

const limit = (max: number) => ({ handlerTimeout: 15_000, config: { rateLimit: { max, timeWindow: '1 minute' } } });

export function mountMcpAuth(app: FastifyInstance, pool: Pool, origin: string, config: McpConfig) {
  const resource = origin + '/mcp';
  const metadataPath = '/.well-known/oauth-protected-resource/mcp';
  const challenge = `Bearer resource_metadata="${origin + metadataPath}"`;
  const allowed = new Set(['https://chatgpt.com/connector_platform_oauth_redirect', ...(config.redirects ?? [])]);
  for (const uri of allowed) {
    const url = new URL(uri);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (url.hash || url.username || url.password || !(url.protocol === 'https:' ||
      (loopback && url.protocol === 'http:'))) throw new Error('Ungültiger MCP-OAuth-Redirect');
  }
  const actor = (request: FastifyRequest) => sessionActor(pool, sessionToken(request.headers.cookie, origin.startsWith('https:')));
  const clientById = async (clientId: string) => (await pool.query<Client>(
    'SELECT * FROM mcp_clients WHERE id=$1', [clientId])).rows[0];

  app.get('/api/v1/integrations', async (request, reply) => {
    const user = await actor(request);
    if (!user) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    const { rows } = await pool.query(`SELECT g.id, c.name, c.redirect_uri AS "redirectUri", g.scopes,
      g.created_at AS "authorizedAt", g.last_used_at AS "lastUsedAt"
      FROM mcp_grants g JOIN mcp_clients c ON c.id=g.client_id
      WHERE g.user_id=$1 AND g.resource=$2 AND g.expires_at>now() AND g.access_hash IS NOT NULL
      ORDER BY g.created_at DESC`, [user.userId, resource]);
    return { enabled: config.enabled, endpoint: resource, connections: rows };
  });

  app.delete('/api/v1/integrations/:id', async (request, reply) => {
    const user = await actor(request);
    if (!user) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    const parsed = z.object({ id }).safeParse(request.params);
    if (!parsed.success) return reply.code(400).send({ code: 'INVALID_INPUT' });
    await pool.query(`DELETE FROM mcp_grants g USING mcp_grants selected WHERE selected.id=$1 AND selected.user_id=$2
      AND g.user_id=selected.user_id AND g.client_id=selected.client_id AND g.resource=selected.resource`, [parsed.data.id, user.userId]);
    return reply.code(204).send();
  });
  const authenticate = async (authorization?: string) => {
    const token = /^Bearer ([\w-]{43})$/i.exec(authorization ?? '')?.[1];
    if (!token) return undefined;
    const { rows } = await pool.query<McpGrant>(`SELECT id, user_id AS "userId", client_id AS "clientId", scopes
      FROM mcp_grants WHERE access_hash=$1 AND resource=$2 AND expires_at>now() AND access_expires_at>now()
      AND EXISTS (SELECT 1 FROM mcp_clients WHERE mcp_clients.id=mcp_grants.client_id AND redirect_uri=ANY($3::text[]))`,
    [hash(token), resource, [...allowed]]);
    return rows[0];
  };
  if (!config.enabled) return { authenticate, challenge, resource };

  const protectedMetadata = () => ({ resource, authorization_servers: [origin], scopes_supported: mcpScopes, bearer_methods_supported: ['header'] });
  app.get(metadataPath, protectedMetadata);
  app.get('/.well-known/oauth-protected-resource', protectedMetadata);
  app.get('/.well-known/oauth-authorization-server', () => ({
    issuer: origin, authorization_endpoint: origin + '/oauth/authorize', token_endpoint: origin + '/oauth/token',
    registration_endpoint: origin + '/oauth/register', authorization_response_iss_parameter_supported: true,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: authMethods, code_challenge_methods_supported: ['S256'],
    scopes_supported: mcpScopes,
  }));

  app.post('/oauth/register', limit(20), async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const input = registration.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ error: 'invalid_client_metadata' });
    const { redirect_uris, client_name, token_endpoint_auth_method } = input.data;
    const [redirect] = redirect_uris;
    if (!allowed.has(redirect)) return reply.code(400).send({ error: 'invalid_redirect_uri' });
    const secret = token_endpoint_auth_method === 'none' ? undefined : random();
    const { rows: [client] } = await pool.query<{ id: string }>(`INSERT INTO mcp_clients (name,redirect_uri,auth_method,secret_hash)
      VALUES ($1,$2,$3,$4) RETURNING id`, [client_name, redirect, token_endpoint_auth_method, secret ? hash(secret) : null]);
    return reply.code(201).send({ ...input.data, client_id: client.id,
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}) });
  });

  async function consent(value: unknown) {
    const parsed = authRequest.safeParse(value);
    if (!parsed.success || parsed.data.resource !== resource) return null;
    const input = parsed.data;
    const client = await clientById(input.client_id);
    if (!client || input.redirect_uri !== client.redirect_uri || !allowed.has(client.redirect_uri)) return null;
    const scopes = scopeList.safeParse([...new Set((input.scope ?? 'library:read').split(' '))]);
    return scopes.success ? { input, client, scopes: scopes.data } : null;
  }

  function callback(uri: string, state?: string) {
    const redirect = new URL(uri);
    redirect.searchParams.set('iss', origin);
    if (state !== undefined) redirect.searchParams.set('state', state);
    return redirect;
  }

  app.get('/oauth/authorize', limit(30), async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const pending = await consent(request.query);
    if (!pending) {
      const fields = z.object({ client_id: id, redirect_uri: z.string().max(2048), state }).safeParse(request.query);
      if (fields.success) {
        const input = fields.data;
        const client = await clientById(input.client_id);
        if (client?.redirect_uri === input.redirect_uri && allowed.has(client.redirect_uri)) {
          const redirect = callback(client.redirect_uri, input.state);
          const invalid = authRequest.safeParse(request.query);
          const error = !invalid.success ? 'invalid_request' : invalid.data.resource !== resource ? 'invalid_target' : 'invalid_scope';
          redirect.searchParams.set('error', error);
          return reply.redirect(redirect.href);
        }
      }
      return reply.code(400).type('text/plain').send('Die Autorisierungsanfrage ist ungültig.');
    }
    return reply.redirect('/#/authorize?' + new URLSearchParams(Object.entries(pending.input).flatMap(
      ([key, value]) => value === undefined ? [] : [[key, value]],
    )));
  });

  app.get('/api/v1/integrations/consent', limit(30), async (request, reply) => {
    if (!await actor(request)) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    const pending = await consent(request.query);
    if (!pending) return reply.code(400).send({ code: 'INVALID_AUTHORIZATION' });
    return { name: pending.client.name, redirectUri: pending.client.redirect_uri, scopes: pending.scopes };
  });

  app.post('/api/v1/integrations/consent', limit(20), async (request, reply) => {
    const user = await actor(request);
    if (!user) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    const submission = z.object({ request: authRequest, scopes: scopeList.nullable() }).safeParse(request.body);
    if (!submission.success) return reply.code(400).send({ code: 'INVALID_AUTHORIZATION' });
    const pending = await consent(submission.data.request);
    const scopes = submission.data.scopes;
    if (!pending || scopes?.some(scope => !pending.scopes.includes(scope))
      || (scopes && new Set(scopes).size !== scopes.length)) return reply.code(400).send({ code: 'INVALID_AUTHORIZATION' });
    const redirect = callback(pending.client.redirect_uri, pending.input.state);
    if (!scopes) {
      redirect.searchParams.set('error', 'access_denied');
      return { redirect: redirect.href };
    }
    if (!await readLibrary(pool, user)) return reply.code(403).send({ code: 'NO_LIBRARY' });
    const code = random();
    await pool.query(`INSERT INTO mcp_grants (user_id,client_id,resource,scopes,code_hash,code_challenge)
      VALUES ($1,$2,$3,$4,$5,$6)`, [user.userId, pending.client.id, resource, scopes, hash(code), pending.input.code_challenge]);
    redirect.searchParams.set('code', code);
    return { redirect: redirect.href };
  });

  app.register(async oauth => {
    oauth.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
      const pairs = [...new URLSearchParams(String(body))];
      done(null, new Set(pairs.map(([key]) => key)).size === pairs.length ? Object.fromEntries(pairs) : null);
    });
    oauth.post('/oauth/token', limit(45), async (request, reply) => {
      reply.header('Cache-Control', 'no-store').header('Pragma', 'no-cache');
      if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const parsed = exchange.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const input = parsed.data;
      if (input.resource !== resource) return reply.code(400).send({ error: 'invalid_target' });
      const basic = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(request.headers.authorization ?? '');
      const [basicId, basicSecret] = basic ? Buffer.from(basic[1], 'base64').toString().split(':') : [];
      const clientId = id.safeParse(basicId ?? input.client_id);
      const client = clientId.success ? await clientById(clientId.data) : undefined;
      const method = basic ? 'client_secret_basic' : input.client_secret ? 'client_secret_post' : 'none';
      const secret = basicSecret ?? input.client_secret;
      if (!client || (request.headers.authorization && !basic) || (basic && (input.client_id || input.client_secret))
        || client.auth_method !== method || !allowed.has(client.redirect_uri)
        || (method !== 'none' && (!secret || !client.secret_hash || !timingSafeEqual(hash(secret), client.secret_hash)))) {
        if (basic) reply.header('WWW-Authenticate', 'Basic realm="Talera"');
        return reply.code(basic ? 401 : 400).send({ error: 'invalid_client' });
      }
      const access = random(), refresh = random();
      const values = [client.id, resource, hash(access), hash(refresh)];
      const update = `UPDATE mcp_grants SET access_hash=$3, refresh_hash=$4, access_expires_at=now()+interval '10 minutes',
        code_hash=NULL, code_challenge=NULL WHERE client_id=$1 AND resource=$2 AND expires_at>now()`;
      const codeFlow = input.grant_type === 'authorization_code';
      if (codeFlow && (!input.code || !input.code_verifier || client.redirect_uri !== input.redirect_uri)) {
        return reply.code(400).send({ error: 'invalid_grant' });
      }
      if (!codeFlow && !input.refresh_token) return reply.code(400).send({ error: 'invalid_grant' });
      const scope = !codeFlow && input.scope ? scopeList.safeParse([...new Set(input.scope.split(' '))]) : undefined;
      if (scope && !scope.success) return reply.code(400).send({ error: 'invalid_scope' });
      const grant = codeFlow
        ? await transaction(pool, async db => {
          await db.query('SELECT id FROM mcp_clients WHERE id=$1 FOR UPDATE', [client.id]);
          const { rows: [issued] } = await db.query<{ id: string; user_id: string; scopes: McpScope[] }>(
            update + ' AND code_hash=$5 AND code_challenge=$6 AND code_expires_at>now() RETURNING id,user_id,scopes',
            [...values, hash(input.code!), hash(input.code_verifier!).toString('base64url')]);
          if (issued) await db.query(`DELETE FROM mcp_grants
            WHERE client_id=$1 AND resource=$2 AND user_id=$3 AND id<>$4 AND access_hash IS NOT NULL`,
          [client.id, resource, issued.user_id, issued.id]);
          return issued;
        })
        : await transaction(pool, async db => {
          const previousHash = hash(input.refresh_token!);
          await db.query('SELECT id FROM mcp_clients WHERE id=$1 FOR UPDATE', [client.id]);
          const replay = await db.query(`DELETE FROM mcp_grants g USING mcp_spent_refresh r
            WHERE g.id=r.grant_id AND g.client_id=$1 AND g.resource=$2 AND r.token_hash=$3`,
          [client.id, resource, previousHash]);
          if (replay.rowCount) return undefined;
          const { rows: [next] } = await db.query<{ id: string; scopes: McpScope[] }>(
            update.replace('SET access_hash', 'SET scopes=coalesce($6::text[], scopes), access_hash')
              + ' AND refresh_hash=$5 AND ($6::text[] IS NULL OR scopes @> $6::text[]) RETURNING id,scopes',
            [...values, previousHash, scope?.data ?? null]);
          if (next) await db.query('INSERT INTO mcp_spent_refresh VALUES ($1,$2)', [previousHash, next.id]);
          return next;
        });
      if (!grant) return reply.code(400).send({ error: 'invalid_grant' });
      return { access_token: access, token_type: 'Bearer', expires_in: 600, refresh_token: refresh, scope: grant.scopes.join(' ') };
    });
  });
  const cleanup = setInterval(() => {
    void pool.query("DELETE FROM mcp_grants WHERE expires_at<=now() OR (access_hash IS NULL AND code_expires_at<=now())")
      .catch(() => app.log.warn('MCP-Berechtigungen konnten nicht bereinigt werden'));
  }, 60 * 60 * 1000).unref();
  app.addHook('onClose', async () => clearInterval(cleanup));
  return { authenticate, challenge, resource };
}
