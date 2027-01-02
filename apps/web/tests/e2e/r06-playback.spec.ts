import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const fixtureDir = path.resolve('tests/fixtures/hls');
const fixtureHost = 'https://vito-fixture.com';
const r08Artifacts = path.resolve('../../artifacts/r08');

async function saveMeasurements(name: string, measurements: unknown): Promise<void> {
  await fs.mkdir(r08Artifacts, { recursive: true });
  await fs.writeFile(path.join(r08Artifacts, name), `${JSON.stringify(measurements, null, 2)}\n`);
}

async function interceptFixture(page: Page): Promise<void> {
  await page.route(`${fixtureHost}/**`, async (route) => {
    const url = new URL(route.request().url());
    const relative = url.pathname.endsWith('.m3u8')
      ? 'vito-r06-test.m3u8'
      : path.basename(url.pathname);
    const body = await fs.readFile(path.join(fixtureDir, relative));
    await route.fulfill({
      status: 200,
      body,
      contentType: relative.endsWith('.m3u8')
        ? 'application/vnd.apple.mpegurl'
        : 'video/mp2t',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Cache-Control': 'no-store',
      },
    });
  });
}

async function importFixturePlaylist(page: Page): Promise<void> {
  // Desktop uses "Minhas Listas", TV 10-foot shell uses "Listas (0)"
  await page.getByRole('button', { name: /Minhas Listas|^Listas \(\d+\)$/ }).click();
  await page.getByRole('button', { name: 'Colar Texto M3U' }).click();
  await page.getByPlaceholder(/#EXTM3U/).fill(
    `#EXTM3U\n#EXTINF:-1 group-title="Teste",Fixture A\n${fixtureHost}/live/a.m3u8\n#EXTINF:-1 group-title="Teste",Fixture B\n${fixtureHost}/live/b.m3u8`,
  );
  await page.getByRole('checkbox', { name: /Confirmo possuir autorização/ }).check();
  await page.getByRole('button', { name: 'Importar Texto M3U' }).click();
  await expect(page.getByText('Fixture A', { exact: true }).first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Cloud test runners may not reach Google Fonts. Serve an empty, successful
  // stylesheet so fallback fonts are used without masking app/player errors.
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
});

test('HLS segue tocando após renderizações e troca de canal no desktop', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${message.location().url} ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await interceptFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await importFixturePlaylist(page);

  await page.getByRole('button', { name: 'Reproduzir' }).nth(0).click();
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 20_000 }).toBeGreaterThan(0);

  const initialTime = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 15_000 }).toBeGreaterThan(initialTime + 10);
  const desktopEndTime = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
  await expect(page.getByRole('heading', { name: 'Fixture A', exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Reproduzir', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fixture B', exact: true }).first()).toBeVisible();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const switchedAt = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 8_000 }).toBeGreaterThan(switchedAt + 1);
  await saveMeasurements('fixture-desktop-playback.json', {
    channel: 'Fixture A',
    videoWidth: await video.evaluate((node: HTMLVideoElement) => node.videoWidth),
    readyState: await video.evaluate((node: HTMLVideoElement) => node.readyState),
    startSeconds: initialTime,
    endSeconds: desktopEndTime,
    advancedSeconds: desktopEndTime - initialTime,
    switchedTo: 'Fixture B',
    continuedAfterSwitch: true,
  });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('HLS reproduz em modo TV e D-pad sem erro de layout', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${message.location().url} ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await interceptFixture(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?mode=tv');
  await expect(page.getByText('10-FOOT • TV BOX')).toBeVisible();
  await importFixturePlaylist(page);

  const channelA = page.getByRole('button', { name: /Fixture A/ });
  const channelB = page.getByRole('button', { name: /Fixture B/ });
  await channelA.focus();
  await expect(channelA).toBeFocused();
  await page.waitForTimeout(120);
  await page.keyboard.press('ArrowRight');
  await expect(channelB).toBeFocused();
  await page.waitForTimeout(120);
  await page.keyboard.press('ArrowLeft');
  await expect(channelA).toBeFocused();
  await channelA.click();

  const video = page.locator('video');
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.videoWidth), { timeout: 20_000 }).toBeGreaterThan(0);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const initialTime = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 15_000 }).toBeGreaterThan(initialTime + 10);
  const tvEndTime = await video.evaluate((node: HTMLVideoElement) => node.currentTime);

  await channelB.focus();
  await channelB.click();
  await expect(page.getByRole('heading', { name: 'Fixture B', exact: true }).first()).toBeVisible();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 8_000 }).toBeGreaterThan(1);
  await saveMeasurements('fixture-tv-playback.json', {
    channel: 'Fixture A',
    videoWidth: await video.evaluate((node: HTMLVideoElement) => node.videoWidth),
    readyState: await video.evaluate((node: HTMLVideoElement) => node.readyState),
    startSeconds: initialTime,
    endSeconds: tvEndTime,
    advancedSeconds: tvEndTime - initialTime,
    switchedTo: 'Fixture B',
    continuedAfterSwitch: true,
  });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test('origens HLS aprovadas não ficam em carregamento infinito no navegador', async ({ page }) => {
  test.setTimeout(90_000);
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const mediaRequestFailures: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${message.location().url} ${message.text()}`);
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    if (/stream3\.camara\.gov\.br|test-streams\.mux\.dev/.test(request.url())) {
      mediaRequestFailures.push(`${request.url()} — ${request.failure()?.errorText ?? 'falha sem detalhe'}`);
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // R08 defaults to home; navigate to TV ao Vivo before searching channels
  await page.getByRole('button', { name: 'TV ao Vivo', exact: true }).click();
  const directPlayButtons = page.getByRole('button', { name: 'Assistir Agora', exact: true });
  await expect(directPlayButtons.first()).toBeVisible();

  const video = page.locator('video');
  const measurements: Array<Record<string, number | string>> = [];
  for (const channelName of ['TV Câmara', 'Sinal de Referência HLS (Mux QA)']) {
    await page.getByRole('searchbox').fill(channelName);
    const failureStart = mediaRequestFailures.length;
    await page.locator('.vito-card').filter({ has: page.getByRole('heading', { name: channelName, exact: true }) }).getByRole('button', { name: 'Assistir Agora', exact: true }).click();
    await expect(page.getByRole('heading', { name: channelName, exact: true }).first()).toBeVisible();
    await expect.poll(async () => (await page.getByText('playing', { exact: true }).count()) + (await page.getByText('error', { exact: true }).count()), { timeout: 25_000 }).toBeGreaterThan(0);
    const state = (await page.getByText(/^(playing|error)$/).first().textContent())?.trim() ?? 'unknown';
    const videoWidth = await video.evaluate((node: HTMLVideoElement) => node.videoWidth);
    const readyState = await video.evaluate((node: HTMLVideoElement) => node.readyState);
    if (state === 'playing') {
      expect(videoWidth).toBeGreaterThan(0);
      expect(readyState).toBeGreaterThanOrEqual(2);
      const start = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
      await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime), { timeout: 20_000 }).toBeGreaterThan(start + 10);
      const end = await video.evaluate((node: HTMLVideoElement) => node.currentTime);
      measurements.push({ channel: channelName, state, videoWidth, readyState, startSeconds: start, endSeconds: end, advancedSeconds: end - start });
    } else {
      const diagnostic = (await page.getByText(/CORS_BLOCKED|NETWORK_ERROR|NETWORK_TIMEOUT|SOURCE_UNAVAILABLE/).first().textContent())?.trim() ?? 'error shown';
      measurements.push({ channel: channelName, state, videoWidth, readyState, diagnostic, requestFailures: mediaRequestFailures.slice(failureStart).join('; ') });
    }
  }

  await saveMeasurements('approved-hls-playback.json', measurements);
  await test.info().attach('approved-hls-playback.json', {
    body: Buffer.from(JSON.stringify(measurements, null, 2)),
    contentType: 'application/json',
  });
  expect(pageErrors).toEqual([]);
  expect(consoleErrors.filter((message) => message.includes('measureLayout'))).toEqual([]);
});
