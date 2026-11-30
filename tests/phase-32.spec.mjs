import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { storyFields } from '@talera/domain';
import { createBrowserSession, expectStoryCatalog } from './browser-fixtures.mjs';

const devices = [
  ['smartphone-kompakt', 360, 800],
  ['smartphone', 390, 844],
  ['tablet', 834, 1112],
  ['desktop-niedrig', 1366, 768],
  ['desktop', 1440, 1000],
  ['desktop-gross', 1920, 1080],
];
const main = page => page.getByRole('main');
const quick = page => main(page).getByRole('group', { name: 'Schnellfilter' });
const preset = (page, name) => quick(page).getByRole('button', { name, exact: true });
const admin = nav => nav.getByRole('button', { name: 'Verwaltung', exact: true });
const result = (page, total) => expect(main(page).getByText(
  total === 1 ? '1 Märchen gefunden' : total + ' Märchen gefunden',
  { exact: true },
)).toBeVisible();

async function fixture(page, request, baseURL) {
  const cookie = await createBrowserSession(baseURL);
  await page.context().addCookies([cookie]);
  async function send(method, path, data) {
    const response = await request.fetch('/api/v1' + path, {
      method, data, headers: { origin: baseURL, cookie: cookie.name + '=' + cookie.value },
    });
    expect(response.ok(), method + ' ' + path).toBeTruthy();
    return response.status() === 204 ? undefined : response.json();
  }
  const origin = await send('POST', '/taxonomy', { kind: 'origin', name: 'Synthetisches Fjordland', parentId: null });
  const story = (title, status, favorite, fromFjord = true) => send('POST', '/stories', {
    story: { title, status, favorite, originIds: fromFjord ? [origin.id] : [],
      summary: 'Synthetische Beschreibung für die Katalogabnahme.' },
    version: { content: 'Synthetischer Testtext.', personalDurationSeconds: 360 },
  });
  return { send, story, origin };
}

test('Verwaltung ist per Tastatur erreichbar, merkt die Auswahl und öffnet sich auf Verwaltungsseiten', async ({ page, request, baseURL }) => {
  await fixture(page, request, baseURL);
  await page.goto('/');
  await expectStoryCatalog(page);
  const nav = page.locator('.sidebar').getByRole('navigation');
  await expect(nav.getByRole('link')).toHaveText(['Bibliothek', 'Posteingang', 'Sammlungen', 'Märchenbücher', 'Weitere Quellen', 'Einstellungen']);
  await expect(nav.getByRole('button', { name: 'Abmelden' })).toBeVisible();
  await expect(admin(nav)).toHaveAttribute('aria-expanded', 'false');
  await nav.getByRole('link', { name: 'Weitere Quellen' }).focus();
  await page.keyboard.press('Tab');
  await expect(admin(nav)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(admin(nav)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Schlagwörter' })).toBeFocused();
  await page.reload();
  await expect(admin(nav)).toHaveAttribute('aria-expanded', 'true');
  await admin(nav).click();
  await page.reload();
  await expect(admin(nav)).toHaveAttribute('aria-expanded', 'false');
  await page.goto('/#/taxonomy/culture');
  await expect(admin(nav)).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Kulturkreise' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Archiv', exact: true }).click();
  await expect(main(page).getByRole('heading', { name: 'Archiv' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Archiv', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(quick(page)).toHaveCount(0);
});

test('Schnellfilter und Filterleiste teilen Status, Favoriten und unabhängige Kriterien', async ({ page, request, baseURL }) => {
  const { story, send, origin } = await fixture(page, request, baseURL);
  await story('Fixture gesammelt', 'collected', true);
  await story('Fixture vorgemerkt', 'planned', true);
  const changing = await story('Fixture Repertoire', 'repertoire', false);
  await story('Fixture andere Herkunft', 'planned', true, false);
  const collection = await send('POST', '/collections', { name: 'Fixture dynamische Sammlung',
    filter: { version: 1, criteria: { statuses: ['planned'], favorite: true, origins: [origin.id] } } });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await result(page, 4);
  const filters = page.getByRole('complementary', { name: 'Filter' });
  await filters.getByText('Herkunft', { exact: true }).click();
  await filters.getByRole('checkbox', { name: 'Synthetisches Fjordland' }).check();
  await preset(page, 'Gesammelt').click();
  await expect(filters.getByRole('checkbox', { name: 'Gesammelt' })).toBeChecked();
  await preset(page, 'Favoriten').focus();
  await page.keyboard.press('Enter');
  await expect(filters.getByRole('checkbox', { name: 'Favoriten' })).toBeChecked();
  await result(page, 1);
  await filters.getByRole('checkbox', { name: 'Vorgemerkt' }).check();
  await result(page, 2);
  for (const label of ['Gesammelt', 'Vorgemerkt', 'Favoriten']) {
    await expect(preset(page, label)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(preset(page, 'Alle Märchen')).toHaveAttribute('aria-pressed', 'false');
  await preset(page, 'Im Repertoire').click();
  await result(page, 0);
  await expect(filters.getByRole('checkbox', { name: 'Gesammelt' })).not.toBeChecked();
  await expect(filters.getByRole('checkbox', { name: 'Im Repertoire' })).toBeChecked();
  await expect(preset(page, 'Favoriten')).toHaveAttribute('aria-pressed', 'true');
  await preset(page, 'Alle Märchen').click();
  await expect(filters.getByRole('checkbox', { name: 'Synthetisches Fjordland' })).toBeChecked();
  await expect(filters.getByRole('checkbox', { name: 'Favoriten' })).not.toBeChecked();
  await expect(filters.getByRole('checkbox', { name: 'Im Repertoire' })).not.toBeChecked();
  await result(page, 3);
  await page.goto('/#/collections/' + collection.id);
  await result(page, 1);
  await expect(quick(page)).toHaveCount(0);
  await send('PUT', '/stories/' + changing.id, {
    story: { ...storyFields.strip().parse(changing), status: 'planned', favorite: true },
    preferredVersionId: changing.preferredVersionId, archived: false, revision: changing.revision,
  });
  await page.reload();
  await result(page, 2);
  expect((await send('GET', '/collections')).find(item => item.id === collection.id).filter).toEqual(collection.filter);
});

test('Bisherige Status-URLs öffnen die Bibliothek mit passenden editierbaren Filtern', async ({ page, request, baseURL }) => {
  const { story } = await fixture(page, request, baseURL);
  await story('Fixture gesammelt', 'collected', true);
  await story('Fixture vorgemerkt', 'planned', false);
  await story('Fixture Repertoire', 'repertoire', false);
  for (const [legacy, query, label, title] of [
    ['favorites', 'favorite=true', 'Favoriten', 'Fixture gesammelt'],
    ['collected', 'status=collected', 'Gesammelt', 'Fixture gesammelt'],
    ['planned', 'status=planned', 'Vorgemerkt', 'Fixture vorgemerkt'],
    ['repertoire', 'status=repertoire', 'Im Repertoire', 'Fixture Repertoire'],
  ]) {
    await page.goto('/#/' + legacy);
    await expectStoryCatalog(page);
    await expect(page).toHaveURL(new RegExp('#/\\?' + query + '$'));
    await expect(preset(page, label)).toHaveAttribute('aria-pressed', 'true');
    await result(page, 1);
    await expect(main(page).getByRole('link', { name: title })).toBeVisible();
    await preset(page, 'Alle Märchen').click();
    await result(page, 3);
  }
});

test('Touch und Tastatur erreichen horizontal verborgene Schnellfilter', async ({ browser, request, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const { story } = await fixture(page, request, baseURL);
    await story('Fixture Repertoire', 'repertoire', true);
    await page.goto('/#/repertoire');
    await result(page, 1);
    const scroll = () => quick(page).evaluate(element => element.scrollLeft);
    await expect.poll(scroll).toBeGreaterThan(0);
    const last = preset(page, 'Im Repertoire');
    expect((await last.boundingBox()).x + (await last.boundingBox()).width)
      .toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Filter', exact: true }).tap();
    const dialog = page.getByRole('dialog', { name: 'Filter' });
    await expect(dialog.getByRole('checkbox', { name: 'Im Repertoire' })).toBeChecked();
    await dialog.getByRole('checkbox', { name: 'Favoriten' }).tap();
    await dialog.getByRole('button', { name: '1 Märchen anzeigen' }).tap();
    await expect(preset(page, 'Favoriten')).toHaveAttribute('aria-pressed', 'true');
    await preset(page, 'Vorgemerkt').focus();
    await page.keyboard.press('Tab');
    await expect(last).toBeFocused();
    await page.keyboard.press('Space');
    await expect(last).toHaveAttribute('aria-pressed', 'false');
    await expect(preset(page, 'Favoriten')).toHaveAttribute('aria-pressed', 'true');
    const trigger = page.getByRole('button', { name: 'Navigation' });
    await trigger.tap();
    const menu = page.getByRole('dialog', { name: 'Navigation' });
    await admin(menu).tap();
    await expect(menu.getByRole('link', { name: 'Archiv' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});

test('Nur die mittlere Navigation scrollt bei knapper Höhe', async ({ page, request, baseURL }) => {
  await fixture(page, request, baseURL);
  await page.setViewportSize({ width: 1366, height: 300 });
  await page.goto('/');
  const sidebar = page.locator('.sidebar');
  await admin(sidebar).click();
  const head = sidebar.locator('.sidebar-brand');
  const footer = sidebar.locator('.nav-bottom');
  const positions = async () => [(await head.boundingBox()).y, (await footer.boundingBox()).y];
  const before = await positions();
  const metrics = await sidebar.locator('.nav-scroll').evaluate(element => {
    element.scrollTop = element.scrollHeight;
    return { top: element.scrollTop, scrollbar: element.offsetWidth - element.clientWidth };
  });
  expect(metrics.top).toBeGreaterThan(0);
  expect(metrics.scrollbar).toBeLessThanOrEqual(10);
  expect(await positions()).toEqual(before);
  await expect(footer.getByRole('button', { name: 'Abmelden' })).toBeInViewport();
});

test('Visuelle Abnahme auf sechs Viewports in Hell und Dunkel', async ({ page, request, baseURL }) => {
  test.setTimeout(150_000);
  const { story } = await fixture(page, request, baseURL);
  for (let index = 0; index < 144; index++) {
    const title = 'Erzählstück ' + String(index + 1).padStart(3, '0') + ' · ' +
      ['Am stillen Fjord', 'Unter den Birken', 'Am Nordufer'][index % 3];
    await story(title, ['planned', 'collected', 'repertoire'][index % 3], index % 2 === 0, index % 4 !== 1);
  }
  const directory = process.env.TALERA_PHASE32_SCREENSHOTS_DIR;
  if (directory) await mkdir(directory, { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme });
    for (const [device, width, height] of devices) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await result(page, 144);
      const mobile = width <= 752;
      const nav = mobile ? page.getByRole('dialog', { name: 'Navigation' }) : page.locator('.sidebar');
      const capture = async view => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        if (directory) {
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({ path: directory + '/' + [view, device, theme].join('-') + '.png', animations: 'disabled' });
        }
      };
      expect((await main(page).locator('.story-catalog > li').first().boundingBox()).y).toBeLessThan(height / 2);
      await capture('bibliothek');
      if (mobile) {
        await page.getByRole('button', { name: 'Navigation' }).click();
        await capture('navigation-eingeklappt');
      }
      await admin(nav).click();
      await expect(nav.getByRole('link', { name: 'Archiv' })).toBeInViewport();
      await expect(nav.getByRole('link', { name: 'Einstellungen' })).toBeInViewport();
      await expect(nav.getByRole('button', { name: 'Abmelden' })).toBeInViewport();
      expect(await nav.locator('.nav-scroll').evaluate(element => element.scrollHeight - element.clientHeight)).toBe(0);
      await capture('navigation-ausgeklappt');
      await admin(nav).click();
      if (mobile) await page.keyboard.press('Escape');
      else {
        await nav.locator('.sidebar-brand button').click();
        await admin(nav).click();
        await expect(nav.getByRole('link', { name: 'Archiv' })).toBeInViewport();
        expect(await nav.locator('.nav-scroll').evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
        if (width === 1366) await capture('navigation-symbolansicht');
        await admin(nav).click();
        await nav.locator('.sidebar-brand button').click();
      }
      const wide = width >= 1200;
      if (!wide) await main(page).getByRole('button', { name: 'Filter', exact: true }).click();
      const filters = wide ? page.getByRole('complementary', { name: 'Filter' }) : page.getByRole('dialog', { name: 'Filter' });
      await filters.getByText('Herkunft', { exact: true }).click();
      await filters.getByRole('checkbox', { name: 'Synthetisches Fjordland' }).check();
      if (!wide) await page.keyboard.press('Escape');
      await preset(page, 'Favoriten').click();
      await preset(page, 'Im Repertoire').click();
      await result(page, 24);
      const active = preset(page, 'Im Repertoire');
      const colors = () => active.evaluate(button => {
        const style = getComputedStyle(button);
        return [style.color, style.backgroundColor];
      });
      await page.mouse.move(0, 0);
      const selectedColors = await colors();
      await active.hover();
      expect(await colors()).toEqual(selectedColors);
      await capture('filterkombination');
    }
  }
});
