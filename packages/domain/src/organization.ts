import { z } from 'zod';

const uuid = z.uuid();
export const tagIds = z.array(uuid).refine(ids => new Set(ids).size === ids.length);
export const organizationIds = z.array(uuid).max(100).refine(ids => new Set(ids).size === ids.length);
const name = z.string().trim().max(300).min(1).refine(value => !value.includes('\0'));
export const termKind = z.enum(['group', 'tag', 'origin', 'culture']);
export const termFields = z.strictObject({
  kind: termKind, name, parentId: uuid.nullable(), revision: z.int().min(1).optional(),
}).refine(term => !term.parentId || term.kind === 'tag' || term.kind === 'origin');
export const termInput = termFields.safeExtend({ synonyms: z.array(name).max(100).optional() })
  .refine(term => term.synonyms === undefined || term.kind === 'tag');
export type TermInput = z.infer<typeof termInput>;
export type Term = Omit<TermInput, 'revision'> & { id: string; revision: number; standardKey: string | null; unclassified: boolean };

export type TagDetails = Term & {
  synonyms: string[]; groupName: string | null; storyCount: number; versionCount: number; usageCount: number;
  createdAt: string | null; updatedAt: string | null;
};
export type TagMatch = TagDetails & { match: 'exact' | 'normalized' | 'synonym' | 'variant' | 'partial' | 'similar'; matchedName: string };
export const tagMerge = z.strictObject({
  sources: z.array(uuid).min(1).max(10).refine(ids => new Set(ids).size === ids.length),
  into: uuid, keepNames: z.boolean().default(false),
}).refine(value => !value.sources.includes(value.into));
export type TagMerge = z.infer<typeof tagMerge>;
export type TagReferences = {
  stories: { id: string; title: string; revision: number }[];
  versions: { id: string; storyId: string; title: string | null; revision: number }[];
};
export type TagMergePreview = TagReferences & {
  target: TagDetails; sources: TagDetails[]; collections: Collection[]; synonyms: string[];
  fingerprint: string; crossGroup: boolean; conflicts: string[];
};

const searchQuery = z.string().trim().max(160).refine(value => !value.includes('\0'));

export const catalogFilter = z.strictObject({
  q: searchQuery.default(''),
  titleQuery: searchQuery.optional(),
  textQuery: searchQuery.optional(),
  statuses: z.array(z.enum(['collected', 'planned', 'repertoire'])).max(3).default([]),
  favorite: z.boolean().default(false),
  origins: organizationIds.default([]),
  cultures: organizationIds.default([]),
  tags: organizationIds.default([]),
  themesAll: z.boolean().default(false),
  sources: organizationIds.default([]),
  unknownSource: z.boolean().default(false),
  collections: organizationIds.default([]),
  minDuration: z.int().min(0).max(86400).optional(),
  maxDuration: z.int().min(0).max(86400).optional(),
  unknownDuration: z.boolean().default(false),
  sort: z.enum(['title', 'origin', 'duration', 'created', 'updated']).default('title'),
  descending: z.boolean().default(false),
}).refine(value => value.minDuration === undefined || value.maxDuration === undefined || value.minDuration <= value.maxDuration);
export type CatalogFilter = z.infer<typeof catalogFilter>;
export const savedFilter = z.strictObject({ version: z.literal(1), criteria: catalogFilter });
export const collectionInput = z.strictObject({
  name, filter: savedFilter.nullable(), revision: z.int().min(1).optional(),
});
export type CollectionInput = z.infer<typeof collectionInput>;
export type Collection = Omit<CollectionInput, 'revision'> & { id: string; revision: number };
