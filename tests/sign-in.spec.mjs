import { expect, test } from '@playwright/test';
import { createBrowserAccount, expectStoryCatalog, submitSignIn } from './browser-fixtures.mjs';

let owner;

test.beforeAll(async () => {
  owner = await createBrowserAccount();
});

test('Anmelden, Sitzung nach Neuladen und Abmelden auf Mobilbreite', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const browserErrors = [];
  page.on('pageerror', error => browserErrors.push(error.message));
  await page.goto('/');
  await page.getByLabel('Benutzername').fill(owner.login);
  await page.getByLabel('Passwort').fill('synthetic-wrong-password');
  await submitSignIn(page, 401);
  await expect(page.getByRole('alert')).toContainText('ist falsch');
  await page.getByLabel('Passwort').fill(owner.password);
  await submitSignIn(page);
  await expectStoryCatalog(page);
  const [restored] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/library'
      && response.request().method() === 'GET'),
    page.reload(),
  ]);
  expect(restored.status()).toBe(200);
  expect(await restored.json()).toMatchObject({ name: 'Meine Bibliothek' });
  await expectStoryCatalog(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole('button', { name: 'Navigation' }).click();
  await page.getByRole('dialog', { name: 'Navigation', exact: true })
    .getByRole('navigation', { name: 'Meine Bibliothek', exact: true })
    .getByRole('button', { name: 'Abmelden', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  expect((await page.request.get('/api/v1/library')).status()).toBe(401);
  expect(browserErrors).toEqual([]);
});

for (const colorScheme of ['light', 'dark']) {
  test(`Kontrast und Tastaturfokus im Farbschema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const username = page.getByLabel('Benutzername');
    await expect(username).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(username).toBeFocused();
    await expect(username).toHaveCSS('outline-style', 'solid');
    await page.evaluate(() => document.fonts.ready);

    const contrasts = await page.evaluate(() => {
      const luminance = (color) => {
        const rgb = color.match(/\d+/g).slice(0, 3).map(Number);
        const linear = rgb.map(value => {
          const channel = value / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
      };
      const ratio = (a, b) => {
        const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
        return (hi + 0.05) / (lo + 0.05);
      };
      const field = getComputedStyle(document.querySelector('input'));
      const button = getComputedStyle(document.querySelector('button'));
      const wordmark = getComputedStyle(document.querySelector('header'));
      return {
        text: ratio(field.color, field.backgroundColor),
        button: ratio(button.color, button.backgroundColor),
        wordmark: ratio(wordmark.color, getComputedStyle(document.body).backgroundColor),
        focus: ratio(field.outlineColor, field.backgroundColor),
        fonts: document.fonts.check('400 16px Inter') && document.fonts.check('500 24px Lora'),
      };
    });
    expect(contrasts.text).toBeGreaterThanOrEqual(4.5);
    expect(contrasts.button).toBeGreaterThanOrEqual(4.5);
    expect(contrasts.wordmark).toBeGreaterThanOrEqual(3);
    expect(contrasts.focus).toBeGreaterThanOrEqual(3);
    expect(contrasts.fonts).toBe(true);
  });
}
