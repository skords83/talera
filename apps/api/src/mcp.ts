import { Readable } from 'node:stream';
import { createMcpHandler, isLegacyRequest } from '@modelcontextprotocol/server';
import { id, revision, uploadLimit, type McpScope } from '@talera/domain';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { validateAttachment } from './attachments.js';
import { LibraryError, withLibrary } from './library.js';
import { mountMcpAuth, type McpConfig, type McpGrant } from './mcp-auth.js';
import { fileOrigins } from './mcp-files.js';
import { makeMcpTools, taleraMcpServer } from './mcp-tools.js';

const mcpBodyLimit = 3_000_000;
const limits = (max: number) => ({ rateLimit: { max, timeWindow: '1 minute' } });

export function mountMcp(app: FastifyInstance, pool: Pool, origin: string, config: McpConfig) {
  const { authenticate, challenge, resource } = mountMcpAuth(app, pool, origin, config);
  if (!config.enabled) return;
  const host = new URL(origin).host;
  const registry = makeMcpTools(fileOrigins(config.fileOrigins ?? []));
  const handler = createMcpHandler(ctx => taleraMcpServer(registry, pool, origin,
    ctx.authInfo?.extra?.grant as McpGrant | undefined, challenge, app.log), { maxSubscriptions: 0, maxRequestBodySize: mcpBodyLimit });
  app.addHook('onClose', () => handler.close());

  app.register(async mcp => {
    mcp.addHook('onRequest', async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (request.headers.host !== host ||
        (request.headers.origin !== undefined && request.headers.origin !== origin)) {
        return reply.code(403).send({ code: 'ORIGIN_REJECTED' });
      }
    });
    mcp.route({
      method: ['POST', 'GET', 'DELETE'], url: '/mcp', bodyLimit: mcpBodyLimit, handlerTimeout: 30_000, config: limits(90),
      async handler(request, reply) {
        if (request.method !== 'POST') return reply.header('Allow', 'POST').code(405).send();
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
          return reply.code(415).send({ code: 'UNSUPPORTED_MEDIA_TYPE' });
        }
        const headers = new Headers();
        for (const [key, value] of Object.entries(request.headers)) {
          if (typeof value === 'string') headers.set(key, value);
        }
        const authorization = request.headers.authorization;
        const grant = await authenticate(authorization);
        if (authorization && !grant) return reply.header('WWW-Authenticate', challenge + ', error="invalid_token"')
          .code(401).send({ code: 'UNAUTHENTICATED' });
        const controller = new AbortController();
        const abort = () => controller.abort();
        reply.raw.once('close', abort);
        try {
          const encoded = new Request(resource, { method: 'POST', headers, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]) });
          const body = request.body as { method?: unknown; params?: { name?: unknown } } | undefined;
          const tool = body?.method === 'tools/call' && typeof body.params?.name === 'string' ? registry.get(body.params.name) : undefined;
          if (tool && !grant?.scopes.includes(tool.scope) && !await isLegacyRequest(encoded, request.body, { maxRequestBodySize: mcpBodyLimit })) {
            const error = grant ? ', error="insufficient_scope"' : '';
            const code = grant ? 'INSUFFICIENT_SCOPE' : 'UNAUTHENTICATED';
            request.log.info({ tool: body?.params?.name, userId: grant?.userId, clientId: grant?.clientId, code }, 'MCP-Aufruf');
            return reply.header('WWW-Authenticate', challenge + `, scope="${tool.scope}"` + error)
              .code(grant ? 403 : 401).send({ code });
          }
          const result = await handler.fetch(encoded, {
            parsedBody: request.body,
            authInfo: grant && { token: authorization!.slice(7), clientId: grant.clientId,
              scopes: grant.scopes, resource: new URL(resource), extra: { grant } },
          });
          result.headers.forEach((value, key) => reply.header(key, value));
          reply.code(result.status);
          return reply.send(result.body ? Readable.fromWeb(result.body as import('node:stream/web').ReadableStream<Uint8Array>) : undefined);
        } finally {
          reply.raw.off('close', abort);
        }
      },
    });

    const actors = new WeakMap<FastifyRequest, McpGrant>();
    const requireScope = (scope: McpScope) => async (request: FastifyRequest, reply: FastifyReply) => {
      const grant = await authenticate(request.headers.authorization);
      if (!grant || !grant.scopes.includes(scope)) {
        const error = grant ? 'insufficient_scope' : 'invalid_token';
        return reply.header('WWW-Authenticate', challenge + `, error="${error}", scope="${scope}"`)
          .code(grant ? 403 : 401).send({ code: grant ? 'INSUFFICIENT_SCOPE' : 'UNAUTHENTICATED' });
      }
      actors.set(request, grant);
    };
    mcp.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
    mcp.get('/mcp/attachments/:id', { onRequest: requireScope('attachments:read'), handlerTimeout: 20_000, config: limits(45) }, async (request, reply) => {
      const input = z.object({ id }).safeParse(request.params);
      if (!input.success) throw new LibraryError(400, 'INVALID_INPUT');
      const file = await withLibrary(pool, actors.get(request)!, false, library => library.attachment(input.data.id, true), true);
      const filename = encodeURIComponent(file.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16));
      return reply.type('application/octet-stream').header('Content-Disposition', "attachment; filename*=UTF-8''" + filename)
        .header('Content-Security-Policy', "default-src 'none'; sandbox").send(file.bytes);
    });

    let activeUploads = 0;
    mcp.post('/mcp/inbox/:id/attachments', {
      onRequest: requireScope('attachments:write'), bodyLimit: uploadLimit, handlerTimeout: 30_000, config: limits(30),
    }, async (request, reply) => {
      const input = z.object({ id }).safeParse(request.params);
      const expected = z.coerce.number().pipe(revision).safeParse(request.headers['x-inbox-revision']);
      const name = request.headers['x-file-name'];
      if (!input.success || !expected.success || typeof name !== 'string' || name.length > 2200 || !Buffer.isBuffer(request.body)) {
        throw new LibraryError(400, 'INVALID_INPUT');
      }
      if (activeUploads >= 2) throw new LibraryError(503, 'TEMPORARY_ERROR');
      let filename: string;
      try { filename = decodeURIComponent(name); } catch { throw new LibraryError(400, 'INVALID_INPUT'); }
      const grant = actors.get(request)!;
      const inboxId = input.data.id;
      const bytes = request.body;
      activeUploads++;
      try {
        await withLibrary(pool, grant, false, library => library.inbox.get(inboxId), true);
        const file = await validateAttachment(bytes, filename, true);
        if (!(await authenticate(request.headers.authorization))?.scopes.includes('attachments:write')) {
          throw new LibraryError(401, 'UNAUTHENTICATED');
        }
        if (reply.raw.destroyed) throw new LibraryError(503, 'TEMPORARY_ERROR');
        const result = await withLibrary(pool, grant, true,
          library => library.addInboxOriginal(inboxId, expected.data, file), true);
        request.log.info({ userId: grant.userId, clientId: grant.clientId, entityId: inboxId, operation: 'upload_attachment' }, 'MCP-Dateizugriff');
        return reply.code(result.reused ? 200 : 201).send(result);
      } finally {
        activeUploads--;
      }
    });
  });
}
