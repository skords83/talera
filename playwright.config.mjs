import { defineConfig } from '@playwright/test';

import { fixtureRedirect } from './tests/mcp-fixtures.mjs';
import { testDatabaseUrl } from './tests/fixtures.mjs';

const port = process.env.TALERA_TEST_PORT ?? '8080';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '*.spec.mjs',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm start',
    url: baseURL + '/api/v1/health',
    env: { DATABASE_URL: testDatabaseUrl(), PORT: port, APP_ORIGIN: baseURL, MCP_ENABLED: 'true', MCP_REDIRECT_URIS: fixtureRedirect },
  },
});
