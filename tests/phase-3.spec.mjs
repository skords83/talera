import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createBrowserSession, expectStoryCatalog } from './browser-fixtures.mjs';

let cookie, manual, dynamic;
const catalog = page => page.getByRole('main');
const statement = page => catalog(page).getByText(/Märchen gefunden/);
const link = (page, name) => catalog(page).getByRole('link', { name, exact: true });
const desktop = { width: 1440, height: 1000 };
const tablet = { width: 834, height: 1112 };
const phone = { width: 390, height: 844 };

test.beforeAll(async ({ request, baseURL }) => {
  cookie = await createBrowserSession(baseURL);
  const headers = { origin: baseURL, cookie: cookie.name + '=' + cookie.value };
  async function post(path, data) {
    const response = await request.post('/api/v1' + path, { headers, data });
    expect(response.status()).toBe(201);
    return response.json();
  }
  const terms = await (await request.get('/api/v1/taxonomy', { headers })).json();
  const theme = terms.find(item => item.standardKey === 'theme').id;
  const region = await post('/taxonomy', { kind: 'origin', name: 'Europa', parentId: null });
  const north = await post('/taxonomy', { kind: 'origin', name: 'Nordeuropa', parentId: region.id });
  const coast = await post('/taxonomy', { kind: 'origin', name: 'Norwegen', parentId: north.id });
  await post('/taxonomy', { kind: 'origin', name: 'Schweden', parentId: north.id });
  const culture = await post('/taxonomy', { kind: 'culture', name: 'Fiktiver Erzählkreis am Fjord', parentId: null });
  const courage = await post('/taxonomy', { kind: 'tag', name: 'Mut', parentId: theme });
  const home = await post('/taxonomy', { kind: 'tag', name: 'Heimkehr', parentId: theme });
  await post('/taxonomy', { kind: 'tag', name: 'Verwandlung', parentId: theme });
  const book = await post('/sources', { type: 'book', title: 'Notizen vom nördlichen Ufer' });
  const planned = await post('/stories', { story: {
    title: 'Die Laterne am Fjord', aliases: ['Ein Licht am Ufer'], originIds: [coast.id], cultureIds: [culture.id],
    tagIds: [courage.id, home.id], status: 'planned', favorite: true,
    summary: 'Eine Schifferin folgt einem Licht, das selbst bei dichtem Nebel den Weg zum anderen Ufer zeigt.',
  }, version: { content: 'Der Nebel lag tief am Ufer.', personalDurationSeconds: 420 } });
  await post('/stories/' + planned.id + '/versions', {
    title: 'Fassung aus dem Notizbuch', content: 'Neben dem hölzernen Fährschiff lag ein silberner Schlüssel.', sources: [{ sourceId: book.id }],
  });
  await post('/stories', {
    story: { title: 'Der silberne Wind', tagIds: [home.id], originIds: [north.id],
      summary: 'Ein Wind trägt verlorene Stimmen zurück in ein Dorf am Meer.' },
    version: { writtenTemplate: true },
  });
  await post('/stories', { story: { title: 'Tannenzweige im Schnee', status: 'repertoire',
    summary: 'Am Waldrand findet ein Kind eine Spur aus grünen Zweigen.',
  }, version: { content: 'Schnee und leise Schritte.', personalDurationSeconds: 210 } });
  manual = await post('/collections', { name: 'Geschichten für den Winter', filter: null });
  dynamic = await post('/collections', {
    name: 'Für den nächsten Erzählabend', filter: { version: 1, criteria: { statuses: ['planned'] } },
  });
});

async function signIn(page, width = desktop) {
  await page.context().addCookies([cookie]);
  await page.setViewportSize(width);
  await page.goto('/');
  await expectStoryCatalog(page);
}

test('Desktop kombiniert Filter, zeigt Chips und verlinkt eine weitere Fassung', async ({ page }) => {
  await signIn(page);
  await expect(statement(page)).toHaveText('3 Märchen gefunden');
  const filters = page.getByRole('complementary', { name: 'Filter' });
  await filters.getByText('Herkunft', { exact: true }).click();
  await filters.getByRole('checkbox', { name: 'Europa', exact: true }).check();
  await expect(statement(page)).toHaveText('2 Märchen gefunden');
  await filters.getByRole('checkbox', { name: 'Vorgemerkt' }).check();
  await expect(statement(page)).toHaveText('1 Märchen gefunden');
  await filters.getByText('Erzähldauer', { exact: true }).click();
  await filters.getByRole('button', { name: '5–15 Min.' }).click();
  await catalog(page).getByRole('searchbox', { name: 'Märchen suchen' }).fill('FAEHRSCHIFF');
  await expect(link(page, 'Treffer in weiterer Fassung · Fassung aus dem Notizbuch')).toBeVisible();
  const chips = catalog(page).getByLabel('Aktive Filter');
  await chips.getByRole('button', { name: '„Europa“ entfernen' }).click();
  await expect(filters.getByRole('checkbox', { name: 'Europa', exact: true })).not.toBeChecked();
  await catalog(page).getByRole('button', { name: 'Filter ausblenden' }).click();
  await expect(filters).toBeHidden();
  await catalog(page).getByRole('button', { name: 'Filter anzeigen' }).click();
  await expect(filters).toBeVisible();
  await link(page, 'Treffer in weiterer Fassung · Fassung aus dem Notizbuch').click();
  await expect(catalog(page).getByRole('heading', { name: 'Die Laterne am Fjord' })).toBeVisible();
  await expect(catalog(page).getByText('Fassung aus dem Notizbuch', { exact: true }).first()).toBeVisible();
});

test('Tablet und Smartphone öffnen und schließen den Filterdialog per Tastatur', async ({ page }) => {
  await signIn(page, tablet);
  const trigger = catalog(page).getByRole('button', { name: 'Filter', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Filter' });
  for (const size of [tablet, phone]) {
    await page.setViewportSize(size);
    await expect(page.getByRole('complementary', { name: 'Filter' })).toBeHidden();
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Schließen' })).toBeFocused();
    await dialog.getByText('Erzähldauer', { exact: true }).click();
    await dialog.getByRole('checkbox', { name: 'Dauer unbekannt' }).check();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(statement(page)).toHaveText('1 Märchen gefunden');
    await expect(link(page, 'Der silberne Wind')).toBeVisible();
    await catalog(page).getByRole('button', { name: '„Dauer unbekannt“ entfernen' }).click();
    await expect(statement(page)).toHaveText('3 Märchen gefunden');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  }
});

test('Schlagwortverwaltung legt an, benennt um und führt mit einem vorhandenen Schlagwort zusammen', async ({ page }) => {
  await signIn(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Verwaltung' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Schlagwörter', exact: true }).click();
  await catalog(page).getByRole('button', { name: 'Schlagwort anlegen' }).click();
  const add = page.getByRole('dialog', { name: 'Schlagwort anlegen' });
  await add.getByLabel('Name').fill('Fixture Wintermotiv');
  await add.getByLabel('Gruppe').selectOption({ label: 'Themen' });
  await add.getByRole('button', { name: 'Anlegen' }).click();
  const row = catalog(page).locator('.management-list > li').filter({ hasText: 'Fixture Wintermotiv' });
  await row.getByLabel('Aktionen für „Fixture Wintermotiv“').click();
  await row.getByRole('button', { name: 'Bearbeiten' }).click();
  const edit = page.getByRole('dialog', { name: 'Eintrag bearbeiten' });
  await edit.getByLabel('Name').fill('Fixture Wintersuche');
  await edit.getByRole('button', { name: 'Speichern' }).click();
  const updated = catalog(page).locator('.management-list > li').filter({ hasText: 'Fixture Wintersuche' });
  await updated.getByLabel('Aktionen für „Fixture Wintersuche“').click();
  await updated.getByRole('button', { name: 'Bearbeiten' }).click();
  await edit.getByLabel('Ziel-Schlagwort').selectOption({ label: 'Themen / Heimkehr' });
  await expect(edit.getByRole('heading', { name: 'Vorschau der Zusammenführung' })).toBeVisible();
  await edit.getByRole('button', { name: 'Zusammenführen', exact: true }).click();
  await edit.getByRole('button', { name: 'Zusammenführung bestätigen' }).click();
  await expect(edit).toBeHidden();
  await expect(updated).toHaveCount(0);
  await page.goto('/#/new-story');
  const tags = catalog(page).locator('#einordnung').getByRole('group', { name: 'Schlagwörter', exact: true });
  await tags.getByRole('searchbox').fill('heimk');
  await tags.getByRole('button', { name: 'Themen / Heimkehr', exact: true }).click();
  await expect(tags.getByRole('button', { name: '„Themen / Heimkehr“ entfernen' })).toBeVisible();
});

test('Sammlungen lassen sich zuordnen, automatisch filtern, bearbeiten und löschen', async ({ page }) => {
  await signIn(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Sammlungen', exact: true }).click();
  await link(page, 'Für den nächsten Erzählabend').click();
  await expect(statement(page)).toHaveText('1 Märchen gefunden');
  await link(page, 'Die Laterne am Fjord').click();
  const membership = catalog(page).getByRole('region', { name: 'Sammlungen zuordnen' });
  await membership.getByText('Sammlungen zuordnen').click();
  await membership.getByRole('checkbox', { name: manual.name }).click();
  await expect(membership.getByRole('checkbox', { name: manual.name })).toBeChecked();
  await page.goto('/#/collections/' + manual.id);
  await expect(statement(page)).toHaveText('1 Märchen gefunden');
  await link(page, 'Sammlung bearbeiten').click();
  await expect(catalog(page).getByRole('heading', { name: 'Sammlung bearbeiten' })).toBeVisible();
  await page.getByLabel('Name').fill('Persönlicher Testlesestapel');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(catalog(page).getByRole('heading', { name: 'Persönlicher Testlesestapel' })).toBeVisible();
  await link(page, 'Sammlung bearbeiten').click();
  await expect(catalog(page).getByRole('heading', { name: 'Sammlung bearbeiten' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(catalog(page).getByRole('heading', { name: 'Sammlungen' })).toBeVisible();
  await expect(link(page, 'Persönlicher Testlesestapel')).toHaveCount(0);
  await link(page, dynamic.name).click();
  await expect(link(page, 'Die Laterne am Fjord')).toBeVisible();
  await link(page, 'Sammlung bearbeiten').click();
  await expect(catalog(page).getByRole('heading', { name: 'Sammlung bearbeiten' })).toBeVisible();
  await catalog(page).getByRole('checkbox', { name: 'Vorgemerkt' }).uncheck();
  await catalog(page).getByRole('checkbox', { name: 'Im Repertoire' }).check();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(link(page, 'Tannenzweige im Schnee')).toBeVisible();
  await expect(link(page, 'Die Laterne am Fjord')).toHaveCount(0);
  await link(page, 'Sammlung bearbeiten').click();
  await expect(catalog(page).getByRole('heading', { name: 'Sammlung bearbeiten' })).toBeVisible();
  await catalog(page).getByRole('checkbox', { name: 'Im Repertoire' }).uncheck();
  await catalog(page).getByRole('checkbox', { name: 'Vorgemerkt' }).check();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(link(page, 'Die Laterne am Fjord')).toBeVisible();

  await page.goto('/#/collections/new');
  await page.getByLabel('Name').fill('Kurze Testmärchen');
  await page.getByLabel('Sammlungsart').selectOption('dynamic');
  await catalog(page).locator('summary').filter({ hasText: /^Erzähldauer$/ }).click();
  await catalog(page).getByRole('button', { name: 'Bis 5 Min.' }).click();
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(link(page, 'Tannenzweige im Schnee')).toBeVisible();
  await expect(statement(page)).toHaveText('1 Märchen gefunden');
});

test('Abnahmebilder für Katalog, Herkunft und Sammlungen in beiden Farbschemata', async ({ page, request, baseURL }) => {
  const directory = process.env.TALERA_PHASE3_SCREENSHOTS_DIR;
  await signIn(page);
  if (directory) await mkdir(directory, { recursive: true });
  const second = await request.post('/api/v1/collections', {
    headers: { origin: baseURL, cookie: cookie.name + '=' + cookie.value }, data: { name: 'Märchen für lange Winterabende', filter: null },
  });
  expect(second.status()).toBe(201);
  const capture = async name => {
    if (!directory) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: directory + '/' + name + '.png', animations: 'disabled' });
  };
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    for (const [device, viewport] of [['desktop', desktop], ['tablet', tablet], ['smartphone', phone]]) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expectStoryCatalog(page);
      await expect(statement(page)).toHaveText('3 Märchen gefunden');
      const filters = device === 'desktop' ? page.getByRole('complementary', { name: 'Filter' }) : page.getByRole('dialog', { name: 'Filter' });
      if (device !== 'desktop') await catalog(page).getByRole('button', { name: 'Filter', exact: true }).click();
      await filters.getByText('Herkunft', { exact: true }).click();
      await filters.getByRole('checkbox', { name: 'Europa', exact: true }).check();
      if (device !== 'desktop') {
        await capture('filter-' + device + '-' + theme);
        await filters.getByRole('button', { name: 'Schließen' }).click();
      }
      await expect(statement(page)).toHaveText('2 Märchen gefunden');
      await capture('katalog-' + device + '-' + theme);
      await page.goto('/#/taxonomy/origin');
      await expect(catalog(page).locator('.origin-tree').getByText('Norwegen', { exact: true })).toBeVisible();
      await capture('herkunft-' + device + '-' + theme);
      await page.goto('/#/collections');
      await expect(link(page, 'Für den nächsten Erzählabend')).toBeVisible();
      await capture('sammlungen-' + device + '-' + theme);
      if (device === 'desktop') {
        await page.goto('/#/taxonomy/tag');
        await expect(catalog(page).locator('details').filter({ has: page.locator('summary').getByText('Themen') }).getByText('Heimkehr', { exact: true })).toBeVisible();
        await capture('schlagwoerter-desktop-' + theme);
      }
      if (device === 'tablet') {
        await page.goto('/#/collections/' + dynamic.id + '/edit');
        await expect(catalog(page).getByRole('heading', { name: 'Sammlung bearbeiten' })).toBeVisible();
        await capture('dynamische-sammlung-tablet-' + theme);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    }
  }
});
