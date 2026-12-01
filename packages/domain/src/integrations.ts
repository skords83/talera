export const mcpScopes = ['library:read', 'library:write', 'inbox:read', 'inbox:write', 'inbox:promote', 'attachments:read', 'attachments:write'] as const;
export type McpScope = typeof mcpScopes[number];
