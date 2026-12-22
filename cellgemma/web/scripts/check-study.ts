/** Offline UI regression check. All HTTP traffic is intercepted before navigation. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { makeDemo } from '../src/lib/demo';

const path = join(import.meta.dir, '../dist/study.html');
if (!await Bun.file(path).exists()) throw new Error('Build dist/study.html before checking the notebook.');
const offline = pathToFileURL(path).href;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.argv[2] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 840 }, serviceWorkers: 'block' });
  const blocked: string[] = [], errors: string[] = [];
  const sent: { json: string; bearer: boolean }[] = [];
  let server: 'ready' | 'fail' | 'wait' = 'ready';
  await context.route('**/*', async route => {
    const req = route.request();
    if (req.url() === offline && req.isNavigationRequest()) return route.continue();
    if (!/^http:\/\/127\.0\.0\.1:8000\/v1\/(chat\/completions|embeddings)$/.test(req.url())) {
      blocked.push(req.resourceType());
      return route.abort();
    }
    const headers = {
      'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'content-type,authorization',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    sent.push({ json: req.postData()!, bearer: !!req.headers().authorization });
    if (server === 'fail') return route.fulfill({ status: 503, headers, body: 'private error text' });
    if (server === 'wait') await new Promise(resolve => setTimeout(resolve, 750));
    const json = req.url().endsWith('/embeddings')
      ? { data: [[1, 0], [0, 1], [1, 0]].map((embedding, index) => ({ index, embedding })).reverse() }
      : { choices: [{ finish_reason: 'stop', message: { content: 'Synthetic <strong>draft</strong>' } }] };
    return route.fulfill({ status: 200, headers, json });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror', error => errors.push(error.name));
  const study = page.locator('.study');
  const dialog = study.getByRole('dialog');
  const button = (name: string) => study.getByRole('button', { name, exact: true });
  const press = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const field = (name: string) => study.getByLabel(name, { exact: true });
  const saved = () => page.evaluate(() => localStorage.getItem('cellarium.study.v1'));
  const consent = () => dialog.getByRole('checkbox', { name: /I reviewed/ }).check();
  const approve = async () => { await consent(); await press('Send once to local server'); };
  async function checkA11y() {
    const { violations } = await new AxeBuilder({ page }).include('.study').analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  }

  await page.goto(offline);
  await expect(field('Note title')).toBeVisible();
  expect(await saved()).toBeNull();
  await checkA11y();
  for (const width of [320, 390, 840, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    expect(await study.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await button('New project').click();
  await field('Project name').fill('Review notes');
  await press('Create project');
  await field('Note title').fill('Reference');
  await field('Note title').press('Enter');
  await expect(field('Note text')).toBeFocused();
  await field('Note text').fill('Which sample was used?');
  await field('Sources').fill('Source details excluded from requests');
  await page.getByRole('link', { name: 'Guides', exact: true }).click();
  await page.getByRole('link', { name: 'Study', exact: true }).click();
  await expect(field('Note text')).toHaveValue('Which sample was used?');
  await field('Result JSON').setInputFiles({
    name: 'result.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(makeDemo())),
  });
  await press('Attach snapshot');
  await expect(study.getByText('Synthetic example', { exact: true })).toBeVisible();
  await button('New note').click();
  await field('Note title').fill('Other note');
  await field('Note text').fill('Different supporting material.');
  await field('Search notes and sources').fill('Source details');
  await study.getByRole('button', { name: /Reference Which/ }).click();
  await field('Search notes and sources').clear();
  expect(await saved()).toBeNull();

  await button('This tab only').click();
  await press('Save all projects here');
  await field('Note title').fill('Source note');
  const [backup] = await Promise.all([page.waitForEvent('download'), button('Export project').click()]);
  await page.reload();
  await study.getByRole('button', { name: /Source note Which/ }).click();
  await expect(field('Sources')).toHaveValue('Source details excluded from requests');
  await field('Study or Mac project JSON').setInputFiles(await backup.path());
  await press('Import project');
  await expect(field('Project').locator('option:checked')).toHaveText('Review notes (2)');
  await study.getByRole('button', { name: /Source note Which/ }).click();
  await expect(study.getByText('Synthetic example', { exact: true })).toBeVisible();
  await button('Saved in browser').click();
  await press('Remove browser copy');
  expect(await saved()).toBeNull();

  await field('Note text').evaluate(element => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 5);
  });
  await button('Study tools').click();
  await expect(field('Passage to review')).toHaveValue('Which');
  await field('Task').selectOption('quiz');
  await field('Model preset').selectOption('google/medgemma-2-26B-A4B-it');
  await press('Review request');
  await expect(button('Send once to local server')).toBeDisabled();
  const json = await field('Exact JSON request').textContent();
  expect(JSON.parse(json!).messages[1].content).toBe('Which');
  expect(json).not.toContain('Source details');
  await checkA11y();
  await field('Local bearer key (optional)').fill('test-only');
  expect(sent).toHaveLength(0);
  await approve();
  await expect(dialog.getByText('Synthetic <strong>draft</strong>', { exact: true })).toBeVisible();
  expect(sent).toEqual([{ json, bearer: true }]);
  await press('Save draft as a new note');
  await expect(field('Note text')).toHaveValue(/Unverified model draft/);

  await button('Study tools').click();
  await field('Task').selectOption('related');
  await field('Question or search phrase').fill('Which source?');
  await dialog.getByRole('checkbox', { name: 'Recall questions' }).check();
  await dialog.getByRole('checkbox', { name: 'Source note' }).check();
  await press('Review request');
  await approve();
  await expect(dialog.getByRole('heading', { name: 'Related notes' })).toBeVisible();
  expect(sent[1].bearer).toBe(false);
  expect(JSON.parse(sent[1].json).input).toHaveLength(3);
  await dialog.getByRole('button', { name: /Source note 1.000/ }).click();
  await expect(field('Note title')).toHaveValue('Source note');

  await button('Study tools').click();
  await press('Review request');
  server = 'fail';
  await approve();
  await expect(dialog.getByRole('alert')).toContainText('HTTP 503');
  await expect(dialog.getByRole('alert')).not.toContainText('private error text');
  await expect(button('Send once to local server')).toBeDisabled();
  server = 'wait';
  await approve();
  await press('Cancel request');
  await expect(dialog.getByRole('alert')).toContainText('Stopped waiting');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await saved()).toBeNull();
  expect(blocked).toEqual([]);
  expect(errors).toEqual([]);
  console.log('Offline projects, snapshots, accessibility and mocked study requests passed.');
} finally {
  await browser.close();
}
