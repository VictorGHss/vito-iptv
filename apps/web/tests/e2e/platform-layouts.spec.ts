import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const shots = path.resolve('../../artifacts/r08/platform-layouts');

test.beforeAll(() => fs.mkdirSync(shots, { recursive: true }));

test.beforeEach(async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
});

test('desktop lands on home, virtualizes live TV catalog, and reveals more on scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Default landing is StreamingHomeView with honest metrics
  await expect(page.getByText('VITO', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Reproduzíveis no App')).toBeVisible();
  await expect(page.getByText('Total Catalogado')).toBeVisible();
  await expect(page.getByText('9.885').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('220').first()).toBeVisible();

  // Navigate to TV ao Vivo tab
  await page.getByRole('button', { name: 'TV ao Vivo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'TV ao Vivo', exact: true })).toBeVisible();
  await expect(page.locator('.vito-card').first()).toBeVisible();

  // With @tanstack/react-virtual, DOM card count stays strictly bounded even for 160+ live items
  const playableCardsCount = await page.locator('.vito-card').count();
  expect(playableCardsCount).toBeGreaterThan(0);
  expect(playableCardsCount).toBeLessThan(80);

  // Switch access filter to Todos (thousands of cataloged live records)
  await page.getByRole('main').getByRole('button', { name: 'Todos', exact: true }).click();
  await expect(page.getByText(/ITENS EXIBIDOS/).first()).toBeVisible({ timeout: 15_000 });

  const allTopTitles = await page.locator('.vito-card h3').allTextContents();
  const allTopDomCards = await page.locator('.vito-card').count();
  expect(allTopDomCards).toBeGreaterThan(0);
  expect(allTopDomCards).toBeLessThan(120);

  // Scroll deeply to confirm virtualization swaps rendered cards
  await page.evaluate(() => window.scrollTo(0, 12000));
  await expect.poll(async () => {
    const titles = await page.locator('.vito-card h3').allTextContents();
    return titles.length > 0 && titles[0] !== allTopTitles[0];
  }, { timeout: 10_000 }).toBe(true);

  const scrolledDomCards = await page.locator('.vito-card').count();
  expect(scrolledDomCards).toBeGreaterThan(0);
  expect(scrolledDomCards).toBeLessThan(120);

  await page.screenshot({ path: path.join(shots, 'desktop-live-scrolled.png') });
});

test('mobile layout exposes touch navigation and remains inside viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('body')).toContainText('VITO');
  await expect(page.getByText('Reproduzíveis no App')).toBeVisible();
  const homeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(homeOverflow).toBe(false);

  await page.locator('.vito-mobile-nav').getByRole('button', { name: 'TV', exact: true }).click();
  await expect(page.locator('.vito-card').first()).toBeVisible();
  const mobileCardsCount = await page.locator('.vito-card').count();
  expect(mobileCardsCount).toBeGreaterThan(0);
  expect(mobileCardsCount).toBeLessThan(60);

  const liveOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(liveOverflow).toBe(false);
  await page.screenshot({ path: path.join(shots, 'mobile.png') });
});

test('TV mode renders 10-foot shell and accepts D-pad navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?mode=tv');
  await expect(page.getByText('10-FOOT • TV BOX')).toBeVisible();
  await expect(page.locator('.vito-card').first()).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.vito-card--tv-focused, .vito-nav-item--focused').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await page.screenshot({ path: path.join(shots, 'tv-1080p.png') });
});

test('private playlist requires explicit authorization and stays in its workspace', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Minhas Listas/ }).click();
  const consent = page.getByRole('checkbox', { name: /Confirmo possuir autorização/ });
  await expect(consent).not.toBeChecked();
  await page.getByRole('button', { name: /Colar Texto M3U/ }).click();
  await page.getByPlaceholder(/#EXTM3U/).fill('#EXTM3U\n#EXTINF:-1 group-title="Notícias",Fixture Authorized\nhttps://cdn.example.test/live.m3u8');

  // Attempt without consent -> blocked
  await page.getByRole('button', { name: /Importar Texto M3U/ }).click();
  await expect(page.getByText(/Confirme que você possui autorização/)).toBeVisible();

  // Check consent -> saved locally
  await consent.check();
  await page.getByRole('button', { name: /Importar Texto M3U/ }).click();
  await expect(page.getByText(/salva localmente com 1 canais HTTPS/)).toBeVisible();
});
