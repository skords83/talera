import { z } from 'zod';
import { id, revision, storyFields, versionFields } from './library.js';
import type { Attachment } from './library.js';

const optionalTitle = versionFields.shape.title;
export const inboxDraft = z.strictObject({
  title: optionalTitle,
  summary: storyFields.shape.summary,
  origin: storyFields.shape.origin,
  originIds: storyFields.shape.originIds,
  cultureIds: storyFields.shape.cultureIds,
  tagIds: storyFields.shape.tagIds,
  content: versionFields.shape.content,
  sources: versionFields.shape.sources,
  sourceNote: storyFields.shape.summary,
  pages: optionalTitle,
});
export const inboxCreate = z.strictObject({ id, draft: inboxDraft.default(() => inboxDraft.parse({})) });
export const inboxUpdate = z.strictObject({ revision, draft: inboxDraft });
export const inboxPublish = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('story'), revision, status: storyFields.shape.status }),
  z.strictObject({ mode: z.literal('version'), revision, storyId: id }),
]);
export type InboxDraft = z.infer<typeof inboxDraft>;
export type InboxCreate = z.infer<typeof inboxCreate>;
export type InboxPublish = z.infer<typeof inboxPublish>;
export type InboxOrigin = 'manual' | 'mcp';
export type InboxReceipt = { storyId: string; versionId: string; publishedAt: string };
export type InboxItem = {
  id: string; draft: InboxDraft; origin: InboxOrigin; revision: number;
  createdAt: string; updatedAt: string; attachments: Attachment[];
};
export type InboxSummary = {
  id: string; title: string; origin: InboxOrigin; createdAt: string; updatedAt: string;
  attachmentCount: number; hasText: boolean; sourceNote: string; sourceTitles: string[]; pages: string;
};
export type InboxMatch = {
  storyId: string; title: string; versionId: string; versionTitle: string;
  archived: boolean; similarTitle: boolean; sameText: boolean; sameSource: boolean;
};
