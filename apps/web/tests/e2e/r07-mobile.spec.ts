import { devices, expect, test, webkit } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const screenshots = path.resolve('../../artifacts/r08/r07-mobile');
const profiles = [
  { name: 'iphone-320', profile: devices['iPhone SE'], width: 320, height: 568 },
  { name: 'iphone-390', profile: devices['iPhone 13'], width: 390, height: 844 },
  { name: 'android', profile: devices['Pixel 7'], width: 412, height: 839 },
];

for (const { name, profile, width, height } of profiles) {
  test(`R07 ${name} safe areas, busca e rotação`, async ({ browser, baseURL }) => {
    const useWebKit = process.env.R07_WEBKIT === '1' && name.startsWith('iphone');
    const engine = useWebKit
      ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH || webkit.executablePath(), args: [] })
      : browser;
    const { defaultBrowserType: _, ...options } = profile;
    const context = await engine.newContext({ ...options, baseURL, viewport: { width, height } });
    try {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'standalone', { value: true });
      });
      const page = await context.newPage();
      await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
      await page.goto('/');
      await page.addStyleTag({ content: '.vito-mobile { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 8px; --safe-right: 8px; }' });
      const nav = page.locator('.vito-mobile-nav');
      await expect(nav).toBeVisible();
      expect(await page.locator('.vito-mobile-header').evaluate((el) => parseFloat(getComputedStyle(el).paddingTop))).toBeGreaterThan(47);
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: path.join(screenshots, `${name}-${useWebKit ? 'webkit' : 'chromium'}.png`) });
      await page.evaluate(() => window.scrollTo(0, 450));
      await expect(page.locator('.vito-mobile-header')).toHaveAttribute('data-hidden', 'true');
      await page.evaluate(() => window.scrollTo(0, 200));
      await expect(page.locator('.vito-mobile-header')).toHaveAttribute('data-hidden', 'false');
      await nav.getByRole('button', { name: 'Buscar' }).tap();
      const input = page.getByRole('searchbox', { name: 'Buscar canal' });
      await expect(input).toBeFocused();
      await input.fill('rpc curitiba');
      await expect(page.getByRole('heading', { name: /RPC TV Curitiba/ }).first()).toBeVisible();
      await input.fill('bloomberg business television');
      await expect(page.locator('.vito-card h3').first()).toHaveText('Bloomberg TV');
      await input.fill('tv camara');
      await expect(page.locator('.vito-card h3').first()).toHaveText('TV Câmara');
      await page.setViewportSize({ width, height: height - 230 });
      await expect(input).toBeInViewport();
      await input.blur();
      await page.setViewportSize({ width: height, height: width });
      await expect(nav).toBeInViewport();
      await nav.getByRole('button', { name: 'Topo' }).tap();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(height);
    } finally {
      await context.close();
      if (useWebKit) await engine.close();
    }
  });
}

test('R08 ativa o cache novo e remove apenas caches antigos do Vito IPTV', async ({ page, baseURL }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ contentType: 'text/css', body: '' }));
  await page.route('**/blank-r08', (route) => route.fulfill({ contentType: 'text/html', body: '<title>R08</title>' }));
  await page.goto(`${baseURL}/blank-r08`);
  await page.evaluate(async () => {
    await caches.open('vito-iptv-shell-v1');
    await caches.open('vito-iptv-shell-r07');
    await caches.open('outro-app');
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(async () => {
    const keys = await caches.keys();
    return Boolean(navigator.serviceWorker.controller) &&
      keys.includes('vito-iptv-shell-r08') && keys.includes('outro-app') &&
      !keys.includes('vito-iptv-shell-v1') && !keys.includes('vito-iptv-shell-r07');
  })).toBe(true);
});
