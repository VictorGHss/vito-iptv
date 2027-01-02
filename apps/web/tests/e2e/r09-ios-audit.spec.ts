import { writeFile } from 'node:fs/promises';
import { chromium, devices, expect, test, webkit } from '@playwright/test';

const fixtureOrigin = 'https://vito-r09.example';

for (const engine of [chromium, webkit]) {
  test(`R09 ${engine.name()} revela o player acima da navegação após rolar`, async ({ baseURL }, info) => {
    test.setTimeout(60_000);
    const executablePath = engine === chromium ? process.env.CHROMIUM_PATH : process.env.WEBKIT_PATH;
    const browser = await engine.launch({ executablePath, args: [] });
    try {
      const { defaultBrowserType: _, ...iphone } = devices['iPhone 13'];
      const context = await browser.newContext({
        ...iphone,
        baseURL,
        viewport: { width: 390, height: 844 },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const diagnostics = new Map<string, number>();
      const count = (key: string) => diagnostics.set(key, (diagnostics.get(key) ?? 0) + 1);
      page.on('pageerror', (error) => count(`JS ${error.name}: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') count(`Console: ${message.text()}`);
      });
      page.on('response', (response) => {
        if (response.status() >= 400) {
          count(`HTTP ${response.status()} ${response.request().resourceType()} ${new URL(response.url()).hostname}`);
        }
      });
      page.on('requestfailed', (request) => {
        count(`Rede ${request.failure()?.errorText} ${request.resourceType()} ${new URL(request.url()).hostname}`);
      });

      await page.route(`${fixtureOrigin}/**`, (route) => route.fulfill({
        status: 403,
        headers: { 'Access-Control-Allow-Origin': '*' },
      }));
      await page.route('https://fonts.googleapis.com/**', (route) =>
        route.fulfill({ contentType: 'text/css', body: '' }),
      );
      if (process.env.R09_EXTERNAL_IMAGES !== '1') {
        await page.route('https://**/*', (route) => {
          if (route.request().resourceType() !== 'image') return route.fallback();
          return route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
          });
        });
      }

      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.addStyleTag({
        content: '.vito-mobile { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 8px; --safe-right: 8px; }',
      });
      const nav = page.getByRole('navigation', { name: 'Navegação inferior' });
      await expect(nav).toBeInViewport();
      expect(await nav.evaluate(el => parseFloat(getComputedStyle(el).paddingBottom))).toBe(34);
      await page.getByRole('button', { name: 'Listas', exact: true }).tap();
      await page.getByRole('button', { name: 'Colar Texto M3U' }).tap();
      const entries = Array.from({ length: 12 }, (_, index) =>
        `#EXTINF:-1 group-title="Teste",Fixture ${index}\n${fixtureOrigin}/${index}.m3u8`,
      );
      await page.getByPlaceholder(/#EXTM3U/).fill(['#EXTM3U', ...entries].join('\n'));
      await page.getByRole('checkbox', { name: /Confirmo possuir autorização/ }).check();
      await page.getByRole('button', { name: 'Importar Texto M3U' }).tap();
      await expect(page.getByRole('heading', { name: 'Fixture 0', exact: true })).toBeVisible();

      await page.evaluate(() => window.scrollTo(0, 700));
      const play = page.getByRole('button', { name: 'Reproduzir', exact: true });
      const visibleIndex = await play.evaluateAll(buttons => buttons.findIndex(button => {
        const { top, bottom } = button.getBoundingClientRect();
        return top > 180 && bottom < 730;
      }));
      expect(visibleIndex).toBeGreaterThanOrEqual(0);
      const scrollBefore = await page.evaluate(() => window.scrollY);
      expect(scrollBefore).toBeGreaterThanOrEqual(650);
      await play.nth(visibleIndex).tap();

      const stage = page.getByRole('region', { name: 'Player de vídeo' });
      const video = stage.locator('video');
      await expect(video).toHaveAttribute('playsinline', '');
      // The HLS.js loader exposes HTTP 403 when the response grants CORS.
      if (engine === chromium) await expect(stage.getByText(/HTTP 403/).first()).toBeVisible();
      const metrics = await stage.evaluate(el => {
        const video = el.querySelector('video')!;
        const header = document.querySelector('.vito-mobile-header')!;
        const nav = document.querySelector('.vito-mobile-nav')!;
        return {
          scrollAfter: window.scrollY,
          playerTop: el.getBoundingClientRect().top,
          headerBottom: header.getBoundingClientRect().bottom,
          videoBottom: video.getBoundingClientRect().bottom,
          navTop: nav.getBoundingClientRect().top,
          nativeHls: video.canPlayType('application/vnd.apple.mpegurl'),
          mse: typeof MediaSource !== 'undefined',
          managedMse: 'ManagedMediaSource' in window,
          source: video.src.startsWith('blob:') ? 'blob' : video.getAttribute('src') ? 'url' : 'none',
        };
      });
      const report = info.outputPath('r09-diagnostics.json');
      await writeFile(report, JSON.stringify({
        browserVersion: browser.version(),
        scrollBefore,
        ...metrics,
        diagnostics: Object.fromEntries(diagnostics),
      }, null, 2));
      await info.attach('r09-diagnostics.json', { path: report, contentType: 'application/json' });
      expect(metrics.playerTop).toBeGreaterThanOrEqual(0);
      expect(metrics.playerTop).toBeGreaterThanOrEqual(metrics.headerBottom - 1);
      expect(metrics.videoBottom).toBeLessThanOrEqual(metrics.navTop);
      expect([...diagnostics.keys()].filter(key => key.startsWith('JS '))).toEqual([]);
    } finally {
      await browser.close();
    }
  });
}
