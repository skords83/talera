import { expect, test } from '@playwright/test';
import pg from 'pg';
import { createOwner, hashPassword } from '../apps/api/dist/auth.js';
import { fixturePng, owner, testDatabaseUrl } from './fixtures.mjs';

const secondOwner = { login: 'fixture-browser-other', password: 'synthetic-browser-password' };

test.beforeAll(async () => {
  const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
  try {
    await createOwner(pool, owner.login, owner.password);
    const password = await hashPassword(secondOwner.password);
    await pool.query(`WITH person AS (
      INSERT INTO users (login, password_hash) VALUES ($1, $2) ON CONFLICT (login) DO NOTHING RETURNING id
    ), library AS (
      INSERT INTO libraries (name) SELECT 'Fixture Fremdbibliothek' FROM person RETURNING id
    )
    INSERT INTO memberships (user_id, library_id, role) SELECT person.id, library.id, 'owner' FROM person, library`,
    [secondOwner.login, password]);
  }
  finally { await pool.end(); }
});

async function signIn(page) {
  await page.goto('/');
  await page.getByLabel('Benutzername').fill(owner.login);
  await page.getByLabel('Passwort').fill(owner.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Meine Bibliothek' })).toBeVisible();
}

test('Buch, unbekannte Quelle, formatierter Text, Originalseite und bevorzugte Fassung', async ({ page }) => {
  const suffix = Date.now().toString();
  const book = 'Fixture Buch ' + suffix;
  const story = 'Fixture Märchen ' + suffix;
  const secondStory = 'Fixture zweites Märchen ' + suffix;
  const section = page.getByRole('main');
  await signIn(page);
  await page.getByRole('link', { name: 'Märchenbücher' }).click();
  await page.getByRole('link', { name: 'Buch anlegen' }).click();
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill(book);
  await page.getByRole('textbox', { name: 'Autor oder Autorin' }).fill('Fixture Autor');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section.getByRole('heading', { name: book })).toBeVisible();
  await expect(section.getByText('Dieses Werk ist noch keinem Märchen zugeordnet.')).toBeVisible();
  await section.getByLabel('Bild auswählen').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: fixturePng });
  await section.getByRole('button', { name: 'Bild hochladen' }).click();
  await expect(section.getByRole('img', { name: 'cover.png' })).toBeVisible();

  await page.getByRole('link', { name: 'Alle Märchen' }).click();
  await section.getByRole('link', { name: 'Märchen aufnehmen' }).click();
  await section.getByRole('textbox', { name: 'Titel', exact: true }).fill(story);
  const editor = section.getByRole('textbox', { name: 'Märchentext' });
  await editor.fill('Kapitelfixture');
  await section.getByLabel('Überschrift').selectOption('1');
  await expect(editor.locator('h1')).toHaveText('Kapitelfixture');
  await editor.press('End');
  await editor.press('Enter');
  await section.getByRole('button', { name: 'Fett', exact: true }).click();
  await page.keyboard.insertText('Formatfixture');
  await section.getByRole('button', { name: 'Fett', exact: true }).click();
  await page.keyboard.insertText(' ');
  await section.getByRole('button', { name: 'Kursiv', exact: true }).click();
  await page.keyboard.insertText('Kursivfixture');
  await section.getByRole('button', { name: 'Kursiv', exact: true }).click();
  await editor.press('Enter');
  await page.keyboard.insertText('<img src="x">');
  await section.getByRole('textbox', { name: 'Fassung · Titel' }).fill('Fixture Erstfassung');
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section.getByRole('heading', { name: story })).toBeVisible();
  await expect(section.getByText('Unbekannte Quelle', { exact: true })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Kapitelfixture' })).toBeVisible();
  await expect(section.getByText('<img src="x">', { exact: true })).toBeVisible();
  await expect(section.locator('.literary img')).toHaveCount(0);

  await section.getByRole('link', { name: 'Bearbeiten · Fassung' }).click();
  await expect(editor).toBeVisible();
  await section.getByLabel('Bild auswählen').setInputFiles({ name: 'seite.png', mimeType: 'image/png', buffer: fixturePng });
  await section.getByRole('button', { name: 'Originalseiten hochladen' }).click();
  await expect(section.getByRole('img', { name: 'seite.png' })).toBeVisible();
  const download = section.getByRole('link', { name: 'Original herunterladen' });
  const response = await page.request.get((await download.getAttribute('href')));
  expect(await response.body()).toEqual(fixturePng);

  await section.getByRole('button', { name: 'Quellenangabe hinzufügen' }).click();
  await section.getByLabel('Quellenangabe hinzufügen').selectOption({ label: book + ' · Buch' });
  await section.getByLabel('Seiten', { exact: true }).fill('12–15');
  await editor.locator('strong').click();
  await editor.press('Home');
  for (let i = 0; i < 'Formatfixture'.length; i++) await editor.press('Shift+ArrowRight');
  await page.keyboard.insertText('Gespeichertfixture');
  await expect(editor.locator('strong')).toHaveText('Gespeichertfixture');
  await expect(section.getByRole('status').filter({ hasText: /^Gespeichert$/ })).toBeVisible();
  await page.reload();
  await expect(editor.locator('strong')).toHaveText('Gespeichertfixture');
  await expect(section.getByLabel('Seiten', { exact: true })).toHaveValue('12–15');
  await expect(section.getByRole('img', { name: 'seite.png' })).toBeVisible();
  await section.getByRole('link', { name: 'Zurück' }).click();
  await expect(section.getByRole('link', { name: book })).toBeVisible();
  await section.getByRole('link', { name: 'Lesen', exact: true }).click();
  await expect(section.locator('strong')).toHaveText('Gespeichertfixture');
  await expect(section.locator('em')).toHaveText('Kursivfixture');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await section.getByText('Leseeinstellungen').click();
  await section.getByLabel('Farbschema').selectOption('sepia');
  await section.getByLabel('Schriftgröße').selectOption('large');
  await expect(section).toHaveAttribute('data-theme', 'sepia');
  await expect(section).toHaveAttribute('data-size', 'large');
  await section.getByRole('link', { name: 'Zurück' }).click();

  await section.getByRole('link', { name: 'Fassung hinzufügen' }).click();
  await section.getByRole('textbox', { name: 'Fassung · Titel' }).fill('Fixture Zweitfassung');
  await section.getByLabel('Märchentext').fill('Fixture zweiter Text');
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section.getByRole('heading', { name: 'Bearbeiten · Fixture Zweitfassung' })).toBeVisible();
  await section.getByRole('link', { name: 'Zurück' }).click();
  await section.getByRole('button', { name: 'Als bevorzugte Fassung wählen' }).click();
  await expect(section.getByRole('link', { name: 'Fixture Zweitfassung · Bevorzugt' })).toBeVisible();

  await page.getByRole('link', { name: 'Alle Märchen' }).click();
  await section.getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(section.getByRole('button', { name: 'Liste', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await section.getByRole('link', { name: story, exact: true }).click();
  await expect(section.getByRole('heading', { name: 'Fixture Zweitfassung' })).toBeVisible();
  await section.getByRole('link', { name: 'Fixture Erstfassung', exact: true }).click();
  await section.getByRole('link', { name: 'Bearbeiten · Fassung' }).click();
  page.once('dialog', dialog => dialog.accept());
  await section.getByRole('button', { name: 'Bild löschen' }).click();
  await expect(section.getByRole('img', { name: 'seite.png' })).toHaveCount(0);
  await expect(section.getByText('Noch keine Originalseiten vorhanden.')).toBeVisible();

  await page.getByRole('link', { name: 'Alle Märchen' }).click();
  await section.getByRole('link', { name: 'Märchen aufnehmen' }).click();
  await section.getByRole('textbox', { name: 'Titel', exact: true }).fill(secondStory);
  await section.getByRole('button', { name: 'Quellenangabe hinzufügen' }).click();
  await section.getByLabel('Quellenangabe hinzufügen').selectOption({ label: book + ' · Buch' });
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await section.getByRole('link', { name: book }).click();
  await expect(section.getByRole('link', { name: story, exact: true })).toBeVisible();
  await expect(section.getByRole('link', { name: secondStory, exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await section.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(section.getByRole('alert')).toContainText('noch mit Fassungen verknüpft');
});

test('Metadaten bearbeiten und Märchen auf Mobilbreite archivieren, wiederherstellen und löschen', async ({ page }) => {
  const title = 'Fixture Archiv ' + Date.now();
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page);
  const section = page.getByRole('main');
  await section.getByRole('link', { name: 'Märchen aufnehmen' }).click();
  await section.getByRole('textbox', { name: 'Titel', exact: true }).fill(title);
  await section.getByLabel('Eine schriftliche Vorlage liegt vor.').check();
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section.getByRole('heading', { name: title })).toBeVisible();
  await section.getByRole('link', { name: 'Bearbeiten', exact: true }).click();
  await section.getByRole('group', { name: 'Alternativtitel' }).getByRole('button', { name: 'Hinzufügen' }).click();
  await section.getByLabel('Alternativtitel 1').fill('Fixture Alternativtitel');
  await section.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(section.getByText('Fixture Alternativtitel')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  const menu = section.getByLabel('Weitere Aktionen');
  await menu.click();
  await section.getByRole('button', { name: 'Archivieren' }).click();
  await menu.click();
  await expect(section.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible();
  await page.getByRole('button', { name: 'Navigation' }).click();
  await page.getByRole('link', { name: 'Archiv', exact: true }).click();
  await section.getByRole('link', { name: title }).click();
  await menu.click();
  await section.getByRole('button', { name: 'Wiederherstellen' }).click();
  await menu.click();
  await expect(section.getByRole('button', { name: 'Archivieren' })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await section.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(section.getByRole('heading', { name: 'Alle Märchen' })).toBeVisible();
  await expect(section.getByRole('link', { name: title })).toHaveCount(0);
});


test('Autosave meldet Konflikte und ein zweites Konto kann private Anhänge nicht öffnen', async ({ page }) => {
  await signIn(page);
  const main = page.getByRole('main');
  const headers = { origin: new URL(page.url()).origin };
  const inserted = await page.request.post('/api/v1/stories', {
    headers, data: { story: { title: 'Fixture Konflikt ' + Date.now() }, version: { content: 'Fixture Ausgangstext' } },
  });
  expect(inserted.status()).toBe(201);
  const story = await inserted.json();
  const route = '/stories/' + story.id + '/versions/' + story.preferredVersionId;
  const upload = await page.request.post('/api/v1' + route + '/attachments', {
    headers: { ...headers, 'Content-Type': 'application/octet-stream', 'X-File-Name': 'fixture-private.png' }, data: fixturePng,
  });
  expect(upload.status()).toBe(201);
  const { id } = await upload.json();
  await page.goto('/#' + route + '/edit');
  const editor = main.getByLabel('Märchentext');
  await expect(editor).toHaveText('Fixture Ausgangstext');
  const current = await (await page.request.get('/api/v1' + route)).json();
  const concurrent = await page.request.put('/api/v1' + route, {
    headers, data: { revision: current.revision, version: { content: 'Fixture konkurrierende Änderung' } },
  });
  expect(concurrent.ok()).toBeTruthy();
  await editor.fill('Fixture ungespeicherte Eingabe');
  await expect(main.getByRole('alert')).toContainText('inzwischen geändert');
  await expect(editor).toHaveText('Fixture ungespeicherte Eingabe');

  await Promise.all([
    page.waitForEvent('dialog').then(dialog => dialog.dismiss()),
    page.getByRole('link', { name: 'Alle Märchen' }).click(),
  ]);
  await expect(page).toHaveURL(url => url.hash === '#' + route + '/edit');
  await expect(editor).toHaveText('Fixture ungespeicherte Eingabe');
  await Promise.all([
    page.waitForEvent('dialog').then(dialog => dialog.accept()),
    page.getByRole('button', { name: 'Abmelden' }).click(),
  ]);
  await page.getByLabel('Benutzername').fill(secondOwner.login);
  await page.getByLabel('Passwort').fill(secondOwner.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(main.getByRole('heading', { name: 'Fixture Fremdbibliothek' })).toBeVisible();
  expect((await page.request.get('/api/v1/attachments/' + id)).status()).toBe(404);
  expect((await page.request.get('/api/v1/attachments/' + id + '?download=1')).status()).toBe(404);
  await expect(main.getByRole('alert')).toContainText('konnte nicht geladen werden');
});
