import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { uploadLimit } from '@talera/domain';
import { LibraryError } from './library.js';
import type { FileUpload } from './library.js';

export async function validateAttachment(bytes: Buffer, originalName: string, allowPdf: boolean): Promise<FileUpload> {
  if (bytes.length > uploadLimit) throw new LibraryError(413, 'REQUEST_REJECTED');
  const name = originalName.replace(/[\p{C}/\\]/gu, '_').trim().slice(0, 180).replace(/[\uD800-\uDFFF]/gu, '_');
  if (!name) throw new LibraryError(400, 'INVALID_INPUT');
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const webp = bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
  const format = jpeg ? 'jpeg' : png ? 'png' : webp ? 'webp' : null;
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const pdf = bytes.subarray(0, 5).toString() === '%PDF-';
  if (allowPdf && pdf) {
    // Check the PDF envelope. Serve the unparsed file solely as a download.
    const trailer = /startxref[\r\n]+(\d+)[\r\n]+%%EOF[\t\r\n ]*$/.exec(bytes.subarray(-1024).toString('latin1'));
    const offset = Number(trailer?.[1]);
    if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(bytes.subarray(0, 12).toString('latin1'))
      || !Number.isSafeInteger(offset) || offset < 9 || offset >= bytes.length
      || !/^(?:xref\s|\d+\s+\d+\s+obj\b)/.test(bytes.subarray(offset, offset + 80).toString('latin1'))) {
      throw new LibraryError(415, 'INVALID_PDF');
    }
    return { original: bytes, preview: Buffer.alloc(0), name, mime: 'application/pdf', sha256 };
  }
  if (!format) throw new LibraryError(415, allowPdf ? 'INVALID_INBOX_FILE' : 'INVALID_IMAGE');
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
  return { original: bytes, preview, name, mime: 'image/' + format, sha256 };
}
