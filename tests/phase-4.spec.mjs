import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { createBrowserSession } from './browser-fixtures.mjs';
import { fixturePng, samplePdf } from './fixtures.mjs';

const devices = [
  ['desktop', 1440, 1000, false],
  ['tablet', 834, 1112, true],
  ['smartphone', 390, 844, true],
];

async function fixture(context, request, baseURL) {
  const session = await createBrowserSession(baseURL);
  await context.addCookies([session]);
  return async (method, path, data, status = 200) => {
    const response = await request.fetch('/api/v1' + path, {
      method, data, headers: { origin: baseURL, cookie: session.name + '=' + session.value },
    });
    expect(response.status(), method + ' ' + path).toBe(status);
    return status !== 204 ? response.json() : undefined;
  };
}

async function syntheticScan(pageNumber, sentence) {
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="420" height="580">
    <rect width="420" height="580" fill="#c9c5b6"/>
    <g transform="translate(28 24) rotate(${pageNumber === 1 ? -1 : 1} 182 250)">
      <rect x="2" y="4" width="365" height="527" fill="#a7a59b"/>
      <rect width="362" height="524" fill="#fbf8ee"/>
      <g font-family="serif" fill="#313d3b">
        <text x="27" y="48" font-size="14" letter-spacing="1">FIKTIVE VORLAGE</text>
        <path d="M27 62h305" stroke="#8e8a7d"/>
        <text x="27" y="111" font-size="26">Die Laterne im Nebel</text>
        <text x="27" y="163" font-size="16">${sentence}</text>
        <text x="27" y="192" font-size="16">Sie trug den Schein über die Brücke.</text>
        <text x="27" y="220" font-size="16">Am anderen Ufer wartete ein Spatz.</text>
        <text x="27" y="248" font-size="16">Gemeinsam hörten sie dem Wind zu.</text>
        <text x="175" y="483" font-size="16">${pageNumber}</text>
      </g>
    </g>
  </svg>`);
  return { name: 'Original ' + pageNumber + '.png', mimeType: 'image/png', buffer: await sharp(svg).png().toBuffer() };
}

for (const [device, width, height, touch] of devices) {
  for (const theme of ['light', 'dark']) {
    test(device + ' · ' + theme + ' · Posteingang, Originale und beide Übernahmewege', async ({ browser, request, baseURL }) => {
      test.setTimeout(60_000);
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, colorScheme: theme, locale: 'de-DE' });
      try {
        const send = await fixture(context, request, baseURL);
        const page = await context.newPage();
        const output = process.env.TALERA_PHASE4_SCREENSHOTS_DIR;
        if (output) await mkdir(output, { recursive: true });
        const screenshot = async name => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
          if (output) await page.screenshot({ path: output + '/' + name + '-' + device + '-' + theme + '.png',
            animations: 'disabled' });
        };
        const title = page.getByLabel('Vorläufiger Titel', { exact: true });
        const review = page.getByRole('button', { name: 'Übernahme prüfen', exact: true });
        const dialog = page.getByRole('dialog', { name: 'Übernahme prüfen' });
        const publish = dialog.getByRole('button', { name: 'Übernehmen', exact: true });
        const add = page.getByRole('button', { name: 'Neuer Eintrag' });
        const selected = page.getByRole('main');
        const mobileNav = page.getByRole('button', { name: 'Navigation', exact: true });
        const nav = width < 752 ? page.locator('.nav-drawer') : page.locator('.sidebar');
        const inboxLink = nav.getByRole('link', { name: 'Posteingang', exact: true, includeHidden: true });
        const story = await send('POST', '/stories', {
          story: { title: 'Die Laterne im Nebel' },
          version: { title: 'Über der stillen Brücke', content: 'Ein Licht wartete hinter der Brücke.' },
        }, 201);
        const book = await send('POST', '/sources', { type: 'book', title: 'Die fiktiven Uferhefte' }, 201);
        await page.goto(baseURL + '/#/inbox');
        await expect(page.getByText(/Sammle hier Fotos/)).toBeVisible();
        await expect(inboxLink).not.toHaveAttribute('aria-description', /unbearbeitet/);
        await screenshot('01-leer');
        await add.click();
        await expect(title).toBeEditable();
        await expect(selected.getByRole('heading', { name: 'Neuer Eintrag', exact: true })).toBeVisible();
        await expect(page.locator('[contenteditable=true]')).toBeEditable();
        await screenshot('02-neuer-eintrag');

        if (width < 993) await page.getByRole('button', { name: 'Originalseiten', exact: true }).click();
        if (touch) await expect(page.getByLabel('Originalseite fotografieren')).toHaveAttribute('capture', 'environment');
        const [first, second] = await Promise.all([
          syntheticScan(1, 'Im Nebel fand Ada eine Laterne.'),
          syntheticScan(2, 'Ein Licht wartete hinter der Brücke.'),
        ]);
        const uploads = [
          first, second, { name: 'Uferheft.pdf', mimeType: 'application/pdf', buffer: samplePdf() },
        ];
        const originals = page.getByRole('region', { name: 'Originalseiten' });
        await originals.locator('input[name=file]').setInputFiles(uploads);
        await originals.getByRole('button', { name: 'Hochladen', exact: true }).click();
        await expect(originals.locator('figcaption span')).toHaveText(['Original 1.png', 'Original 2.png', 'Uferheft.pdf']);
        await originals.getByRole('button', { name: 'Nach vorne', exact: true }).nth(1).click();
        await expect(originals.locator('figcaption span')).toHaveText(['Original 2.png', 'Original 1.png', 'Uferheft.pdf']);
        await originals.getByRole('button', { name: '„Original 2.png“ vergrößern' }).click();
        await expect(page.getByRole('dialog', { name: 'Original 2.png' }).getByRole('img')).toBeVisible();
        await page.keyboard.press('Escape');
        if (width < 993) await page.getByRole('button', { name: 'Originalseiten', exact: true }).click();
        await screenshot('03-originalseiten');

        await title.fill('Die Laternen im Nebel');
        await page.getByLabel('Kurzbeschreibung', { exact: true }).fill('Ein fiktiver Fund aus den Uferheften.');
        await page.locator('[contenteditable=true]').fill('Ein Licht wartete hinter der Brücke.');
        await page.getByLabel('Vorläufige Quellenangabe').fill('Synthetischer Fund aus der Sammlung der Ufernotizen.');
        await page.getByLabel('Seiten', { exact: true }).fill('12–13');
        await page.getByRole('button', { name: 'Quellenangabe hinzufügen' }).click();
        await page.getByLabel('Quellenangabe hinzufügen').selectOption(book.id);
        await expect(review).toBeEnabled();
        await expect(selected.getByRole('heading', { name: 'Die Laternen im Nebel', exact: true })).toBeVisible();
        const editUrl = page.url();
        await page.reload();
        await expect(title).toHaveValue('Die Laternen im Nebel');
        await expect(page.locator('[contenteditable=true]')).toHaveText('Ein Licht wartete hinter der Brücke.');
        await screenshot('04-bearbeitung');

        await page.goto(baseURL + '/#/inbox');
        await expect(selected.getByRole('link', { name: 'Die Laternen im Nebel' })).toBeVisible();
        await expect(selected.getByText(/3 Anhänge · Mit Märchentext/)).toBeVisible();
        await expect(selected.getByText(/Die fiktiven Uferhefte.*12–13/)).toBeVisible();
        await screenshot('05-gefuellt');
        if (width < 752) await mobileNav.click();
        await expect(inboxLink).toHaveAttribute('aria-description', '1 unbearbeiteter Eintrag');
        await expect(inboxLink).toHaveAttribute('aria-current', 'page');
        await screenshot('06-hauptnavigation');
        if (width < 752) await page.keyboard.press('Escape');

        await page.goto(editUrl);
        await review.click();
        await expect(dialog.getByRole('link', { name: /Die Laterne im Nebel · Über der stillen Brücke/ })).toBeVisible();
        await expect(dialog.getByText(/Ähnlicher Titel · Gleicher Text/)).toBeVisible();
        await screenshot('07-duplikathinweis');
        await dialog.getByLabel('Status').selectOption('planned');
        await screenshot('08-neues-maerchen');
        await publish.click();
        await expect(page).toHaveURL(/#\/stories\/[^/]+\/versions\/[^/]+$/);
        await expect(selected.getByRole('heading', { name: 'Die Laternen im Nebel', exact: true })).toBeVisible();
        const newStoryPath = page.url().split('#')[1];
        const newVersion = await send('GET', newStoryPath);
        expect(newVersion.attachments.map(file => file.name)).toEqual(['Original 2.png', 'Original 1.png', 'Uferheft.pdf']);
        expect((await send('GET', newStoryPath.split('/versions/')[0])).status).toBe('planned');
        await expect(inboxLink).not.toHaveAttribute('aria-description', /unbearbeitet/);
        await page.goto(baseURL + '/#/inbox');
        await expect(page.getByText(/Sammle hier Fotos/)).toBeVisible();

        const secondEntry = await send('POST', '/inbox', {
          id: randomUUID(), draft: { title: 'Am Nebelufer', content: 'Eine fiktive zweite Fassung.' },
        }, 201);
        await page.goto(baseURL + '/#/inbox/' + secondEntry.id);
        await review.click();
        await dialog.getByRole('button', { name: 'Als weitere Fassung' }).click();
        await dialog.getByLabel('Märchen suchen').fill('Die Laterne');
        await dialog.getByRole('radio', { name: 'Die Laterne im Nebel', exact: true }).check();
        await screenshot('09-weitere-fassung');
        await publish.click();
        await expect(page).toHaveURL(/#\/stories\/[^/]+\/versions\/[^/]+$/);
        await expect(selected.getByRole('heading', { name: 'Die Laterne im Nebel', exact: true })).toBeVisible();
        await expect(selected.getByRole('heading', { name: 'Am Nebelufer', exact: true })).toBeVisible();
        const after = await send('GET', '/stories/' + story.id);
        expect(after.versions).toHaveLength(2);
        expect(after.preferredVersionId).toBe(story.preferredVersionId);
      } finally {
        await context.close();
      }
    });
  }
}

test('Posteingang meldet Autosave-Konflikte und erlaubt gezieltes Neuladen, Ablegen und Löschen', async ({ page, request, baseURL }) => {
  const send = await fixture(page.context(), request, baseURL);
  const { id } = await send('POST', '/inbox', { id: randomUUID(), draft: { title: 'Testentwurf' } }, 201);
  const path = '/inbox/' + id;
  await page.goto('/#' + path);
  const input = page.getByLabel('Vorläufiger Titel', { exact: true });
  await expect(input).toHaveValue('Testentwurf');
  await send('PUT', path, { revision: 1, draft: { title: 'Anderer Bearbeitungsstand' } });
  await input.fill('Lokaler Versuch');
  await expect(page.getByRole('alert')).toContainText('inzwischen geändert');
  await expect(input).toHaveValue('Lokaler Versuch');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Aktuellen Stand laden' }).click();
  await expect(input).toHaveValue('Anderer Bearbeitungsstand');

  const transfer = await page.evaluateHandle(bytes => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], 'Abgelegt.png', { type: 'image/png' }));
    return transfer;
  }, [...fixturePng]);
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByRole('button', { name: '„Abgelegt.png“ vergrößern' })).toBeVisible();
  const dropZone = page.locator('.drop-zone');
  await dropZone.locator('input[name=file]').setInputFiles({ name: 'Unerlaubt.txt', mimeType: 'text/plain', buffer: Buffer.from('Fixture') });
  await dropZone.getByRole('button', { name: 'Hochladen', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Unerlaubt.txt');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Eintrag löschen' }).click();
  await expect(page.getByText(/Sammle hier Fotos/)).toBeVisible();
});
