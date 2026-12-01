import { lookup } from 'node:dns';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import { z } from 'zod';
import { uploadLimit } from '@talera/domain';
import { validateAttachment } from './attachments.js';
import { LibraryError } from './library.js';

export const fileReference = z.strictObject({
  download_url: z.string().max(4096),
  file_id: z.string().min(1).max(256),
  mime_type: z.string().max(100).optional(),
  file_name: z.string().max(300).optional(),
});

export function fileOrigins(values: string[]) {
  return new Set(values.map(value => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.origin !== value || url.port || ipaddr.isValid(url.hostname) || !url.hostname.includes('.')) {
      throw new Error('Ungültige MCP-Dateiquelle');
    }
    return url.origin;
  }));
}

export async function resolveOriginal(reference: z.infer<typeof fileReference>, origins: Set<string>, signal: AbortSignal) {
  let url: URL;
  try { url = new URL(reference.download_url); } catch { throw new LibraryError(400, 'UNSUPPORTED_FILE_REFERENCE'); }
  if (!origins.has(url.origin) || url.username || url.password || url.hash) {
    throw new LibraryError(400, 'UNSUPPORTED_FILE_REFERENCE');
  }
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    const fail = () => reject(new LibraryError(400, 'FILE_DOWNLOAD_FAILED'));
    const request = https.get(url, {
      family: 4, agent: false, signal, maxHeaderSize: 8192,
      headers: { Accept: 'application/octet-stream, image/*, application/pdf', 'Accept-Encoding': 'identity' },
      lookup: (hostname, _options, callback) => {
        // Pin the checked IPv4 answer to the connection. HTTPS still checks the original hostname.
        lookup(hostname, { family: 4 }, (error, address) => {
          if (error || !ipaddr.IPv4.isValid(address) || ipaddr.IPv4.parse(address).range() !== 'unicast') {
            callback(new Error('Dateiquelle DNS abgelehnt'), '', 4);
          } else callback(null, address, 4);
        });
      },
    }, response => {
      if (response.statusCode !== 200 || (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity')) {
        request.destroy();
        fail();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      const tooLarge = () => {
        reject(new LibraryError(413, 'FILE_TOO_LARGE'));
        request.destroy();
      };
      if (Number(response.headers['content-length']) > uploadLimit) { tooLarge(); return; }
      response.on('error', fail);
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > uploadLimit) tooLarge();
        else chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks)));
    });
    request.on('error', fail);
  });
  const file = await validateAttachment(bytes, reference.file_name ?? 'Originalseite', true);
  if (reference.mime_type && reference.mime_type !== 'application/octet-stream' && reference.mime_type !== file.mime) {
    throw new LibraryError(415, 'INVALID_FILE_TYPE');
  }
  return file;
}
