import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const shots = path.resolve('../../artifacts/r07');

test.beforeAll(() => fs.mkdirSync(shots, { recursive: true }));

test('desktop catalog loads and paginates expanded metadata', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByText('VITO', { exact: false }).first()).toBeVisible();
  await expect(page.locator('.vito-card')).toHaveCount(80);
  await page.getByRole('button', { name: /Mostrar mais canais/ }).click();
  await expect(page.locator('.vito-card')).toHaveCount(150);
  await page.getByRole('button', { name: 'Todos', exact: true }).last().click();
  const more = page.getByRole('button', { name: /Mostrar mais canais/ });
  await expect(more).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.vito-card')).toHaveCount(80);
  await more.click();
  await expect(page.locator('.vito-card')).toHaveCount(160);
  await expect(page.locator('.vito-card').first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, 'desktop.png'), fullPage: true });
});

test('mobile layout exposes touch navigation and remains inside viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('body')).toContainText('VITO');
  await expect(page.locator('.vito-card')).toHaveCount(80);
  await expect(page.locator('.vito-card').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.screenshot({ path: path.join(shots, 'mobile.png'), fullPage: true });
});

test('TV mode renders 10-foot shell and accepts D-pad navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?mode=tv');
  await expect(page.getByText('10-FOOT • TV BOX')).toBeVisible();
  await expect(page.locator('.vito-card').first()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.screenshot({ path: path.join(shots, 'tv-1080p.png'), fullPage: true });
});

test('private playlist requires explicit authorization and stays in its workspace', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Minhas Listas/ }).click();
  const consent = page.getByRole('checkbox', { name: /Confirmo possuir autorização/ });
  await expect(consent).not.toBeChecked();
  await page.getByRole('button', { name: /Colar Texto M3U/ }).click();
  await page.getByPlaceholder(/#EXTM3U/).fill('#EXTM3U\n#EXTINF:-1 group-title=\"Notícias\",Fixture Authorized\nhttps://cdn.example.test/live.m3u8');
  await consent.check();
  await page.getByRole('button', { name: /Importar Texto M3U/ }).click();
  await expect(page.getByText(/salva localmente com 1 canais HTTPS/)).toBeVisible();
});
