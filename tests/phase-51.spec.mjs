import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createBrowserSession } from './browser-fixtures.mjs';

for (const [device, viewport] of [
  ['desktop', { width: 1440, height: 1000 }],
  ['tablet', { width: 834, height: 1112 }],
  ['smartphone', { width: 390, height: 844 }],
]) {
  for (const scheme of ['light', 'dark']) {
    test.describe(device + ' ' + scheme, () => {
      test.use({ viewport, colorScheme: scheme, hasTouch: device !== 'desktop' });
      test('Schlagwortsuche, Synonyme, Nutzungsfilter und bestätigte Zusammenführung', async ({ page, request, baseURL }) => {
        const cookie = await createBrowserSession(baseURL);
        await page.context().addCookies([cookie]);
        const headers = { origin: baseURL, cookie: cookie.name + '=' + cookie.value };
        const send = async (method, path, data) => {
          const response = await request.fetch('/api/v1' + path, { method, headers, data });
          expect(response.ok(), method + ' ' + path).toBeTruthy();
          return response.json();
        };
        const groups = await send('GET', '/taxonomy');
        const theme = groups.find(group => group.standardKey === 'theme');
        const type = groups.find(group => group.standardKey === 'fairy-tale-type');
        const tag = (name, parentId, synonyms = []) => send('POST', '/taxonomy', { kind: 'tag', name, parentId, synonyms });
        const target = await tag('Heimkehr', theme.id, ['Nach Hause finden']);
        const source = await tag('Heimweg', theme.id, ['Rückweg durch den Wald']);
        const extra = await tag('Wiederkehr', theme.id);
        const fairyType = await tag('Zaubermärchen', type.id);
        const story = await send('POST', '/stories', { story: { title: 'Die Laterne im Birkenwald', tagIds: [source.id, fairyType.id] },
          version: { title: 'Fassung am Fluss', content: 'Ein erfundenes Licht weist einer Wanderin den Weg.', tagIds: [source.id, extra.id] } });
        await send('POST', '/stories', { story: { title: 'Der Pfad aus Mondstaub', tagIds: [target.id] },
          version: { content: 'Zwei fiktive Reisende kehren heim.' } });
        await send('POST', '/collections', { name: 'Wege nach Hause', filter: { version: 1, criteria: { tags: [source.id, extra.id] } } });
        const capture = async name => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
          const directory = process.env.TALERA_PHASE51_SCREENSHOTS_DIR;
          if (!directory) return;
          await mkdir(directory, { recursive: true });
          await page.screenshot({ path: directory + '/' + name + '-' + device + '-' + scheme + '.png', fullPage: /^0[1-3]-/.test(name),
            animations: 'disabled' });
        };
        await page.goto('/#/taxonomy/tag');
        const main = page.getByRole('main');
        const search = main.getByRole('searchbox', { name: 'Schlagwörter suchen' });
        await expect(main.locator('.management-row').filter({ hasText: 'Heimweg' }).getByText('1 Märchen · 1 Fassung')).toBeVisible();
        await expect(main.locator('summary').filter({ hasText: /^Märchenart/ })).toBeVisible();
        await capture('01-verwaltung');
        await main.getByRole('combobox', { name: 'Verwendung', exact: true }).selectOption('once');
        await expect(main.getByText('Heimweg', { exact: true })).toBeVisible();
        await capture('02-einmal-verwendet');
        await search.fill('Nach Hause finden');
        await expect(main.getByText('Synonym · Nach Hause finden')).toBeVisible();
        await capture('03-synonymsuche');
        await search.clear();
        await main.getByRole('button', { name: 'Schlagwort anlegen' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel('Name', { exact: true }).fill('Heimkehrr');
        await dialog.getByRole('combobox', { name: 'Gruppe', exact: true }).selectOption(theme.id);
        await expect(dialog.getByText('Mögliche Alternativen')).toBeVisible();
        await expect(dialog.getByText(/Heimkehr · Themen · Ähnliche Schreibweise/)).toBeVisible();
        await capture('04-neuanlage');
        await dialog.getByRole('button', { name: 'Abbrechen' }).click();
        await main.getByLabel('Aktionen für „Heimweg“').click();
        await main.getByRole('button', { name: 'Bearbeiten' }).click();
        await expect(dialog.getByLabel(/Synonyme/)).toHaveValue('Rückweg durch den Wald');
        await capture('05-synonyme');
        await dialog.getByLabel('Ziel-Schlagwort').selectOption(target.id);
        await dialog.getByLabel('Weiteres Quell-Schlagwort').selectOption(extra.id);
        await dialog.getByLabel('Bisherige Bezeichnungen als Synonyme behalten').check();
        await expect(dialog.getByText('Wege nach Hause', { exact: false })).toBeVisible();
        await expect(dialog.getByRole('link', { name: story.title })).toBeVisible();
        await expect(dialog.getByRole('link', { name: 'Fassung am Fluss' })).toBeVisible();
        await dialog.getByRole('heading', { name: 'Vorschau der Zusammenführung' })
          .evaluate(heading => heading.scrollIntoView({ block: 'start' }));
        await capture('06-merge-vorschau');
        await dialog.getByRole('button', { name: 'Zusammenführen', exact: true }).click();
        const confirm = dialog.getByRole('button', { name: 'Zusammenführung bestätigen' });
        await confirm.scrollIntoViewIfNeeded();
        await capture('07-merge-bestaetigung');
        await confirm.click();
        await expect(dialog).toBeHidden();
        expect((await send('GET', '/stories/' + story.id)).tagIds.sort()).toEqual([target.id, fairyType.id].sort());
        expect((await send('GET', '/stories/' + story.id + '/versions/' + story.preferredVersionId)).tagIds).toEqual([target.id]);
        await page.goto('/#/new-story');
        await main.locator('#einordnung').getByRole('searchbox', { name: 'Schlagwörter suchen' }).fill('Rueckweg durch den Wald');
        await expect(main.getByRole('button', { name: 'Themen / Heimkehr', exact: true })).toBeVisible();
      });
    });
  }
}
