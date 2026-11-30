import { z } from 'zod';
import { organizationIds } from './organization.js';

export const id = z.uuid();
const text = (limit: number) => z.string().max(limit).refine(value => !value.includes('\0'));
const short = z.string().trim().pipe(text(300)).default('');
const notes = text(5000).default('');
const lines = z.array(short.refine(Boolean)).max(30).default([]);
export const revision = z.int().min(1);
export const readingSpeed = z.int().min(30).max(1000);
export const storyFields = z.strictObject({
  title: short.refine(Boolean),
  aliases: lines,
  summary: notes,
  origin: short,
  originIds: organizationIds.optional(),
  cultureIds: organizationIds.optional(),
  tagIds: organizationIds.optional(),
  cultures: lines,
  status: z.enum(['collected', 'planned', 'repertoire']).default('collected'),
  favorite: z.boolean().default(false),
});
export const citation = z.strictObject({ sourceId: id, pages: short, detail: notes });
export const citations = z.array(citation).max(30)
  .refine(items => new Set(items.map(item => item.sourceId)).size === items.length);
const richInline = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), text: text(250000).refine(Boolean),
    marks: z.array(z.strictObject({ type: z.enum(['bold', 'italic', 'underline']) })).max(3).optional() }),
  z.strictObject({ type: z.literal('hardBreak') }),
]);
const richBlock = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('paragraph'), content: z.array(richInline).optional() }),
  z.strictObject({ type: z.literal('heading'), attrs: z.strictObject({ level: z.int().min(1).max(3) }),
    content: z.array(richInline).optional() }),
]);
export const richDocument = z.strictObject({ type: z.literal('doc'), content: z.array(z.union([
  richBlock, z.strictObject({ type: z.literal('blockquote'), content: z.array(richBlock).min(1) }),
])).min(1).max(250001) });
export type RichDocument = z.infer<typeof richDocument>;
export const attachmentOrder = z.strictObject({ revision, ids: z.array(id).min(1).max(50)
  .refine(ids => new Set(ids).size === ids.length) });
export const versionFields = z.strictObject({
  title: short, summary: notes, content: z.union([text(250000), richDocument.refine(doc => plainText(doc).length <= 250000)]).default(''), language: short,
  translator: short, adapter: short, origin: short,
  originIds: organizationIds.optional(), cultureIds: organizationIds.optional(), tagIds: organizationIds.optional(),
  writtenTemplate: z.boolean().default(false),
  personalDurationSeconds: z.int().min(1).max(86400).nullable().default(null),
  sources: citations.default([]),
});
export const sourceFields = z.strictObject({
  type: z.enum(['book', 'web', 'journal', 'other', 'unknown']),
  title: short, author: short, editor: short, collector: short, publisher: short, isbn: short,
  year: short, issue: short,
  url: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2048)]).default(''),
  accessedAt: z.iso.date().refine(date => !date.startsWith('0000-')).nullable().default(null),
}).refine(value => value.type === 'unknown' || Boolean(value.title));
export type StoryFields = z.infer<typeof storyFields>;
export type VersionFields = z.infer<typeof versionFields>;
export type SourceFields = z.infer<typeof sourceFields>;
export type Citation = z.infer<typeof citation>;

export type VersionSummary = {
  id: string; title: string; wordCount: number; durationSeconds: number | null; revision: number;
};
export type StorySummary = StoryFields & {
  id: string; preferredVersionId: string; archivedAt: string | null; revision: number;
  versionCount: number; durationSeconds: number | null; durationMeasured: boolean;
  matchingVersions?: { id: string; title: string }[];
};
export type Story = StorySummary & { versions: VersionSummary[] };
export type Attachment = { id: string; name: string; size: number; mime: string };
export type Version = VersionFields & VersionSummary & { summary: string; attachments: Attachment[] };
export type Source = SourceFields & {
  id: string; revision: number; cover: Attachment | null; storyCount: number;
};
export type SourceDetail = Source & { stories: { id: string; title: string; archivedAt: string | null }[] };

export const uploadLimit = 8 * 1024 * 1024;
export const uploadMime = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const defaultReadingSpeed = 130;

export function formattedLines(content: string) {
  return content.split(/\r?\n/).map(line => {
    const heading = /^(#{1,3})[ \t]+/.exec(line);
    const value = heading ? line.slice(heading[0].length) : line;
    const parts = value.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean).map(part => {
      const style: 'bold' | 'italic' | 'text' = part.startsWith('**') && part.endsWith('**') && part.length > 4 ? 'bold'
        : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? 'italic' : 'text';
      const marker = style === 'bold' ? 2 : style === 'italic' ? 1 : 0;
      return { style, text: marker ? part.slice(marker, -marker) : part };
    });
    return { level: heading?.[1].length ?? 0, parts };
  });
}

export function wordCount(content: VersionFields['content']) {
  return plainText(content).match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function plainText(content: string | RichDocument) {
  if (typeof content !== 'string') {
    return content.content.flatMap(block => block.type === 'blockquote' ? block.content : [block])
      .map(block => block.content?.map(inline => inline.type === 'text' ? inline.text : '\n').join('') ?? '').join('\n');
  }
  return formattedLines(content).map(line => line.parts.map(part => part.text).join('')).join('\n');
}
