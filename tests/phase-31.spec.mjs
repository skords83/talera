import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { createBrowserSession, expectStoryCatalog } from './browser-fixtures.mjs';

const sizes = [
  ['smartphone-kompakt', { width: 360, height: 800 }],
  ['smartphone', { width: 390, height: 844 }],
  ['tablet', { width: 834, height: 1112 }],
  ['desktop', { width: 1440, height: 1000 }],
  ['desktop-gross', { width: 1920, height: 1080 }],
];
const main = page => page.getByRole('main');

async function library(request, baseURL) {
  const cookie = await createBrowserSession(baseURL);
  const headers = { origin: baseURL, cookie: cookie.name + '=' + cookie.value };
  async function send(method, path, data) {
    const response = await request.fetch('/api/v1' + path, { method, headers, data });
    expect(response.ok(), method + ' ' + path).toBeTruthy();
    return response.status() === 204 ? undefined : response.json();
  }
  const post = (path, data) => send('POST', path, data);
  const terms = await send('GET', '/taxonomy');
  const group = terms.find(term => term.standardKey === 'theme');
  const root = await post('/taxonomy', { kind: 'origin', name: 'Afrika', parentId: null });
  const central = await post('/taxonomy', { kind: 'origin', name: 'Zentralafrika', parentId: root.id });
  const country = await post('/taxonomy', { kind: 'origin', name: 'Demokratische Republik Kongo', parentId: central.id });
  const other = await post('/taxonomy', { kind: 'origin', name: 'Nördliche Inseln hinter dem schmalen Nebelmeer', parentId: null });
  const tag = await post('/taxonomy', { kind: 'tag', name: 'Aufbruch', parentId: group.id });
  const target = await post('/taxonomy', { kind: 'tag', name: 'Wiederkehr', parentId: group.id });
  const culture = await post('/taxonomy', { kind: 'culture', name: 'Synthetischer Erzählkreis', parentId: null });
  const manual = await post('/collections', { name: 'An langen Abenden', filter: null });
  const dynamic = await post('/collections', { name: 'Aus Zentralafrika', filter: {
    version: 1, criteria: { origins: [central.id], tags: [tag.id], descending: true, sort: 'created' },
  } });
  async function story(title, index) {
    return post('/stories', { story: {
      title, summary: 'In einer stillen Nacht führt ein Licht über den Fluss. Am anderen Ufer wartet eine unerwartete Nachricht.',
      ...(index === 239 ? { origin: 'Kongo?' } : { originIds: [index % 2 === 0 ? country.id : other.id] }),
      tagIds: [tag.id], cultureIds: [culture.id],
      status: index % 3 ? 'planned' : 'repertoire', favorite: index % 3 === 0,
    }, version: { content: 'Synthetischer Testtext. '.repeat(40), ...(index % 2 === 0 ? { personalDurationSeconds: 420 } : {}) } });
  }
  return { cookie, send, post, root, central, country, group, tag, target, dynamic, manual, story };
}

async function open(page, data, route = '/#/') {
  await page.context().addCookies([data.cookie]);
  await page.goto(route);
}

test('Herkunftssuche öffnet Vorfahren und legt Unterregionen mit Tastaturfokus an', async ({ page, request, baseURL }) => {
  const data = await library(request, baseURL);
  await open(page, data, '/#/taxonomy/origin');
  await main(page).getByRole('button', { name: 'Afrika einklappen', exact: true }).click();
  await expect(main(page).getByText('Demokratische Republik Kongo')).toHaveCount(0);
  const search = main(page).getByRole('searchbox', { name: 'Herkunft suchen' });
  await search.fill('republik kongo');
  await expect(main(page).getByText('Afrika', { exact: true })).toBeVisible();
  await expect(main(page).getByText('Zentralafrika', { exact: true })).toBeVisible();
  await expect(main(page).getByText('Nördliche Inseln hinter dem schmalen Nebelmeer')).toHaveCount(0);
  const actions = main(page).getByLabel('Aktionen für „Zentralafrika“');
  await actions.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(main(page).getByRole('button', { name: 'Bearbeiten' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Unterregion anlegen' });
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await expect(dialog.getByLabel('Übergeordnete Region')).toHaveValue(data.central.id);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(actions).toBeFocused();
  await actions.click();
  await main(page).getByRole('button', { name: 'Unterregion anlegen' }).click();
  await dialog.getByLabel('Name').fill('Republik Kongo');
  await dialog.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(search).toBeFocused();
  await expect(main(page).getByText('Republik Kongo', { exact: true })).toBeVisible();
});

test('Touch-Filter behält Auswahl und zeigt die genaue kombinierte Trefferzahl', async ({ browser, request, baseURL }) => {
  const data = await library(request, baseURL);
  await data.story('Die Fährfrau', 0);
  await data.story('Am Nordufer', 1);
  const context = await browser.newContext({ baseURL, viewport: sizes[0][1], hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await open(page, data);
    const trigger = main(page).getByRole('button', { name: 'Filter', exact: true });
    await trigger.tap();
    const dialog = page.getByRole('dialog', { name: 'Filter' });
    await expect(dialog.getByRole('button', { name: '2 Märchen anzeigen' })).toBeEnabled();
    await dialog.getByText('Herkunft', { exact: true }).tap();
    await dialog.getByRole('button', { name: 'Afrika ausklappen' }).tap();
    await dialog.getByText('Zentralafrika', { exact: true }).tap();
    await expect(dialog.getByRole('button', { name: '1 Märchen anzeigen' })).toBeEnabled();
    await dialog.getByRole('checkbox', { name: 'Vorgemerkt' }).tap();
    await expect(dialog.getByRole('button', { name: '0 Märchen anzeigen' })).toBeEnabled();
    await dialog.getByRole('button', { name: '0 Märchen anzeigen' }).tap();
    await expect(trigger).toBeFocused();
    await expect(main(page).getByText('0 Märchen gefunden')).toBeVisible();
    await trigger.tap();
    await dialog.getByText('Herkunft', { exact: false }).filter({ has: page.locator('.filter-number') }).tap();
    await expect(dialog.getByRole('checkbox', { name: 'Zentralafrika', exact: true })).toBeChecked();
    await dialog.getByRole('button', { name: 'Zurücksetzen' }).tap();
    await dialog.getByRole('button', { name: '2 Märchen anzeigen' }).tap();
    await expect(main(page).getByText('2 Märchen gefunden')).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Sammlungsgrößen, Kartenaktionen und Schlagwort-Merge erhalten Zuordnungen', async ({ page, request, baseURL }) => {
  const data = await library(request, baseURL);
  const first = await data.story('Die Fährfrau', 0);
  const second = await data.story('Am Nordufer', 1);
  await data.send('PUT', '/collections/' + data.manual.id + '/stories/' + second.id, { included: true });
  await open(page, data, '/#/collections');
  const manual = main(page).getByRole('listitem').filter({ hasText: data.manual.name });
  const dynamic = main(page).getByRole('listitem').filter({ hasText: data.dynamic.name });
  await expect(manual.getByText('Manuell · 1 Märchen')).toBeVisible();
  await expect(dynamic.getByText('Dynamisch · 1 Märchen')).toBeVisible();
  const cardLink = dynamic.getByRole('link', { name: data.dynamic.name, exact: true });
  await cardLink.focus();
  await expect(cardLink).toBeFocused();
  const metadata = await dynamic.getByText('Dynamisch · 1 Märchen').boundingBox();
  await page.mouse.click(metadata.x + 15, metadata.y + 5);
  await expect(main(page).getByRole('link', { name: 'Die Fährfrau' })).toBeVisible();
  const favorite = main(page).getByRole('button', { name: 'Favorit · Die Fährfrau' });
  await favorite.focus();
  await page.keyboard.press('Space');
  await expect(favorite).toHaveAttribute('aria-pressed', 'false');
  expect((await data.send('GET', '/stories/' + first.id)).favorite).toBe(false);
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/#/favorites');
  await expect(main(page).getByText('1 Märchen gefunden')).toBeVisible();
  await favorite.focus();
  await page.keyboard.press('Space');
  await expect(main(page).getByText('0 Märchen gefunden')).toBeVisible();
  await expect(main(page).getByRole('searchbox', { name: 'Märchen suchen' })).toBeFocused();
  await page.goto('/#/collections');
  await dynamic.getByLabel('Aktionen für „Aus Zentralafrika“').click();
  await dynamic.getByRole('link', { name: 'Bearbeiten' }).click();
  await expect(main(page).getByText('1 Märchen gefunden')).toBeVisible();
  await main(page).getByRole('checkbox', { name: 'Vorgemerkt' }).check();
  await expect(main(page).getByText('0 Märchen gefunden')).toBeVisible();
  await main(page).getByRole('checkbox', { name: 'Vorgemerkt' }).uncheck();
  await main(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(main(page).getByRole('link', { name: 'Die Fährfrau' })).toBeVisible();
  await expect((await data.send('GET', '/collections')).find(item => item.id === data.dynamic.id).filter)
    .toEqual(data.dynamic.filter);
  await page.goto('/#/taxonomy/tag');
  const themes = main(page).locator('summary').filter({ hasText: /^Themen\s*2$/ });
  await themes.click();
  await expect(main(page).getByText('Aufbruch', { exact: true })).toBeHidden();
  await themes.click();
  await main(page).getByLabel('Aktionen für „Aufbruch“').click();
  await main(page).getByRole('button', { name: 'Bearbeiten' }).click();
  const dialog = page.getByRole('dialog', { name: 'Eintrag bearbeiten' });
  await dialog.getByLabel('Ziel-Schlagwort').selectOption(data.target.id);
  await expect(dialog.getByRole('heading', { name: 'Vorschau der Zusammenführung' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Zusammenführen', exact: true }).click();
  await dialog.getByRole('button', { name: 'Zusammenführung bestätigen' }).click();
  await expect(dialog).toBeHidden();
  expect((await data.send('GET', '/stories/' + first.id)).tagIds).toEqual([data.target.id]);
  expect((await data.send('GET', '/collections')).find(item => item.id === data.dynamic.id).filter.criteria.tags)
    .toEqual([data.target.id]);
});

test('Abnahme aller acht Ansichten auf fünf Viewports in Hell und Dunkel', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000);
  const data = await library(request, baseURL);
  for (let index = 0; index < 240; index++) {
    const number = String(index + 1).padStart(3, '0');
    await data.story(index === 0
      ? 'Als die Hüterin des Lichts den langen Weg über das Nebelmeer und durch die Wälder bis zum stillen Ufer nahm'
      : 'Erzählstück ' + number + ' · ' + ['Am Fluss', 'Unter Birken', 'Im Nebel'][index % 3], index);
  }
  for (let index = 1; index <= 20; index++) {
    await data.post('/taxonomy', { kind: 'tag', name: 'Motiv ' + String(index).padStart(2, '0'), parentId: data.group.id });
    const filter = index % 3 === 0 ? { version: 1, criteria: { q: 'Erzählstück', statuses: ['planned'] } } : null;
    await data.post('/collections', { name: 'Lesestapel ' + String(index).padStart(2, '0'), filter });
    if (index <= 7) await data.post('/taxonomy', { kind: 'origin', name: 'Testregion ' + index, parentId: data.central.id });
  }
  await data.post('/taxonomy', { kind: 'tag', name: 'Einzelnes Testmotiv', parentId: null });
  const directory = process.env.TALERA_PHASE31_SCREENSHOTS_DIR;
  if (directory) await mkdir(directory, { recursive: true });
  await page.context().addCookies([data.cookie]);

  async function verifyAndCapture(view, device, theme, viewport) {
    const root = page.getByRole('dialog').filter({ visible: true });
    const overflow = await page.evaluate(() => {
      const documentWidth = document.documentElement.clientWidth;
      const dialog = document.querySelector('dialog[open]');
      return {
        document: document.documentElement.scrollWidth - documentWidth,
        dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0,
      };
    });
    expect(overflow, view + ' · ' + device + ' · ' + theme).toEqual({ document: 0, dialog: 0 });
    const box = await (await root.count() ? root : main(page)).boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    if (directory) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: directory + '/' + [view, device, theme].join('-') + '.png', animations: 'disabled' });
    }
  }

  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    for (const [device, viewport] of sizes) {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expectStoryCatalog(page);
      await main(page).getByRole('button', { name: 'Karten', exact: true }).click();
      await expect(main(page).getByText('240 Märchen gefunden')).toBeVisible();
      const search = main(page).getByRole('searchbox', { name: 'Märchen suchen' });
      const placeholderContrast = await search.evaluate(field => {
        const luminance = color => {
          const rgb = color.match(/\d+/g).slice(0, 3).map(Number);
          const linear = rgb.map(value => {
            const channel = value / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
          });
          return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
        };
        const placeholder = getComputedStyle(field, '::placeholder');
        const background = getComputedStyle(field).backgroundColor;
        const [low, high] = [luminance(placeholder.color), luminance(background)].sort((a, b) => a - b);
        return { ratio: (high + .05) / (low + .05), opacity: placeholder.opacity };
      });
      expect(placeholderContrast.ratio).toBeGreaterThanOrEqual(4.5);
      expect(placeholderContrast.opacity).toBe('1');
      const first = main(page).locator('.story-catalog > li').first();
      await expect(first.getByText('gemessen', { exact: false })).toBeVisible();
      expect((await first.boundingBox()).y).toBeLessThan(viewport.height * .5);
      await verifyAndCapture('karten', device, theme, viewport);
      await main(page).getByRole('button', { name: 'Liste', exact: true }).click();
      await expect(main(page).locator('.story-catalog.list')).toBeVisible();
      await verifyAndCapture('liste', device, theme, viewport);
      const desktop = viewport.width >= 1200;
      if (!desktop) await main(page).getByRole('button', { name: 'Filter', exact: true }).click();
      const filter = desktop ? page.getByRole('complementary', { name: 'Filter' }) : page.getByRole('dialog', { name: 'Filter' });
      await filter.getByText('Herkunft', { exact: true }).click();
      await filter.getByRole('searchbox', { name: 'Herkunft suchen' }).fill('kongo');
      await filter.getByRole('checkbox', { name: 'Afrika', exact: true }).check();
      await filter.getByRole('checkbox', { name: 'Vorgemerkt' }).check();
      if (desktop) await expect(main(page).getByText('80 Märchen gefunden')).toBeVisible();
      else await expect(filter.getByRole('button', { name: '80 Märchen anzeigen' })).toBeEnabled();
      await verifyAndCapture('filter', device, theme, viewport);
      if (!desktop) {
        if (device === 'smartphone-kompakt') {
          const close = filter.getByRole('button', { name: 'Schließen' });
          const show = filter.getByRole('button', { name: '80 Märchen anzeigen' });
          const [header, footer] = await Promise.all([close.boundingBox(), show.boundingBox()]);
          await filter.getByText('Schlagwörter', { exact: true }).click();
          await filter.locator('summary').filter({ hasText: /^Themen$/ }).click();
          const scrolled = await filter.locator('.filter-dialog-scroll').evaluate(panel => {
            panel.scrollTop = panel.scrollHeight;
            return panel.scrollTop;
          });
          expect(scrolled).toBeGreaterThan(0);
          expect((await close.boundingBox()).y).toBe(header.y);
          expect((await show.boundingBox()).y).toBe(footer.y);
        }
        await page.keyboard.press('Escape');
      }

      await page.goto('/#/taxonomy/origin');
      await expect(main(page).getByText('Demokratische Republik Kongo')).toBeVisible();
      await expect(main(page).getByText('Ungeprüfte Herkunft', { exact: true })).toHaveCount(1);
      await verifyAndCapture('herkunft', device, theme, viewport);
      await main(page).getByRole('button', { name: 'Region anlegen' }).click();
      await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused();
      await verifyAndCapture('dialog', device, theme, viewport);
      await page.keyboard.press('Escape');

      await page.goto('/#/taxonomy/tag');
      await expect(main(page).getByText('Aufbruch', { exact: true })).toBeVisible();
      await verifyAndCapture('schlagwoerter', device, theme, viewport);
      await page.goto('/#/collections');
      await expect(main(page).getByText('Dynamisch · 120 Märchen')).toBeVisible();
      await verifyAndCapture('sammlungen', device, theme, viewport);
      await page.goto('/#/collections/' + data.dynamic.id + '/edit');
      await expect(main(page).getByText('120 Märchen gefunden')).toBeVisible();
      await verifyAndCapture('sammlung-bearbeiten', device, theme, viewport);
    }
  }
});
