import { z } from 'zod';

export const loginName = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,63}$/);
export const password = z.string().min(12).max(256);
export const credentials = z.strictObject({ login: loginName, password });
export const librarySchema = z.strictObject({ id: z.uuid(), name: z.string() });

export type Library = z.infer<typeof librarySchema>;
export type Actor = Readonly<{ userId: string }>;

export * from './library.js';
export * from './inbox.js';
export * from './organization.js';
export * from './integrations.js';
