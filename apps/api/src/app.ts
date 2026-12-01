import { randomBytes } from 'node:crypto';
import { isIP, isIPv4 } from 'node:net';
import { fileURLToPath } from 'node:url';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import Fastify, { LogController } from 'fastify';
import type { Pool } from 'pg';
import { credentials } from '@talera/domain';
import { endSession, hashPassword, sessionActor, sessionCookie, sessionToken, startSession } from './auth.js';
import { LibraryError } from './library.js';
import { libraryRoutes } from './library-routes.js';
import type { McpConfig } from './mcp-auth.js';
import { mountMcp } from './mcp.js';
import { readLibrary } from './database.js';

export async function createApp(pool: Pool, publicOrigin: string, logger = false, trustedProxyIp?: string, mcp: McpConfig = { enabled: false }) {
  const url = new URL(publicOrigin);
  const secure = url.protocol === 'https:';
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== publicOrigin || (!secure && !(url.protocol === 'http:' && loopback))) {
    throw new Error('APP_ORIGIN muss eine HTTPS-Origin oder eine lokale HTTP-Origin sein');
  }
  if (trustedProxyIp !== undefined && (!secure || !isIPv4(trustedProxyIp))) {
    throw new Error('TRUSTED_PROXY_IP erfordert eine einzelne IPv4-Adresse und eine HTTPS-Origin');
  }
  const app = Fastify({ logger, logController: new LogController({ disableRequestLogging: true }), bodyLimit: 4096 });
  const fallback = await hashPassword(randomBytes(32).toString('hex'));

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof LibraryError) return reply.code(error.statusCode).send({ code: error.code });
    if (error instanceof Error && 'code' in error && error.code === 'FST_ERR_HANDLER_TIMEOUT') {
      return reply.code(503).send({ code: 'TEMPORARY_ERROR' });
    }
    const candidate = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined;
    const status = typeof candidate === 'number' && candidate >= 400 && candidate < 500 ? candidate : 500;
    if (status === 500) request.log.error({ requestId: request.id }, 'Interner Fehler');
    void reply.code(status).send({ code: status === 500 ? 'INTERNAL' : 'REQUEST_REJECTED' });
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== publicOrigin) {
        return reply.code(403).send({ code: 'ORIGIN_REJECTED' });
      }
    }
  });

  await app.register(rateLimit, {
    global: false,
    keyGenerator: request => {
      const peer = request.ip.replace(/^::ffff:(?=\d+\.)/, '');
      if (peer !== trustedProxyIp) return peer;
      // Traefik appends the address of its client as the rightmost entry.
      const forwardedFor = request.headers['x-forwarded-for'];
      const client = typeof forwardedFor === 'string' ? forwardedFor.split(',').at(-1)?.trim() : undefined;
      return client && isIP(client) ? client : peer;
    },
  });
  app.get('/api/v1/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.post('/api/v1/session', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (request, reply) => {
    const input = credentials.safeParse(request.body);
    if (!input.success) return reply.code(400).send({ code: 'INVALID_CREDENTIALS_FORMAT' });
    const { login, password } = input.data;
    const token = await startSession(pool, login, password, fallback, sessionToken(request.headers.cookie, secure));
    if (!token) return reply.code(401).send({ code: 'INVALID_CREDENTIALS' });
    return reply.header('Set-Cookie', sessionCookie(token, secure)).code(204).send();
  });

  app.delete('/api/v1/session', async (request, reply) => {
    await endSession(pool, sessionToken(request.headers.cookie, secure));
    return reply.header('Set-Cookie', sessionCookie('', secure)).code(204).send();
  });

  app.get('/api/v1/library', async (request, reply) => {
    const actor = await sessionActor(pool, sessionToken(request.headers.cookie, secure));
    if (!actor) return reply.code(401).send({ code: 'UNAUTHENTICATED' });
    const library = await readLibrary(pool, actor);
    return library ?? reply.code(403).send({ code: 'NO_LIBRARY' });
  });

  await app.register(instance => libraryRoutes(instance, pool, secure), { prefix: '/api/v1' });

  mountMcp(app, pool, publicOrigin, mcp);

  await app.register(staticFiles, {
    root: fileURLToPath(new URL('../../web/public-build/', import.meta.url)),
    wildcard: false,
  });
  return app;
}
