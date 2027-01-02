import { devices, expect, test, webkit, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const hlsFixtureDir = path.resolve('tests/fixtures/hls');
const mp4FixturePath = path.resolve('tests/fixtures/mp4/vito-r08-test.mp4');
const distAssetsDir = path.resolve('dist/assets');
const artifactsDir = path.resolve('../../artifacts/r08');
const shotsDir = path.join(artifactsDir, 'screenshots');

const ADDON_BASE = 'https://qa-addon.vito.example/cfg-ptbr';
const ADDON_MANIFEST_URL = `${ADDON_BASE}/manifest.json`;
const ADDON_FAIL_URL = 'https://qa-addon.vito.example/fail/manifest.json';
const MEDIA_QA_HOST = 'https://media-qa.vito.example';

async function ensureShotDir(subdir: string): Promise<string> {
  const dir = path.join(shotsDir, subdir);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

async function blockGoogleFonts(page: Page): Promise<void> {
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
}

const QA_MANIFEST = {
  id: 'org.vito.qa.addon',
  version: '1.0.0',
  name: 'Vito QA Streaming Addon',
  description: 'Addon de homologação local (HTTPS simulado via page.route) com Filme, Série e streams bloqueados.',
  types: ['movie', 'series'],
  resources: ['catalog', 'meta', 'stream'],
  idPrefixes: ['vito-qa:'],
  catalogs: [
    {
      type: 'movie',
      id: 'qa-movies',
      name: 'QA Filmes',
      extra: [{ name: 'skip' }, { name: 'search' }],
    },
    {
      type: 'series',
      id: 'qa-series',
      name: 'QA Séries',
      extra: [{ name: 'skip' }, { name: 'search' }],
    },
  ],
};

function buildMovieMetas(skip: number, search: string): Array<Record<string, unknown>> {
  const all = Array.from({ length: 24 }, (_, idx) => ({
    id: `vito-qa:m${idx + 1}`,
    type: 'movie',
    name: idx === 0 ? 'Vito QA Feature Film' : `QA Longa-Metragem ${idx + 1}`,
    description: idx === 0
      ? 'Filme sintético MP4 H.264/AAC (12s) para validação de decodificação, seek e persistência.'
      : `Item de paginação ${idx + 1} do catálogo QA de filmes.`,
    releaseInfo: '2026',
    genres: ['Ação', 'QA'],
    imdbRating: '8.4',
    runtime: '12s',
  }));
  const filtered = search
    ? all.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()))
    : all;
  return filtered.slice(skip, skip + 20);
}

const QA_SERIES_META = {
  id: 'vito-qa:s1',
  type: 'series',
  name: 'Horizonte Digital QA',
  description: 'Série de teste com duas temporadas e quatro episódios para validação de seletor de fontes e política anti-P2P/SSRF.',
  releaseInfo: '2026',
  genres: ['Sci-Fi', 'Drama'],
  imdbRating: '9.0',
  runtime: '12s',
  videos: [
    { id: 'vito-qa:s1:1:1', season: 1, episode: 1, title: 'Sinal Inaugural', overview: 'Episódio 1 com MP4 VOD, HLS e fontes bloqueadas.' },
    { id: 'vito-qa:s1:1:2', season: 1, episode: 2, title: 'Eco em HTTPS', overview: 'Episódio 2 da primeira temporada.' },
    { id: 'vito-qa:s1:2:1', season: 2, episode: 1, title: 'Nova Frequência', overview: 'Estreia da segunda temporada.' },
    { id: 'vito-qa:s1:2:2', season: 2, episode: 2, title: 'Última Transmissão', overview: 'Encerramento da segunda temporada.' },
  ],
};

function buildQaStreams(rawId: string): Record<string, unknown> {
  return {
    streams: [
      {
        name: 'MP4 Direct 240p',
        description: `VOD H.264/AAC local (${rawId})`,
        url: `${MEDIA_QA_HOST}/mp4/vito-r08-test.mp4`,
        behaviorHints: { filename: 'vito-r08-test.mp4' },
      },
      {
        name: 'HLS QA Stream',
        description: 'HLS sintético 320x180 (com proxyHeaders ignorados)',
        url: `${MEDIA_QA_HOST}/hls/vito-r06-test.m3u8`,
        behaviorHints: { proxyHeaders: { request: { 'X-Spoofed': 'blocked' } } },
      },
      {
        name: 'Portal Oficial Externo',
        description: 'Abrir ficha oficial fora do app',
        externalUrl: 'https://portal-qa.vito.example/title/demo',
      },
      {
        name: 'Torrent P2P InfoHash (deve bloquear)',
        infoHash: '0123456789abcdef0123456789abcdef01234567',
      },
      {
        name: 'Magnet Link (deve bloquear)',
        url: 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567',
      },
      {
        name: 'HTTP Inseguro (deve bloquear)',
        url: 'http://insecure-qa.vito.example/stream.mp4',
      },
      {
        name: 'SSRF Privado (deve bloquear)',
        url: 'https://192.168.10.5/stream.m3u8',
      },
    ],
  };
}

async function setupQaRoutes(page: Page): Promise<{
  catalogRequests: string[];
}> {
  const catalogRequests: string[] = [];
  const mp4Bytes = await fs.readFile(mp4FixturePath);

  await page.route('https://qa-addon.vito.example/**', async (route) => {
    const reqUrl = new URL(route.request().url());
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === '/fail/manifest.json') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ error: 'simulated offline addon' }),
      });
      return;
    }

    if (pathname === '/cfg-ptbr/manifest.json') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(QA_MANIFEST),
      });
      return;
    }

    if (pathname.startsWith('/cfg-ptbr/catalog/movie/qa-movies')) {
      catalogRequests.push(pathname);
      const extraPart = pathname.split('/qa-movies/')[1]?.replace(/\.json$/, '') ?? '';
      const params = new URLSearchParams(extraPart);
      const skip = Number(params.get('skip') ?? '0') || 0;
      const search = params.get('search') ?? '';
      const metas = buildMovieMetas(skip, search);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ metas, hasMore: skip + metas.length < 24 }),
      });
      return;
    }

    if (pathname.startsWith('/cfg-ptbr/catalog/series/qa-series')) {
      catalogRequests.push(pathname);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          metas: [{
            id: QA_SERIES_META.id,
            type: QA_SERIES_META.type,
            name: QA_SERIES_META.name,
            description: QA_SERIES_META.description,
            releaseInfo: QA_SERIES_META.releaseInfo,
            genres: QA_SERIES_META.genres,
            imdbRating: QA_SERIES_META.imdbRating,
          }],
          hasMore: false,
        }),
      });
      return;
    }

    if (pathname === '/cfg-ptbr/meta/series/vito-qa:s1.json') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ meta: QA_SERIES_META }),
      });
      return;
    }

    if (pathname.startsWith('/cfg-ptbr/meta/movie/vito-qa:m')) {
      const id = pathname.split('/meta/movie/')[1].replace(/\.json$/, '');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          meta: {
            id,
            type: 'movie',
            name: id === 'vito-qa:m1' ? 'Vito QA Feature Film' : `QA Movie ${id}`,
            description: 'Filme sintético MP4 H.264/AAC (12s).',
            releaseInfo: '2026',
            genres: ['Ação', 'QA'],
          },
        }),
      });
      return;
    }

    if (pathname.startsWith('/cfg-ptbr/stream/')) {
      const rawId = pathname.split('/').pop()?.replace(/\.json$/, '') ?? 'unknown';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify(buildQaStreams(rawId)),
      });
      return;
    }

    await route.fulfill({ status: 404, body: 'not found' });
  });

  await page.route(`${MEDIA_QA_HOST}/**`, async (route) => {
    const reqUrl = new URL(route.request().url());
    if (reqUrl.pathname.endsWith('.mp4')) {
      const rangeHeader = route.request().headers()['range'];
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Number(match[1]);
          const end = match[2] ? Math.min(Number(match[2]), mp4Bytes.length - 1) : mp4Bytes.length - 1;
          const chunk = mp4Bytes.subarray(start, end + 1);
          await route.fulfill({
            status: 206,
            body: chunk,
            contentType: 'video/mp4',
            headers: {
              'Content-Range': `bytes ${start}-${end}/${mp4Bytes.length}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': String(chunk.length),
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-store',
            },
          });
          return;
        }
      }
      await route.fulfill({
        status: 200,
        body: mp4Bytes,
        contentType: 'video/mp4',
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(mp4Bytes.length),
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        },
      });
      return;
    }

    const fileName = reqUrl.pathname.endsWith('.m3u8')
      ? 'vito-r06-test.m3u8'
      : path.basename(reqUrl.pathname);
    const body = await fs.readFile(path.join(hlsFixtureDir, fileName));
    await route.fulfill({
      status: 200,
      body,
      contentType: fileName.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      },
    });
  });

  return { catalogRequests };
}

test('R08 Desktop: home, virtualização 9.885, busca unificada, detalhes técnicos, abas e screenshots', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`${msg.location().url} ${msg.text()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await blockGoogleFonts(page);
  const desktopShots = await ensureShotDir('desktop');
  const expShots = await ensureShotDir('streaming-experience');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');

  // Wait for extended catalog to load so metrics show 220 vs 9.885
  await expect(page.getByText('9.885').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('220').first()).toBeVisible();

  // Verify honest metrics and home sections
  await expect(page.getByRole('heading', { name: 'TV ao Vivo Brasil', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Filmes', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Séries', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Anime', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Esportes & FAST', exact: true })).toBeVisible();

  // Zero horizontal overflow & zero backdrop-filter
  const homeAudit = await page.evaluate(() => {
    const backdropCount = Array.from(document.querySelectorAll('*')).filter((el) => {
      const style = getComputedStyle(el);
      const bf = style.backdropFilter || '';
      const wbf = style.getPropertyValue('-webkit-backdrop-filter') || '';
      return (bf && bf !== 'none') || (wbf && wbf !== 'none');
    }).length;
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      backdropCount,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  expect(homeAudit.overflow).toBe(false);
  expect(homeAudit.backdropCount).toBe(0);

  await page.screenshot({ path: path.join(desktopShots, 'home.png') });

  // Measure navigation timing & memory baseline
  const navTiming = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return nav
      ? {
          domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
          loadEventEndMs: Math.round(nav.loadEventEnd),
        }
      : { domContentLoadedMs: null, loadEventEndMs: null };
  });

  // Live TV virtualized grid with full 9,885-record catalog (filter = Todos)
  const sideNav = page.getByRole('navigation', { name: 'Navegação principal' });
  await sideNav.getByRole('button', { name: 'TV ao Vivo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'TV ao Vivo', exact: true })).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Todos', exact: true }).click();
  await expect(page.getByText(/ITENS EXIBIDOS/).first()).toBeVisible();
  const initialDisplayedText = await page.getByText(/ITENS EXIBIDOS/).first().textContent();
  const initialTitles = await page.locator('.vito-card h3').allTextContents();
  const liveGridMetrics = await page.evaluate(() => {
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    return {
      totalDomNodes: document.querySelectorAll('*').length,
      vitoCardCount: document.querySelectorAll('.vito-card').length,
      usedJSHeapMB: mem ? Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
      totalJSHeapMB: mem ? Number((mem.totalJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
    };
  });
  expect(liveGridMetrics.vitoCardCount).toBeGreaterThan(0);
  expect(liveGridMetrics.vitoCardCount).toBeLessThan(150);

  await page.screenshot({ path: path.join(desktopShots, 'live-tv-virtualized.png') });

  // Scroll deeply and verify virtualization updates cards while keeping count bounded
  await page.evaluate(() => window.scrollTo(0, 15000));
  await expect.poll(async () => {
    const nextTitles = await page.locator('.vito-card h3').allTextContents();
    return nextTitles.length > 0 && nextTitles[0] !== initialTitles[0];
  }, { timeout: 10_000 }).toBe(true);
  const scrolledCardCount = await page.locator('.vito-card').count();
  expect(scrolledCardCount).toBeLessThan(150);
  await page.evaluate(() => window.scrollTo(0, 0));

  // Expandable Technical Details toggle (aria-expanded)
  const firstDetailsBtn = page.locator('.vito-card').first().getByRole('button', { name: /Detalhes técnicos/ });
  await expect(firstDetailsBtn).toHaveAttribute('aria-expanded', 'false');
  await firstDetailsBtn.click();
  await expect(firstDetailsBtn).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.vito-card').first().getByText(/Modalidade:/)).toBeVisible();
  await expect(page.locator('.vito-card').first().getByText(/EPG:/)).toBeVisible();
  await firstDetailsBtn.click();
  await expect(firstDetailsBtn).toHaveAttribute('aria-expanded', 'false');

  // Unified Search (Buscar tab) finds HBO, SporTV, TV Câmara across all categories
  await sideNav.getByRole('button', { name: 'Buscar', exact: true }).click();
  const searchbox = page.getByRole('searchbox');
  for (const [query, pattern] of [
    ['HBO', /\bHBO\b/i],
    ['SporTV', /\bSporTV\b/i],
    ['TV Câmara', /TV Câmara/i],
  ] as const) {
    await searchbox.fill(query);
    await expect(page.locator('.vito-card h3').filter({ hasText: pattern }).first()).toBeVisible();
  }
  await searchbox.fill('HBO');
  await expect(page.locator('.vito-card h3').filter({ hasText: /\bHBO\b/i }).first()).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(desktopShots, 'unified-search.png') });
  await searchbox.fill('');

  // Verify Movies, Series, Anime, Favorites, Settings tabs render cleanly
  for (const tabLabel of ['Filmes', 'Séries', 'Anime', 'Favoritos', 'Configurações']) {
    await sideNav.getByRole('button', { name: tabLabel, exact: tabLabel !== 'Favoritos' }).click();
    await expect(page.locator('main')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: /Configurações do Aplicativo/ })).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(expShots, 'settings-panel.png') });

  // Measure dist/assets raw + gzip sizes
  const assetFiles = await fs.readdir(distAssetsDir);
  const assets: Array<{ file: string; rawBytes: number; gzipBytes: number }> = [];
  let totalRawBytes = 0;
  let totalGzipBytes = 0;
  for (const file of assetFiles.sort()) {
    const content = await fs.readFile(path.join(distAssetsDir, file));
    const gzipBytes = zlib.gzipSync(content).length;
    assets.push({ file, rawBytes: content.length, gzipBytes });
    totalRawBytes += content.length;
    totalGzipBytes += gzipBytes;
  }

  await fs.mkdir(artifactsDir, { recursive: true });
  await fs.writeFile(
    path.join(artifactsDir, 'perf-metrics.json'),
    `${JSON.stringify({
      capturedAt: new Date().toISOString(),
      navigation: navTiming,
      homeAudit,
      liveGridTodosFilter: {
        displayedLabel: initialDisplayedText?.trim() ?? null,
        ...liveGridMetrics,
        scrolledVitoCardCount: scrolledCardCount,
      },
      distAssetsSummary: {
        fileCount: assets.length,
        totalRawBytes,
        totalGzipBytes,
        assets,
      },
    }, null, 2)}\n`,
  );

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('R08 Stremio Addon: valida segurança, instala QA addon, reproduz MP4 VOD e HLS, persiste histórico e remove', async ({ page }) => {
  test.setTimeout(90_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = `${msg.location().url} ${msg.text()}`;
      // Intentional HTTP 500 error test on /fail/manifest.json logs a browser resource error
      if (!txt.includes('/fail/manifest.json') && !txt.includes('status of 500')) {
        consoleErrors.push(txt);
      }
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await blockGoogleFonts(page);
  await setupQaRoutes(page);
  const desktopShots = await ensureShotDir('desktop');
  const expShots = await ensureShotDir('streaming-experience');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const sideNav = page.getByRole('navigation', { name: 'Navegação principal' });
  await sideNav.getByRole('button', { name: /^Addons/ }).click();
  await expect(page.getByRole('heading', { name: 'Gerenciador de Addons' })).toBeVisible();

  const urlInput = page.getByLabel('URL do manifest.json do addon');
  const consent = page.getByRole('checkbox', { name: /Confirmo possuir autorização/ });
  const installBtn = page.getByRole('button', { name: 'Instalar Addon' });
  const statusBox = page.getByRole('status');

  // 1) Install WITHOUT consent -> blocked
  await urlInput.fill(ADDON_MANIFEST_URL);
  await installBtn.click();
  await expect(statusBox).toContainText('Confirme que possui autorização');

  // 2) Security validation error states with consent checked
  await consent.check();
  await urlInput.fill('not-a-valid-url');
  await installBtn.click();
  await expect(statusBox).toContainText('[INVALID_URL]');

  await urlInput.fill('http://addon.vito.example/manifest.json');
  await installBtn.click();
  await expect(statusBox).toContainText('[INSECURE_PROTOCOL]');

  await urlInput.fill('https://192.168.1.5/manifest.json');
  await installBtn.click();
  await expect(statusBox).toContainText('[PRIVATE_HOST_BLOCKED]');

  await urlInput.fill(ADDON_FAIL_URL);
  await installBtn.click();
  await expect(statusBox).toContainText('[HTTP_ERROR]');

  // 3) Install valid QA addon
  await urlInput.fill(ADDON_MANIFEST_URL);
  await installBtn.click();
  await expect(statusBox).toContainText('Vito QA Streaming Addon');
  await expect(page.getByRole('heading', { name: 'Vito QA Streaming Addon' })).toBeVisible();
  await page.screenshot({ path: path.join(desktopShots, 'addons-manager.png') });

  // 4) Open Series catalog & verify detail modal with seasons, episodes, external link, and blocked P2P/HTTP/SSRF
  await sideNav.getByRole('button', { name: 'Séries', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Horizonte Digital QA' })).toBeVisible();
  await page.locator('.vito-card').filter({ hasText: 'Horizonte Digital QA' }).getByRole('button', { name: 'Ver Detalhes' }).click();

  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Temporada 1' })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Temporada 2' })).toBeVisible();
  await expect(modal.getByText('Sinal Inaugural')).toBeVisible();
  await expect(modal.getByText('Portal Oficial Externo')).toBeVisible();
  await expect(modal.getByText(/4 fonte\(s\) bloqueada\(s\)/)).toBeVisible();
  await modal.getByRole('button', { name: /4 fonte\(s\) bloqueada\(s\)/ }).click();
  await expect(modal.getByText(/P2P_TORRENT_BLOCKED/).first()).toBeVisible();
  await expect(modal.getByText(/INSECURE_PROTOCOL/).first()).toBeVisible();
  await expect(modal.getByText(/PRIVATE_HOST_BLOCKED/).first()).toBeVisible();

  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(desktopShots, 'movies-series-detail.png') });

  // Verify Season 2 tab switches episode list cleanly
  await modal.getByRole('button', { name: 'Temporada 2' }).click();
  await expect(modal.getByText('Nova Frequência')).toBeVisible();
  await modal.getByRole('button', { name: 'Temporada 1' }).click();
  await expect(modal.getByText('Sinal Inaugural')).toBeVisible();

  // 5) Play real MP4 VOD fixture via MediaDetailModal and verify decoding + seek
  await modal.getByText('MP4 Direct 240p').locator('..').locator('..').locator('..').getByRole('button', { name: 'Reproduzir' }).click();
  await expect(modal).toBeHidden();

  const video = page.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.2);

  // Seek forward to 6s (50% progress on 12s fixture so it qualifies for Continue Watching >= 5s and < 92%)
  const seekSlider = page.getByLabel('Posição do vídeo');
  await expect(seekSlider).toBeEnabled({ timeout: 10_000 });
  await seekSlider.fill('6000');
  await seekSlider.dispatchEvent('input');
  await seekSlider.dispatchEvent('change');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThanOrEqual(5.5);

  // Capture MP4 VOD player screenshot showing decoded frame + seek bar
  await page.screenshot({ path: path.join(expShots, 'mp4-vod-player.png') });

  // Stop playback and verify Continue Watching & History persisted across reload
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(video).toBeHidden();

  await sideNav.getByRole('button', { name: /^Histórico/ }).click();
  await expect(page.getByText('Horizonte Digital QA').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Continuar Assistindo \(1\)/ })).toBeVisible();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(expShots, 'continue-watching-history.png') });

  // Reload page and confirm persistence in localStorage
  await page.reload();
  await sideNav.getByRole('button', { name: /^Histórico/ }).click();
  await expect(page.getByText('Horizonte Digital QA').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Continuar Assistindo \(1\)/ })).toBeVisible();

  // Also confirm Movies tab displays QA movies and Home shows Continuar Assistindo
  await sideNav.getByRole('button', { name: 'Início', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Continuar Assistindo', exact: true })).toBeVisible();
  await sideNav.getByRole('button', { name: 'Filmes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vito QA Feature Film' })).toBeVisible();

  // 6) Play authorized HLS stream from addon for active decoded HLS screenshot
  await page.locator('.vito-card').filter({ hasText: 'Vito QA Feature Film' }).getByRole('button', { name: 'Ver Detalhes' }).click();
  await expect(modal).toBeVisible();
  await modal.getByText('HLS QA Stream').locator('..').locator('..').locator('..').getByRole('button', { name: 'Reproduzir' }).click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.5);
  await page.screenshot({ path: path.join(desktopShots, 'player-hls.png') });
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();

  // 7) Verify catalog pagination/search query URL contract on our mocked addon
  const directCheck = await page.evaluate(async (base) => {
    const paged = await fetch(`${base}/catalog/movie/qa-movies/skip=20.json`).then((r) => r.json());
    const searched = await fetch(`${base}/catalog/movie/qa-movies/search=Feature.json`).then((r) => r.json());
    return { pagedCount: paged.metas.length, searchedFirst: searched.metas[0]?.name ?? null };
  }, ADDON_BASE);
  expect(directCheck.pagedCount).toBe(4);
  expect(directCheck.searchedFirst).toBe('Vito QA Feature Film');

  // 8) Remove addon and verify cleanup
  await sideNav.getByRole('button', { name: /^Addons/ }).click();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vito QA Streaming Addon' })).toBeHidden();

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('R08 Mobile screenshots: iPhone 390/320 WebKit + Addons + Android 412', async ({ browser, baseURL }) => {
  const mobileShots = await ensureShotDir('mobile');
  const useWebKit = process.env.R07_WEBKIT === '1';

  // iPhone 390 WebKit Home (standalone + safe areas)
  const wkEngine = useWebKit
    ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH || webkit.executablePath(), args: [] })
    : browser;
  try {
    const { defaultBrowserType: _1, ...iphone13 } = devices['iPhone 13'];
    const ctx390 = await wkEngine.newContext({ ...iphone13, baseURL, viewport: { width: 390, height: 844 } });
    await ctx390.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); });
    const page390 = await ctx390.newPage();
    await blockGoogleFonts(page390);
    await page390.goto('/');
    await page390.addStyleTag({ content: '.vito-mobile { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 8px; --safe-right: 8px; }' });
    await expect(page390.getByText('9.885').first()).toBeVisible({ timeout: 15_000 });
    await page390.screenshot({ path: path.join(mobileShots, 'iphone-390-webkit-home.png') });
    await page390.locator('.vito-mobile-nav').getByRole('button', { name: /Addons/ }).tap();
    await expect(page390.getByRole('heading', { name: 'Gerenciador de Addons' })).toBeVisible();
    await page390.screenshot({ path: path.join(mobileShots, 'iphone-390-addons.png') });
    await ctx390.close();

    // iPhone 320 WebKit Live TV (standalone + safe areas)
    const { defaultBrowserType: _2, ...iphoneSe } = devices['iPhone SE'];
    const ctx320 = await wkEngine.newContext({ ...iphoneSe, baseURL, viewport: { width: 320, height: 568 } });
    await ctx320.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); });
    const page320 = await ctx320.newPage();
    await blockGoogleFonts(page320);
    await page320.goto('/');
    await page320.addStyleTag({ content: '.vito-mobile { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 8px; --safe-right: 8px; }' });
    await page320.locator('.vito-mobile-nav').getByRole('button', { name: 'TV', exact: true }).tap();
    await expect(page320.locator('.vito-card').first()).toBeVisible();
    await page320.screenshot({ path: path.join(mobileShots, 'iphone-320-webkit-live.png') });
    await ctx320.close();
  } finally {
    if (useWebKit) await wkEngine.close();
  }

  // Android 412 Pixel 7 Home
  const { defaultBrowserType: _3, ...pixel7 } = devices['Pixel 7'];
  const ctxAndroid = await browser.newContext({ ...pixel7, baseURL, viewport: { width: 412, height: 839 } });
  const pageAndroid = await ctxAndroid.newPage();
  await blockGoogleFonts(pageAndroid);
  await pageAndroid.goto('/');
  await expect(pageAndroid.getByText('9.885').first()).toBeVisible({ timeout: 15_000 });
  await pageAndroid.screenshot({ path: path.join(mobileShots, 'android-412-home.png') });
  await ctxAndroid.close();
});

test('R08 Android TV 10-foot / D-pad: Home, Live, Series/Episodes, Addons e recuperação de foco', async ({ page }) => {
  test.setTimeout(60_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`${msg.location().url} ${msg.text()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await blockGoogleFonts(page);
  await setupQaRoutes(page);
  const tvShots = await ensureShotDir('android-tv');

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?mode=tv');
  await expect(page.getByText('10-FOOT • TV BOX')).toBeVisible();
  await expect(page.getByText('9.885').first()).toBeVisible({ timeout: 15_000 });

  // Capture TV Home
  await page.screenshot({ path: path.join(tvShots, 'tv-1080p-home.png') });

  // Navigate to Addons via D-pad / Enter and install QA addon
  const addonsNav = page.getByRole('button', { name: /^Addons \(\d+\)$/ });
  await addonsNav.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Gerenciador de Addons' })).toBeVisible();
  await page.getByLabel('URL do manifest.json do addon').fill(ADDON_MANIFEST_URL);
  await page.getByRole('checkbox', { name: /Confirmo possuir autorização/ }).check();
  await page.getByRole('button', { name: 'Instalar Addon' }).click();
  await expect(page.getByRole('heading', { name: 'Vito QA Streaming Addon' })).toBeVisible();
  await page.screenshot({ path: path.join(tvShots, 'tv-1080p-addons.png') });

  // Navigate to TV ao Vivo via Arrow keys / Enter
  const liveNav = page.getByRole('button', { name: 'TV ao Vivo', exact: true });
  await liveNav.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'TV ao Vivo', exact: true })).toBeVisible();
  await expect(page.locator('.vito-card').first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(tvShots, 'tv-1080p-live.png') });

  // Navigate to Series via nav and open Series/Episodes detail modal
  const seriesNav = page.getByRole('button', { name: 'Séries', exact: true });
  await seriesNav.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Séries', exact: true })).toBeVisible();
  await expect(page.getByText('Horizonte Digital QA').first()).toBeVisible();
  await page.getByRole('button', { name: /Horizonte Digital QA/ }).first().click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Temporada 1' })).toBeVisible();
  await expect(modal.getByText('Sinal Inaugural')).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(tvShots, 'tv-1080p-series-episodes.png') });

  // Play MP4 VOD from modal, close player, and verify focus recovery inside TV shell
  await modal.getByText('MP4 Direct 240p').locator('..').locator('..').locator('..').getByRole('button', { name: 'Reproduzir' }).click();
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(video).toBeHidden();

  // Wait for Tv10FootShell restoreFocusSignal timer (40ms) and assert both Norigin & DOM focus restored
  await page.waitForTimeout(200);
  await expect.poll(async () => page.evaluate(() => {
    const noriginFocused = document.querySelectorAll('.vito-card--tv-focused, .vito-nav-item--focused').length;
    const active = document.activeElement;
    const activeInsideShell = Boolean(active && active !== document.body && document.querySelector('.vito-tv-overscan')?.contains(active));
    return noriginFocused > 0 && activeInsideShell;
  }), { timeout: 5_000 }).toBe(true);

  const focusReport = await page.evaluate(() => ({
    noriginFocused: document.querySelectorAll('.vito-card--tv-focused, .vito-nav-item--focused').length,
    activeTag: document.activeElement?.tagName ?? null,
    activeText: (document.activeElement?.textContent ?? '').trim().slice(0, 60),
    activeIsBody: document.activeElement === document.body,
  }));
  await fs.mkdir(artifactsDir, { recursive: true });
  await fs.writeFile(path.join(artifactsDir, 'tv-focus-recovery.json'), `${JSON.stringify(focusReport, null, 2)}\n`);

  expect(focusReport.noriginFocused).toBeGreaterThan(0);
  expect(focusReport.activeIsBody).toBe(false);

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
