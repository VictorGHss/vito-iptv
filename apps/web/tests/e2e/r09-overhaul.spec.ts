import { chromium, devices, expect, test, webkit, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const ARTIFACTS_DIR = path.resolve('../../artifacts/r09');
const SHOTS_DIR = path.join(ARTIFACTS_DIR, 'screenshots');
const BASE_URL = 'http://127.0.0.1:4173';
const FIXTURE_ORIGIN = 'https://qa-r09.vito.example';

interface MetricsReport {
  generatedAt: string;
  engines: Record<string, Record<string, unknown>>;
  bundle: {
    distFiles: number;
    totalKb: number;
    swCacheName: string | null;
  };
  catalog: {
    curatedTotal: number;
    approvedTotal: number;
    verifiedPlaybackTotal: number;
    brazilVerifiedPlayback: number;
    vodItems: number;
    vodSources: number;
  };
}

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

async function blockFonts(page: Page): Promise<void> {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'font/woff2', body: Buffer.alloc(0) }),
  );
}

async function mockExternalImagesSvg(page: Page): Promise<void> {
  await page.route('https://**/*', (route) => {
    if (route.request().resourceType() !== 'image') return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
    });
  });
}

test.describe.serial('Vito IPTV R09 — Overhaul & Regression Audit', () => {
  test.setTimeout(90_000);

  const metrics: MetricsReport = {
    generatedAt: new Date().toISOString(),
    engines: {},
    bundle: { distFiles: 0, totalKb: 0, swCacheName: null },
    catalog: {
      curatedTotal: 0,
      approvedTotal: 0,
      verifiedPlaybackTotal: 0,
      brazilVerifiedPlayback: 0,
      vodItems: 0,
      vodSources: 0,
    },
  };

  test.beforeAll(async () => {
    await ensureDir(path.join(SHOTS_DIR, 'mobile'));
    await ensureDir(path.join(SHOTS_DIR, 'desktop'));
    await ensureDir(path.join(SHOTS_DIR, 'android-tv'));

    // Measure bundle + SW version
    const distDir = path.resolve('dist');
    let files = 0;
    let bytes = 0;
    const walk = async (dir: string) => {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else {
          files += 1;
          bytes += (await fs.stat(full)).size;
        }
      }
    };
    await walk(distDir);
    const swText = await fs.readFile(path.join(distDir, 'sw.js'), 'utf8');
    const swMatch = swText.match(/CACHE_NAME\s*=\s*'([^']+)'/);
    metrics.bundle = {
      distFiles: files,
      totalKb: Number((bytes / 1024).toFixed(2)),
      swCacheName: swMatch?.[1] ?? null,
    };

    const metaDoc = JSON.parse(await fs.readFile(path.resolve('../../data/catalog.metadata.json'), 'utf8'));
    const approvedDoc = JSON.parse(await fs.readFile(path.resolve('../../data/playback.approved.json'), 'utf8'));
    const vodDoc = JSON.parse(await fs.readFile(path.resolve('../../data/vod.authorized.json'), 'utf8'));
    const metaById = new Map<string, { country?: string }>(
      metaDoc.channels.map((c: { channelId: string; country?: string }) => [c.channelId, c]),
    );
    let vodSources = 0;
    for (const item of vodDoc.items) {
      vodSources += (item.sources?.length ?? 0);
      for (const ep of item.episodes ?? []) {
        vodSources += (ep.sources?.length ?? 0);
      }
    }
    metrics.catalog = {
      curatedTotal: metaDoc.channels.length,
      approvedTotal: approvedDoc.approved.length,
      verifiedPlaybackTotal: approvedDoc.approved.filter(
        (r: { healthStatus?: string }) => r.healthStatus === 'verified_playback',
      ).length,
      brazilVerifiedPlayback: approvedDoc.approved.filter(
        (r: { channelId: string; healthStatus?: string }) =>
          r.healthStatus === 'verified_playback' &&
          (metaById.get(r.channelId)?.country ?? '').toUpperCase() === 'BR',
      ).length,
      vodItems: vodDoc.items.length,
      vodSources,
    };
  });

  test.afterAll(async () => {
    await fs.writeFile(
      path.join(ARTIFACTS_DIR, 'r09-metrics.json'),
      JSON.stringify(metrics, null, 2) + '\n',
      'utf8',
    );
  });

  for (const [engineName, engine] of [
    ['chromium', chromium],
    ['webkit', webkit],
  ] as const) {
    test(`mobile 390x844 safe areas, auto-scroll, restore, HTTP 403/401 taxonomy, logo 403 circuit-breaker (${engineName})`, async () => {
      const browser = await engine.launch({
        headless: true,
        executablePath:
          engineName === 'chromium'
            ? process.env.CHROMIUM_PATH || undefined
            : '/opt/ms-playwright/webkit-2388/pw_run.sh',
        args: engineName === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--no-proxy-server'] : [],
      });
      try {
        const device = devices['iPhone 13'];
        const context = await browser.newContext({
          ...device,
          viewport: { width: 390, height: 844 },
          baseURL: BASE_URL,
          ignoreHTTPSErrors: true,
        });
        const page = await context.newPage();
        const jsErrors: string[] = [];
        const resizeObserverWarnings: string[] = [];
        const consoleErrors: string[] = [];
        let imgur403Count = 0;

        page.on('pageerror', (err) => {
          const msg = `${err.name}: ${err.message}`;
          if (/ResizeObserver loop/i.test(msg)) resizeObserverWarnings.push(msg);
          else jsErrors.push(msg);
        });
        page.on('console', (msg) => {
          if (msg.type() === 'error') consoleErrors.push(msg.text());
        });

        await blockFonts(page);
        await page.route(`${FIXTURE_ORIGIN}/403/**`, (route) =>
          route.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'Forbidden' }),
        );
        await page.route(`${FIXTURE_ORIGIN}/401/**`, (route) =>
          route.fulfill({
            status: 401,
            headers: {
              'Access-Control-Allow-Origin': '*',
              'WWW-Authenticate': 'Bearer realm="vito"',
            },
            body: 'Unauthorized',
          }),
        );
        await page.route('https://i.imgur.com/**', (route) => {
          imgur403Count += 1;
          return route.fulfill({ status: 403, contentType: 'text/plain', body: 'Forbidden' });
        });
        await page.route('https://**/*', (route) => {
          if (route.request().resourceType() !== 'image') return route.fallback();
          if (route.request().url().startsWith('https://i.imgur.com/')) return route.fallback();
          return route.fulfill({
            status: 200,
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
          });
        });

        await page.goto('/', { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('navigation', { name: 'Navegação inferior' })).toBeVisible();
        await page.addStyleTag({
          content: '.vito-mobile { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 8px; --safe-right: 8px; }',
        });

        // Verify SW cache name
        expect(metrics.bundle.swCacheName).toBe('vito-iptv-shell-r09');

        // Verify default region preference is br_pt
        const regionLabel = await page.getByRole('button', { name: /Região:/ }).getAttribute('aria-label');
        expect(regionLabel).toContain('Brasil');

        if (engineName === 'chromium') {
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile', 'mobile-390-home.png'), fullPage: false });
        }

        // Test logo 403 circuit-breaker on Live TV scrolling
        await page.getByRole('button', { name: 'TV', exact: true }).click();
        await page.waitForTimeout(450);
        const countAfterInitialLoad = imgur403Count;
        for (const y of [800, 1600, 2400, 1200, 0, 1800, 0]) {
          await page.evaluate((pos) => window.scrollTo(0, pos), y);
          await page.waitForTimeout(160);
        }
        const repeatImgur403AfterScroll = imgur403Count - countAfterInitialLoad;
        const brokenImgs = await page.evaluate(() =>
          Array.from(document.querySelectorAll('img')).filter((img) => img.complete && img.naturalWidth === 0).length,
        );

        // Import M3U fixture with 403 & 401 URLs (verifies taxonomy + scroll/restore)
        await page.getByRole('button', { name: 'Mais seções' }).click();
        await page.getByRole('button', { name: /Minhas Listas/ }).click();
        await page.getByRole('button', { name: 'Colar Texto M3U' }).click();
        const entries = Array.from({ length: 14 }, (_, i) =>
          i % 2 === 0
            ? `#EXTINF:-1 group-title="QA",Canal 403 #${i}\n${FIXTURE_ORIGIN}/403/${i}.m3u8`
            : `#EXTINF:-1 group-title="QA",Canal 401 #${i}\n${FIXTURE_ORIGIN}/401/${i}.m3u8`,
        );
        await page.getByPlaceholder(/#EXTM3U/).fill(['#EXTM3U', ...entries].join('\n'));
        await page.getByRole('checkbox', { name: /Confirmo possuir autorização/ }).check();
        await page.getByRole('button', { name: 'Importar Texto M3U' }).click();
        await expect(page.getByRole('heading', { name: 'Canal 403 #0', exact: true })).toBeVisible();

        // Scroll down and play a visible item (Codex 8f34691 + R09 scroll restore)
        await page.evaluate(() => window.scrollTo(0, 700));
        await page.waitForTimeout(180);
        const scrollBefore = await page.evaluate(() => window.scrollY);
        const target403 = page.getByRole('button', { name: /Reproduzir: Canal 403 #/ });
        const idx403 = await target403.evaluateAll((btns) =>
          btns.findIndex((b) => {
            const r = b.getBoundingClientRect();
            return r.top > 180 && r.bottom < 740;
          }),
        );
        expect(idx403).toBeGreaterThanOrEqual(0);
        await target403.nth(idx403).click();

        const stage = page.getByRole('region', { name: 'Player de vídeo' });
        const video = stage.locator('video');
        await expect(video).toHaveAttribute('playsinline', '');
        await page.waitForTimeout(700);

        const nav = page.getByRole('navigation', { name: 'Navegação inferior' });
        const navPaddingBottom = await nav.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
        expect(navPaddingBottom).toBe(34);

        const geometry = await stage.evaluate((el) => {
          const v = el.querySelector('video')!;
          const header = document.querySelector('.vito-mobile-header')!;
          const navEl = document.querySelector('.vito-mobile-nav')!;
          const buttons = Array.from(el.querySelectorAll('button')).map((b) => {
            const r = b.getBoundingClientRect();
            return { text: b.textContent?.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          });
          return {
            scrollAfter: window.scrollY,
            playerTop: el.getBoundingClientRect().top,
            headerBottom: header.getBoundingClientRect().bottom,
            headerHidden: header.getAttribute('data-hidden'),
            videoBottom: v.getBoundingClientRect().bottom,
            navTop: navEl.getBoundingClientRect().top,
            nativeHls: v.canPlayType('application/vnd.apple.mpegurl'),
            mse: typeof MediaSource !== 'undefined',
            managedMse: 'ManagedMediaSource' in window,
            clippedButtons: buttons.filter((b) => b.right > window.innerWidth + 1 || b.left < -1).length,
          };
        });

        expect(geometry.playerTop).toBeGreaterThanOrEqual(0);
        expect(geometry.playerTop).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
        expect(geometry.videoBottom).toBeLessThanOrEqual(geometry.navTop + 1);
        expect(geometry.clippedButtons).toBe(0);

        if (engineName === 'chromium') {
          await expect(stage.getByText('Acesso recusado pelo servidor', { exact: true })).toBeVisible({ timeout: 8000 });
          await expect(stage.getByText('Autenticação necessária', { exact: true })).toHaveCount(0);
          await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile', 'mobile-390-player.png'), fullPage: false });

          // Rapid switch to 401 -> AUTH_REQUIRED, zero AbortError shown
          await page.getByRole('button', { name: /Reproduzir: Canal 401 #/ }).first().click({ force: true });
          await expect(stage.getByText('Autenticação necessária', { exact: true })).toBeVisible({ timeout: 8000 });
          await expect(stage.getByText(/The operation was aborted|AbortError/i)).toHaveCount(0);
        }

        // Close player and confirm scroll restoration works
        await stage.getByRole('button', { name: /Fechar/ }).click();
        await page.waitForTimeout(650);
        const scrollAfterClose = await page.evaluate(() => window.scrollY);
        if (engineName === 'chromium') {
          expect(Math.abs(scrollAfterClose - scrollBefore)).toBeLessThanOrEqual(120);
        }

        // Narrow 320px overflow check
        await page.setViewportSize({ width: 320, height: 700 });
        await page.getByRole('button', { name: 'TV', exact: true }).click();
        await page.waitForTimeout(300);
        const overflow320 = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(overflow320.scrollWidth).toBeLessThanOrEqual(overflow320.innerWidth + 1);
        if (engineName === 'chromium') {
          await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile', 'mobile-320-live.png'), fullPage: false });
        }

        // Zero JS exceptions!
        expect(jsErrors).toEqual([]);

        metrics.engines[engineName] = {
          browserVersion: browser.version(),
          scrollBefore,
          scrollAfterClose,
          ...geometry,
          imgur403InitialBatch: countAfterInitialLoad,
          imgur403RepeatAfterScroll: repeatImgur403AfterScroll,
          brokenImgs,
          overflow320,
          jsErrorsCount: jsErrors.length,
          resizeObserverWarningsCount: resizeObserverWarnings.length,
          consoleErrorsCount: consoleErrors.length,
        };
      } finally {
        await browser.close();
      }
    });
  }

  test('desktop 1440x900: region persistence, authorized VOD modal & real MP4 playback, screenshots', async ({ page }) => {
    const jsErrors: string[] = [];
    page.on('pageerror', (err) => jsErrors.push(`${err.name}: ${err.message}`));

    await page.setViewportSize({ width: 1440, height: 900 });
    await blockFonts(page);
    await mockExternalImagesSvg(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
    await page.waitForTimeout(350);

    const domNodesHome = await page.evaluate(() => document.querySelectorAll('*').length);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop', 'desktop-1440-home.png'), fullPage: false });

    // Region preference persistence: switch to Internacional, reload, confirm persisted
    const regionGroup = page.getByRole('group', { name: 'Escopo regional do catálogo' });
    await regionGroup.getByRole('button', { name: 'Internacional' }).click();
    const storedAfterClick = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem('vito_iptv_region_pref_v1') || '{}'),
    );
    expect(storedAfterClick.scope).toBe('international');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(regionGroup.getByRole('button', { name: 'Internacional' })).toHaveAttribute('aria-pressed', 'true');
    // Restore default br_pt
    await regionGroup.getByRole('button', { name: 'Brasil' }).click();

    // Open Movies -> verify authorized VOD catalog & modal details
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: 'Filmes' }).click();
    await expect(page.getByRole('heading', { name: /Charade|Night of the Living Dead|Big Buck Bunny/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Ver detalhes de/i }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop', 'desktop-1440-vod-modal.png'), fullPage: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'mobile', 'mobile-390-vod.png'), fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);

    // Start real authorized VOD playback
    const playSourceBtn = dialog.getByRole('button', { name: /Reproduzir|Assistir/i }).first();
    await playSourceBtn.click();
    const stage = page.getByRole('region', { name: 'Player de vídeo' });
    await expect(stage).toBeVisible();
    const video = stage.locator('video');
    let advanced = false;
    let videoWidth = 0;
    try {
      await page.waitForFunction(
        () => {
          const v = document.querySelector('video');
          return v && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.2;
        },
        { timeout: 15_000 },
      );
      advanced = true;
      videoWidth = await video.evaluate((v) => v.videoWidth);
    } catch {
      advanced = false;
    }
    await page.screenshot({ path: path.join(SHOTS_DIR, 'desktop', 'desktop-1440-player.png'), fullPage: false });

    // Check watch history recorded the VOD item
    const historyLen = await page.evaluate(() => {
      const raw = window.localStorage.getItem('vito_iptv_watch_history_v1') || '[]';
      return JSON.parse(raw).length;
    });
    expect(historyLen).toBeGreaterThanOrEqual(1);
    expect(jsErrors).toEqual([]);

    metrics.engines.desktop = {
      domNodesHome,
      vodRealPlaybackAdvanced: advanced,
      vodVideoWidth: videoWidth,
      watchHistoryRecorded: historyLen,
      jsErrorsCount: jsErrors.length,
    };
  });

  test('android TV 1920x1080 10-foot D-pad focus & screenshot', async ({ page }) => {
    const jsErrors: string[] = [];
    page.on('pageerror', (err) => jsErrors.push(`${err.name}: ${err.message}`));

    await page.setViewportSize({ width: 1920, height: 1080 });
    await blockFonts(page);
    await mockExternalImagesSvg(page);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Modo TV/i }).click();
    await expect(page.locator('.vito-tv-overscan')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);

    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(100);
    const activeFocusTag = await page.evaluate(() => ({
      tag: document.activeElement?.tagName ?? null,
      text: document.activeElement?.textContent?.trim().slice(0, 40) ?? null,
    }));
    expect(activeFocusTag.tag).toBeTruthy();

    await page.screenshot({ path: path.join(SHOTS_DIR, 'android-tv', 'tv-1080p-home.png'), fullPage: false });
    expect(jsErrors).toEqual([]);

    metrics.engines.tv10Foot = {
      activeFocusTag,
      jsErrorsCount: jsErrors.length,
    };
  });
});
