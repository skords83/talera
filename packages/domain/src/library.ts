import { z } from 'zod';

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
  cultures: lines,
  status: z.enum(['collected', 'planned', 'repertoire']).default('collected'),
  favorite: z.boolean().default(false),
});
export const citation = z.strictObject({ sourceId: id, pages: short, detail: notes });
export const citations = z.array(citation).max(30)
  .refine(items => new Set(items.map(item => item.sourceId)).size === items.length);
export const versionFields = z.strictObject({
  title: short, content: text(250000).default(''), language: short,
  translator: short, adapter: short, origin: short,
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
  versionCount: number; durationSeconds: number | null;
};
export type Story = StorySummary & { versions: VersionSummary[] };
export type Attachment = { id: string; name: string; size: number; mime: string };
export type Version = VersionFields & VersionSummary & { attachments: Attachment[] };
export type Source = SourceFields & {
  id: string; revision: number; cover: Attachment | null;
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
      const style = part.startsWith('**') && part.endsWith('**') && part.length > 4 ? 'bold'
        : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? 'italic' : 'text';
      const marker = style === 'bold' ? 2 : style === 'italic' ? 1 : 0;
      return { style, text: marker ? part.slice(marker, -marker) : part };
    });
    return { level: heading?.[1].length ?? 0, parts };
  });
}

export function plainText(content: string) {
  return formattedLines(content).map(line => line.parts.map(part => part.text).join('')).join('\n');
}
