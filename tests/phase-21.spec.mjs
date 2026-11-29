import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { hashPassword } from '../apps/api/dist/auth.js';
import { fixturePng, testDatabaseUrl } from './fixtures.mjs';

const account = { login: 'fixture-design-' + randomBytes(5).toString('hex'), password: 'synthetic-design-password' };
const legacyText = '## Am Waldrand\r\n\r\n**Erste Zeile**, *zweite Zeile* und <img src=x>.\r\n  Ein letzter Satz.  ';
let storyRoute, versionRoute, bookRoute, cookies;

test.beforeAll(async ({ request, baseURL }) => {
  const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
  try {
    await pool.query(`WITH person AS (
      INSERT INTO users (login, password_hash) VALUES ($1, $2) RETURNING id
    ), library AS (
      INSERT INTO libraries (name) VALUES ('Meine Bibliothek') RETURNING id
    )
    INSERT INTO memberships (user_id, library_id, role) SELECT person.id, library.id, 'owner' FROM person, library`,
    [account.login, await hashPassword(account.password)]);
  } finally {
    await pool.end();
  }
  const headers = { origin: baseURL };
  expect((await request.post('/api/v1/session', { headers, data: account })).status()).toBe(204);
  ({ cookies } = await request.storageState());
  async function post(path, data) {
    const response = await request.post('/api/v1' + path, { headers, data });
    expect(response.status()).toBe(201);
    return response.json();
  }
  const book = await post('/sources', { type: 'book', title: 'Nordlicht und Waldpfade', editor: 'Fixture Herausgabe', year: '1924' });
  bookRoute = '/sources/' + book.id;
  await post('/sources', { type: 'book', title: 'Geschichten am Hafen', author: 'Fixture Autorin', year: '1936' });
  await post('/sources', { type: 'book', title: 'Erzählungen aus dem Norden', editor: 'Fixture Herausgabe' });
  const story = await post('/stories', {
    story: { title: 'Der Schlüssel im Birkenhain', origin: 'Skandinavien', favorite: true, status: 'repertoire',
      summary: 'Eine Reisende findet im Birkenhain einen Schlüssel und folgt den Spuren im Schnee.' },
    version: { content: legacyText, personalDurationSeconds: 375, sources: [{ sourceId: book.id, pages: '24–27' }] },
  });
  storyRoute = '/stories/' + story.id;
  versionRoute = storyRoute + '/versions/' + story.preferredVersionId;
  await post(storyRoute + '/versions', { title: 'Zweite Fassung', content: 'Synthetischer Text für die zweite Fassung.' });
  await post('/stories', { story: { title: 'Die Lichter über dem Moor', origin: 'Norddeutschland', status: 'planned',
    summary: 'Am Rand eines Moors zeigen drei kleine Lichter einen Weg nach Hause.' }, version: { writtenTemplate: true } });
  await post('/stories', { story: { title: 'Das Haus am Fjord', origin: 'Norwegen',
    summary: 'Ein stilles Haus am Wasser und ein unerwarteter Besuch.' }, version: { writtenTemplate: true } });
});

async function signIn(page) {
  await page.context().addCookies(cookies);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Meine Bibliothek' })).toBeVisible();
}

test('Bibliothek, einklappbare Navigation, getrennte Ansichten und Formularbereiche', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Seitenleiste ausklappen' })).toBeVisible();
  await page.getByRole('link', { name: 'Märchenbücher' }).click();
  await expect(page.getByText('1 Märchen', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Liste' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Alle Märchen' }).click();
  await expect(page.getByRole('button', { name: 'Karten' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Märchen aufnehmen' }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Fixture Formular');
  await page.getByRole('group', { name: 'Alternativtitel', exact: true }).getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByLabel('Alternativtitel 1').fill('Fixture Alternative');
  await page.getByRole('button', { name: 'Einordnung', exact: true }).click();
  await page.getByRole('group', { name: 'Kulturkreise', exact: true }).getByRole('button', { name: 'Hinzufügen' }).click();
  await page.getByLabel('Kulturkreise 1').fill('Fixture Kultur');
  await page.getByRole('button', { name: 'Fassung und schriftliche Vorlage' }).click();
  await page.getByLabel('Minuten', { exact: true }).fill('6');
  await page.getByLabel('Sekunden', { exact: true }).fill('15');
  await page.getByRole('button', { name: 'Märchentext', exact: true }).click();
  await page.getByRole('textbox', { name: 'Märchentext' }).fill('Fixture für die Aufnahme.');
  await page.getByRole('button', { name: 'Grundinformationen', exact: true }).click();
  await expect(page.getByLabel('Alternativtitel 1')).toHaveValue('Fixture Alternative');
  expect(await page.getByRole('button', { name: 'Speichern' }).boundingBox()).not.toBeNull();
  await expect(page.getByRole('button', { name: 'Speichern' })).toBeInViewport();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Fixture Kultur', { exact: false })).toBeVisible();
  const favorite = page.getByRole('button', { name: 'Favorit', exact: true });
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  const story = await (await page.request.get('/api/v1' + new URL(page.url()).hash.slice(1))).json();
  expect(story.favorite).toBe(true);
  const version = await (await page.request.get('/api/v1' + new URL(page.url()).hash.slice(1) + '/versions/' + story.preferredVersionId)).json();
  expect(version.personalDurationSeconds).toBe(375);
});

test('Alttext, Rich Text, Drag-and-drop und dauerhaft sortierte Originalseiten', async ({ page }) => {
  await signIn(page);
  await page.goto('/#' + versionRoute + '/edit');
  const editor = page.getByRole('textbox', { name: 'Märchentext' });
  await expect(editor.locator('h2')).toHaveText('Am Waldrand');
  await expect(editor.locator('strong')).toHaveText('Erste Zeile');
  await expect(editor.locator('em')).toHaveText('zweite Zeile');
  await expect(editor.locator('img')).toHaveCount(0);
  await page.getByLabel('Übersetzt von').fill('Fixture Übersetzung');
  await expect(page.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
  expect((await (await page.request.get('/api/v1' + versionRoute)).json()).content).toBe(legacyText);

  await editor.locator('p').last().click();
  await editor.press('End');
  await editor.press('Enter');
  await page.getByRole('button', { name: 'Zitat' }).click();
  await page.getByRole('button', { name: 'Unterstrichen' }).click();
  await page.keyboard.insertText('Fixture Zitat');
  await expect(editor.locator('blockquote u')).toHaveText('Fixture Zitat');
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(editor.locator('blockquote u')).toHaveCount(0);
  await page.getByRole('button', { name: 'Wiederholen' }).click();
  await expect(editor.locator('blockquote u')).toHaveText('Fixture Zitat');
  await expect(page.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
  await page.reload();
  await expect(editor.locator('blockquote u')).toHaveText('Fixture Zitat');
  await expect(editor.locator('strong')).toHaveText('Erste Zeile');

  await page.goto('/#' + versionRoute);
  await page.getByRole('link', { name: 'Quellen zuordnen' }).click();
  await expect(page.getByRole('group', { name: 'Quellenangaben', exact: true })).toBeFocused();
  await page.getByRole('link', { name: 'Zurück', exact: true }).click();
  const originals = page.getByRole('region', { name: 'Originalseiten' });
  const transfer = await page.evaluateHandle(bytes => {
    const files = new DataTransfer();
    for (const name of ['fixture-eins.png', 'fixture-zwei.png']) {
      files.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }));
    }
    return files;
  }, [...fixturePng]);
  await originals.locator('form').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(originals.getByRole('img')).toHaveCount(2);
  await originals.locator('figure').nth(1).getByRole('button', { name: 'Nach vorne' }).click();
  await expect(originals.locator('figure').first().getByRole('img')).toHaveAttribute('alt', 'fixture-zwei.png');
  await page.reload();
  await expect(originals.locator('figure').first().getByRole('img')).toHaveAttribute('alt', 'fixture-zwei.png');
  await originals.getByRole('button', { name: '„fixture-zwei.png“ vergrößern' }).click();
  await expect(page.getByRole('dialog', { name: 'fixture-zwei.png' }).getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'fixture-zwei.png' })).toBeHidden();
});

test('Gestalterische Abnahme auf Desktop, Tablet und Smartphone', async ({ page }, info) => {
  const destination = process.env.TALERA_SCREENSHOTS_DIR;
  if (destination) await mkdir(destination, { recursive: true });
  await signIn(page);
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: destination ? destination + '/' + name + '.png' : info.outputPath(name + '.png'),
      animations: 'disabled' });
  }
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1366, height: 960 });
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Der Schlüssel im Birkenhain' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1366);
    await capture('bibliothek-desktop-' + colorScheme);
    await page.goto('/#/books');
    await expect(page.getByRole('link', { name: 'Nordlicht und Waldpfade' })).toBeVisible();
    await capture('buecher-desktop-' + colorScheme);
    await page.goto('/#' + storyRoute);
    await expect(page.getByText('Nordlicht und Waldpfade', { exact: true })).toBeVisible();
    await capture('detail-desktop-' + colorScheme);
    await page.goto('/#' + versionRoute + '/edit');
    const editor = page.getByRole('textbox', { name: 'Märchentext' });
    await expect(editor).toBeVisible();
    await page.getByRole('button', { name: 'Märchentext', exact: true }).click();
    await editor.blur();
    await capture('editor-desktop-' + colorScheme);
    await page.goto('/#' + versionRoute + '/read');
    await expect(page.getByRole('heading', { name: 'Am Waldrand' })).toBeVisible();
    await capture('lesen-desktop-' + colorScheme);

    await page.setViewportSize({ width: 820, height: 1060 });
    await page.goto('/#' + bookRoute);
    await expect(page.getByRole('link', { name: 'Der Schlüssel im Birkenhain' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(820);
    await capture('buch-tablet-' + colorScheme);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/new-story');
    await expect(page.getByRole('heading', { name: 'Grundinformationen' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await capture('aufnahme-smartphone-' + colorScheme);
    await page.getByRole('button', { name: 'Navigation' }).click();
    await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
    await capture('navigation-smartphone-' + colorScheme);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Navigation' })).toBeFocused();
  }
});
