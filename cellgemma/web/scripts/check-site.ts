/** Exercise the static site and single-file entry points in a fresh, offline browser. */
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { fileLink, pages } from '../src/lib/pages';

const dist = resolve(import.meta.dir, '../dist');
const preview = pathToFileURL(join(dist, 'preview.html')).href;
const origin = 'https://cellarium.invalid';
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.argv[2] });
try {
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' });
  const errors: string[] = [];
  await context.route('**/*', async route => {
    const req = route.request();
    if (req.url().split('#')[0] === preview && req.isNavigationRequest()) return route.continue();
    const url = new URL(req.url());
    if (url.origin === origin && req.method() === 'GET') {
      const file = resolve(dist, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (file.startsWith(dist + sep) && await Bun.file(file).exists()) {
        return route.fulfill({ path: file, contentType: Bun.file(file).type });
      }
    }
    errors.push('Unexpected request for ' + req.resourceType());
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', err => errors.push(err.name + ' ' + err.message.slice(0, 100)));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 125));
  });
  let checks = 0;
  for (const { path, title } of pages) {
    await page.goto(origin + path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('main h1:visible')).toHaveCount(1);
    const broken = await page.locator('a[href^="/"]').evaluateAll(anchors => anchors.map(a => a.getAttribute('href')!.split('#')[0]));
    for (const href of broken) expect(pages.some(p => p.path === href), path + ' links to ' + href).toBe(true);
    for (const width of [1340, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(overflow, path + ' overflow at ' + width).toBe(false);
      checks++;
    }
    if (['/about/', '/download/', '/how-it-works/', '/privacy/', '/field-notes/', '/'].includes(path)) {
      for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width: theme === 'light' ? 390 : 1340, height: 880 });
        await page.getByRole('button', { name: 'Switch to ' + theme + ' mode' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const issues = (await new AxeBuilder({ page }).analyze()).violations.map(v => ({
          id: v.id, nodes: v.nodes.slice(0, 3).map(n => n.target),
        }));
        if (issues.length) errors.push(path + ' ' + theme + ' ' + JSON.stringify(issues));
      }
    }
  }
  const direct = await context.newPage();
  for (const { path, title } of pages) {
    await direct.goto(origin + path + 'index.html');
    await expect(direct).toHaveTitle(title);
    if (path !== '/404/') await expect(direct.getByRole('heading', { name: 'Page unavailable' })).toHaveCount(0);
    await direct.goto('about:blank');
    await direct.goto(preview + fileLink(path));
    await expect(direct).toHaveTitle(title);
    await expect(direct.locator('a[href^="/"]')).toHaveCount(0);
    await expect(direct.locator('main h1:visible')).toHaveCount(1);
  }
  await direct.close();
  await page.goto(preview);
  await expect(page.getByRole('heading', { name: 'How does a cell respond?' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open notebook' })).toHaveAttribute('href', '#study');
  await expect(page.getByRole('link', { name: 'Try a sample experiment' })).toHaveAttribute('href', '#workspace');
  for (const name of ['Mac workspace', 'Compare runs', 'Study notebook']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect.poll(() => page.locator('.screen-preview img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(300);
    await page.locator('.screen-preview').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.getByRole('link', { name: 'Try a sample experiment' }).click();
  await page.getByRole('button', { name: 'Show workflow' }).click();
  await page.getByRole('link', { name: 'Study', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Study notebook' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Hide workflow' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect engine' })).toHaveCount(0);
  await page.getByRole('button', { name: /GENE_E/ }).click();
  const capture = page.getByRole('button', { name: /Add to Study.*GENE_E/ });
  await capture.click();
  const confirmation = page.getByRole('dialog', { name: 'Save to Study?' });
  await expect(confirmation).toContainText('GENE_E');
  await page.goBack();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await capture.click();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Two ways to read a change');
  await page.goBack();
  await capture.click();
  await confirmation.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue(/GENE_E/);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('cellarium.study.v1'))).toBeNull();
  await page.getByRole('link', { name: 'Guides' }).click();
  await page.getByRole('link', { name: 'Setup and methods', exact: false }).first().click();
  await expect(page.getByRole('heading', { name: 'Setup and methods' })).toBeVisible();
  expect(errors).toEqual([]);
  console.log('Checked', checks, 'page widths, both themes, screenshots, local navigation, CSP and network isolation.');
} finally {
  await browser.close();
}
