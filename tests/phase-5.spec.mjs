import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createBrowserAccount, createBrowserSession, submitSignIn } from './browser-fixtures.mjs';
import { authorization, exchange, fixtureRedirect, register, rpc } from './mcp-fixtures.mjs';

for (const [device, colorScheme, viewport] of [
  ['desktop', 'light', { width: 1440, height: 1000 }],
  ['smartphone', 'dark', { width: 390, height: 844 }],
]) {
  test(device + ' · OAuth-Anmeldung, Freigabe und Widerruf in den Einstellungen', async ({ browser, baseURL }) => {
    const browserContext = await browser.newContext({ viewport, colorScheme, hasTouch: device === 'smartphone', locale: 'de-DE' });
    try {
      const page = await browserContext.newPage();
      const client = await register(baseURL);
      const scopes = ['library:read', 'inbox:write'];
      const auth = authorization(baseURL, client, scopes);
      const output = process.env.TALERA_PHASE5_SCREENSHOTS_DIR;
      if (output) await mkdir(output, { recursive: true });
      const screenshot = async name => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
        if (output) await page.screenshot({ path: output + '/' + name + '-' + device + '-' + colorScheme + '.png',
          animations: 'disabled', fullPage: true });
      };

      await page.goto(auth.url);
      await expect(page.getByText('Melde dich an, um die Berechtigungen der Anwendung zu prüfen.')).toBeVisible();
      await screenshot('01-anmeldung');
      if (device === 'desktop') {
        const account = await createBrowserAccount();
        await page.getByLabel('Benutzername').fill(account.login);
        await page.getByLabel('Passwort').fill(account.password);
        await submitSignIn(page);
      } else {
        await browserContext.addCookies([await createBrowserSession(baseURL)]);
        await page.reload();
      }
      await expect(page.getByRole('heading', { name: 'Anwendung autorisieren' })).toBeVisible();
      const write = page.getByRole('checkbox', { name: 'Entwürfe anlegen und bearbeiten' });
      await expect(write).not.toBeChecked();
      await expect(page.getByRole('checkbox', { name: 'Märchen, Fassungen und Katalog lesen' })).toBeChecked();
      await write.check();
      await screenshot('02-freigabe');
      await page.route(fixtureRedirect + '**', route => route.fulfill({ contentType: 'text/plain', body: 'Fiktive Rückleitung' }));
      const [redirect] = await Promise.all([
        page.waitForRequest(fixtureRedirect + '**'), page.getByRole('button', { name: 'Auswahl freigeben' }).click(),
      ]);
      const code = new URL(redirect.url()).searchParams.get('code');
      expect(code).toBeTruthy();
      const token = await exchange(baseURL, {
        client_id: client.client_id, grant_type: 'authorization_code', resource: auth.request.resource,
        code, redirect_uri: fixtureRedirect, code_verifier: auth.verifier,
      });
      expect(token.status).toBe(200);
      const { access_token } = await token.json();
      await rpc(baseURL, 'tools/call', { name: 'search_tales', arguments: {} }, access_token);

      await page.goto(baseURL + '/#/settings');
      await expect(page.getByRole('heading', { name: 'Integrationen' })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'MCP-Endpunkt' })).toHaveValue(baseURL + '/mcp');
      await expect(page.getByRole('heading', { name: 'Fiktiver MCP-Client' })).toBeVisible();
      await expect(page.getByText('Letzte Nutzung')).toBeVisible();
      await screenshot('03-verbunden');
      await page.getByRole('button', { name: 'Zugriff widerrufen' }).click();
      const dialog = page.getByRole('dialog', { name: 'Verbindung widerrufen?' });
      await expect(dialog).toBeVisible();
      await screenshot('04-widerruf');
      await dialog.getByRole('button', { name: 'Zugriff widerrufen' }).click();
      await expect(page.getByText('Verbindung widerrufen.', { exact: true })).toBeVisible();
      await expect(page.getByText('Es sind keine Anwendungen verbunden.')).toBeVisible();
      await page.getByText('In ChatGPT einrichten', { exact: true }).click();
      await screenshot('05-nicht-verbunden');
      expect((await rpc(baseURL, 'tools/list', {}, access_token)).status).toBe(401);

      await page.goto(baseURL + '/#/authorize?state=ungueltig');
      await expect(page.getByRole('alert')).toContainText('Die Autorisierungsanfrage kann nicht geöffnet werden.');
      await screenshot('06-autorisierungsfehler');
    } finally { await browserContext.close(); }
  });
}
