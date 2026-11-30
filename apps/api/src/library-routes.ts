import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import sharp from 'sharp';
import { z } from 'zod';
import { attachmentOrder, catalogFilter, collectionInput, id, termInput, readingSpeed, revision, sourceFields, storyFields, uploadLimit, versionFields } from '@talera/domain';
import type { Actor } from '@talera/domain';
import { sessionActor, sessionToken } from './auth.js';
import { LibraryError, withLibrary } from './library.js';

const storyParams = z.object({ storyId: id });
const versionParams = storyParams.extend({ versionId: id });
const sourceParams = z.object({ sourceId: id });
const attachmentParams = z.object({ attachmentId: id });
const deleteInput = z.strictObject({ revision });
const storyCreate = z.strictObject({ story: storyFields, version: versionFields });
const storyUpdate = z.strictObject({ story: storyFields, preferredVersionId: id, archived: z.boolean(), revision });
const versionUpdate = z.strictObject({ version: versionFields, revision });
const sourceUpdate = z.strictObject({ source: sourceFields, revision });
const paging = z.coerce.number().int().min(0).max(1_000_000).default(0);
const storyQuery = z.strictObject({ offset: paging, archived: z.enum(['true', 'false']).default('false') });
const sourceQuery = z.strictObject({ offset: paging, books: z.enum(['true', 'false']).optional() });
const attachmentQuery = z.strictObject({ download: z.enum(['1']).optional() });
const json = { bodyLimit: 3_000_000 };
const manuscript = { bodyLimit: 20_000_000 };
const binary = { bodyLimit: uploadLimit, config: { rateLimit: { max: 45, timeWindow: '1 minute' } } };

function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success) throw new LibraryError(400, 'INVALID_INPUT');
  return result.data;
}

function page<T>(items: T[], offset: number) {
  return { items: items.slice(0, 50), nextOffset: items.length > 50 ? offset + 50 : null };
}

async function image(request: FastifyRequest) {
  const bytes = request.body;
  if (!Buffer.isBuffer(bytes)) throw new LibraryError(415, 'INVALID_IMAGE');
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  const format = jpeg ? 'jpeg' : png ? 'png' : webp ? 'webp' : null;
  if (!format) throw new LibraryError(415, 'INVALID_IMAGE');
  const name = parse(z.string().max(1000).transform(value => {
    try {
      return decodeURIComponent(value).replace(/[\p{C}/\\]/gu, '_').trim().slice(0, 180).replace(/[\uD800-\uDFFF]/gu, '_');
    } catch {
      return '';
    }
  }).refine(Boolean), request.headers['x-file-name']);
  let preview: Buffer;
  try {
    const decoded = sharp(bytes, { limitInputPixels: 24_000_000, limitInputChannels: 4, failOn: 'warning' });
    const metadata = await decoded.metadata();
    if (metadata.format !== format || (metadata.pages ?? 1) > 1) throw new Error();
    preview = await decoded.rotate().resize({ width: 2100, height: 2100, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer();
  } catch {
    throw new LibraryError(415, 'INVALID_IMAGE');
  }
  return { original: bytes, preview, name, mime: 'image/' + format, sha256: createHash('sha256').update(bytes).digest('hex') };
}

export async function libraryRoutes(app: FastifyInstance, pool: Pool, secure: boolean) {
  const actors = new WeakMap<FastifyRequest, Actor>();
  let activeUploads = 0;
  app.addHook('onRequest', async request => {
    const actor = await sessionActor(pool, sessionToken(request.headers.cookie, secure));
    if (!actor) throw new LibraryError(401, 'UNAUTHENTICATED');
    actors.set(request, actor);
  });
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
  function run<T>(request: FastifyRequest, write: boolean, action: Parameters<typeof withLibrary<T>>[3]) {
    return withLibrary(pool, actors.get(request)!, write, action);
  }

  const stories = '/stories';
  const story = stories + '/:storyId';
  const versions = story + '/versions';
  const version = versions + '/:versionId';
  const sources = '/sources';
  const source = sources + '/:sourceId';
  const attachment = '/attachments/:attachmentId';

  const resourceId = z.object({ id });
  const membershipParams = z.object({ id, storyId: id });
  const catalogInput = z.strictObject({
    offset: paging, archived: z.boolean().default(false), filter: catalogFilter.optional(), collectionId: id.optional(),
  });

  const catalogJson = { bodyLimit: 32_000 };
  app.get('/catalog/options', request => run(request, false, async service => ({
    terms: await service.organization.terms(), collections: await service.organization.collections(),
    sources: await service.organization.sourceChoices(),
  })));
  app.post('/catalog/search', catalogJson, async request => {
    const { archived, offset, filter, collectionId } = parse(catalogInput, request.body);
    return run(request, false, service => service.catalog(archived, offset, filter, collectionId));
  });
  app.post('/catalog/count', catalogJson, async request => {
    const { archived, filter, collectionId } = parse(catalogInput.omit({ offset: true }), request.body);
    return run(request, false, service => service.catalogCount(archived, filter, collectionId));
  });
  app.get('/collections/counts', request => run(request, false, service => service.collectionCounts()));
  const terms = '/taxonomy';
  app.get(terms, request => run(request, false, service => service.organization.terms()));
  app.post(terms, async (request, reply) => reply.code(201).send(await run(request, true, service =>
    service.organization.saveTerm(parse(termInput, request.body)))));
  app.put(terms + '/:id', request => run(request, true, service =>
    service.organization.saveTerm(parse(termInput, request.body), parse(resourceId, request.params).id)));
  app.delete(terms + '/:id', async (request, reply) => {
    await run(request, true, service => service.organization.deleteTerm(parse(resourceId, request.params).id,
      parse(deleteInput, request.body).revision));
    return reply.code(204).send();
  });
  app.post(terms + '/:id/merge', async (request, reply) => {
    const input = parse(z.strictObject({ into: id, revision, targetRevision: revision }), request.body);
    await run(request, true, service => service.organization.mergeTags(parse(resourceId, request.params).id,
      input.into, input.revision, input.targetRevision));
    return reply.code(204).send();
  });

  const collections = '/collections';
  app.get(collections, request => run(request, false, service => service.organization.collections()));
  app.post(collections, catalogJson, async (request, reply) => reply.code(201).send(await run(request, true, service =>
    service.organization.saveCollection(parse(collectionInput, request.body)))));
  app.put(collections + '/:id', catalogJson, request => run(request, true, service =>
    service.organization.saveCollection(parse(collectionInput, request.body), parse(resourceId, request.params).id)));
  app.delete(collections + '/:id', async (request, reply) => {
    await run(request, true, service => service.organization.deleteCollection(parse(resourceId, request.params).id,
      parse(deleteInput, request.body).revision));
    return reply.code(204).send();
  });
  app.get(story + '/collections', request => run(request, false, async service => {
    const { storyId } = parse(storyParams, request.params);
    await service.story(storyId);
    return service.organization.storyCollections(storyId);
  }));
  app.put(collections + '/:id/stories/:storyId', async (request, reply) => {
    const { id, storyId } = parse(membershipParams, request.params);
    const { included } = parse(z.strictObject({ included: z.boolean() }), request.body);
    await run(request, true, service => service.organization.setMembership(id, storyId, included));
    return reply.code(204).send();
  });

  app.get(stories, async request => {
    const query = parse(storyQuery, request.query);
    return page(await run(request, false, service => service.stories(query.archived === 'true', query.offset)), query.offset);
  });
  app.post(stories, manuscript, async (request, reply) => {
    const input = parse(storyCreate, request.body);
    return reply.code(201).send(await run(request, true, service => service.createStory(input.story, input.version)));
  });
  app.get(story, async request => {
    const { storyId } = parse(storyParams, request.params);
    return run(request, false, service => service.story(storyId));
  });
  app.put(story, json, async request => {
    const { storyId } = parse(storyParams, request.params);
    const input = parse(storyUpdate, request.body);
    return run(request, true, service => service.updateStory(storyId, input.story, input.preferredVersionId, input.archived, input.revision));
  });
  app.delete(story, async (request, reply) => {
    const { storyId } = parse(storyParams, request.params);
    await run(request, true, service => service.deleteStory(storyId, parse(deleteInput, request.body).revision));
    return reply.code(204).send();
  });
  app.post(versions, manuscript, async (request, reply) => {
    const { storyId } = parse(storyParams, request.params);
    const input = parse(versionFields, request.body);
    return reply.code(201).send(await run(request, true, service => service.createVersion(storyId, input)));
  });
  app.get(version, async request => {
    const { storyId, versionId } = parse(versionParams, request.params);
    return run(request, false, service => service.version(storyId, versionId));
  });
  app.put(version, manuscript, async request => {
    const { storyId, versionId } = parse(versionParams, request.params);
    const input = parse(versionUpdate, request.body);
    return run(request, true, service => service.updateVersion(storyId, versionId, input.version, input.revision));
  });
  app.delete(version, async (request, reply) => {
    const { storyId, versionId } = parse(versionParams, request.params);
    await run(request, true, service => service.deleteVersion(storyId, versionId, parse(deleteInput, request.body).revision));
    return reply.code(204).send();
  });
  app.get(sources, async request => {
    const { offset, books } = parse(sourceQuery, request.query);
    return page(await run(request, false, service => service.sources(offset, books === undefined ? null : books === 'true')), offset);
  });
  app.post(sources, json, async (request, reply) => {
    const input = parse(sourceFields, request.body);
    return reply.code(201).send(await run(request, true, service => service.saveSource(input)));
  });
  app.get(source, async request => {
    const { sourceId } = parse(sourceParams, request.params);
    return run(request, false, service => service.source(sourceId));
  });
  app.put(source, json, async request => {
    const { sourceId } = parse(sourceParams, request.params);
    const input = parse(sourceUpdate, request.body);
    return run(request, true, service => service.saveSource(input.source, sourceId, input.revision));
  });
  app.delete(source, async (request, reply) => {
    const { sourceId } = parse(sourceParams, request.params);
    await run(request, true, service => service.deleteSource(sourceId, parse(deleteInput, request.body).revision));
    return reply.code(204).send();
  });

  async function upload(request: FastifyRequest, owner: { storyId: string; versionId: string } | { sourceId: string }) {
    if (activeUploads >= 2) throw new LibraryError(429, 'UPLOAD_BUSY');
    activeUploads++;
    try {
      const file = await image(request);
      return await run(request, true, service => service.upload(owner, file));
    } finally {
      activeUploads--;
    }
  }

  app.put(version + '/attachments/order', async request => {
    const { storyId, versionId } = parse(versionParams, request.params);
    const { ids, revision } = parse(attachmentOrder, request.body);
    return run(request, true, service => service.reorderAttachments(storyId, versionId, ids, revision));
  });
  app.post(version + '/attachments', binary, async (request, reply) =>
    reply.code(201).send(await upload(request, parse(versionParams, request.params))));
  app.post(source + '/cover', binary, async (request, reply) =>
    reply.code(201).send(await upload(request, parse(sourceParams, request.params))));
  app.get(attachment, async (request, reply) => {
    const { attachmentId } = parse(attachmentParams, request.params);
    const original = Boolean(parse(attachmentQuery, request.query).download);
    const file = await run(request, false, service => service.attachment(attachmentId, original));
    if (original) {
      const name = encodeURIComponent(file.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16));
      reply.header('Content-Disposition', "attachment; filename*=UTF-8''" + name);
    }
    return reply.type(original ? 'application/octet-stream' : 'image/webp')
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cross-Origin-Resource-Policy', 'same-origin').send(file.bytes);
  });
  app.delete(attachment, async (request, reply) => {
    const { attachmentId } = parse(attachmentParams, request.params);
    await run(request, true, service => service.deleteAttachment(attachmentId));
    return reply.code(204).send();
  });
  app.get('/reading-preferences', request => run(request, false, service => service.readingSpeed()));
  app.put('/reading-preferences', request => {
    const { speed } = parse(z.strictObject({ speed: readingSpeed }), request.body);
    return run(request, true, service => service.setReadingSpeed(speed));
  });
}
