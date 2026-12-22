/** Synthetic browser checks. Intercept every request before opening a page. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { makeDemo } from '../src/lib/demo';
import { MODEL_UNITS, parseResultJSON } from '../src/lib/results';
import type { EngineState, Kind, Prediction, Result } from '../src/lib/types';

const root = join(import.meta.dir, '../dist');
const local = 'http://127.0.0.1:3000';
const engine = 'http://127.0.0.1:8767';
const notebook = pathToFileURL(join(root, 'study.html')).href;
const file = (text: string, csv = false) => ({
  name: csv ? 'fixture.csv' : 'fixture.json', mimeType: csv ? 'text/csv' : 'application/json', buffer: Buffer.from(text),
});
const genes = Array.from({ length: 10 }, (_, i) => `GENE_${i}`);
const csv = (values: number[]) => file(['gene,expression', ...genes.map((g, i) => `${g},${values[i]}`)].join('\n'), true);
const control = genes.map((_, i) => 10 + i);

function fixture(kind: Kind): Result {
  return {
    ...makeDemo(kind), mode: 'model', dataset: kind === 'drug' ? 'tahoe' : 'k562',
    control_fingerprint: `sha256:${'b'.repeat(64)}`, units: MODEL_UNITS,
    provenance: 'Synthetic browser fixture', seed: 42, tokens: 10, perturbation: `Fixture ${kind}`, model_repo: 'test/fixture-4bit',
    rows: genes.map((gene, i) => ({
      gene, control: control[i], baseline: 12 + i, expression: 10 + 2 * i, change: i, residual: i - 2,
    })),
  };
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.argv[2] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const errors: string[] = [], blocked: string[] = [], actions: string[] = [];
  const predictions: Prediction[] = [];
  const status: EngineState = {
    version: 2, model: 'not_loaded', cached: false, cached_bytes: 0, download_bytes: 4_490_000_000,
    model_repo: 'test/fixture-4bit', free_bytes: 12_000_000_000, job: null,
  };
  let reads = 0;
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === local && req.method() === 'GET' &&
        (url.pathname === '/' || /^\/(?:assets|images)\/[\w.-]+$/.test(url.pathname) || url.pathname === '/favicon.svg')) {
      return route.fulfill({ path: join(root, url.pathname === '/' ? 'index.html' : url.pathname) });
    }
    if (url.protocol === 'file:' && req.url().split('#')[0] === notebook && req.isNavigationRequest()) return route.continue();
    if (url.origin !== engine || !['/state', '/predict', '/load', '/cancel', '/unload'].includes(url.pathname)) {
      blocked.push(req.resourceType());
      return route.abort();
    }
    const headers = {
      'access-control-allow-origin': local, 'access-control-allow-methods': 'GET, POST',
      'access-control-allow-headers': 'authorization,content-type',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!req.headers().authorization?.startsWith('Bearer ')) return route.fulfill({ status: 401, headers, json: {} });
    if (url.pathname === '/state') {
      reads++;
      const job = status.job && status.job.id === url.searchParams.get('received') ? { ...status.job, result: undefined } : status.job;
      return route.fulfill({ headers, json: { ...status, job } });
    }
    const action = url.pathname.slice(1);
    actions.push(action);
    const id = String(actions.length);
    status.job = { id, action, status: 'done', tokens: 0, message: 'Fixture complete' };
    if (action === 'load' && !status.cached_bytes) {
      status.model = 'loading';
      status.job = { ...status.job, status: 'running', phase: 'download', downloaded_bytes: 500_000, total_bytes: status.download_bytes };
    }
    if (action === 'cancel') {
      status.model = 'not_loaded';
      status.cached_bytes = 500_000;
      status.job = { ...status.job, status: 'cancelled', message: 'Fixture paused' };
    } else if (action === 'load' && status.cached_bytes) {
      status.cached = true;
      status.model = 'ready';
    } else if (action === 'unload') status.model = 'not_loaded';
    else if (action === 'predict') {
      const payload = req.postDataJSON() as Prediction;
      predictions.push(payload);
      status.job.result = fixture(payload.kind);
    }
    return route.fulfill({ headers, json: { job_id: id } });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', e => errors.push(e.name));
  const workspace = page.locator('.ws');
  const button = (name: string) => workspace.getByRole('button', { name, exact: true });
  const title = workspace.locator('#results-heading');
  const chart = workspace.locator('.ws-profile');
  const compare = workspace.locator('.ws-compare');
  const experiment = workspace.locator('.ws-experiment');
  const pair = workspace.locator('.ws-pair');
  const keySaved = () => page.evaluate(() => !!sessionStorage.getItem('cellarium-engine-key'));
  const checkA11y = async () => {
    const { violations } = await new AxeBuilder({ page }).include('.ws').analyze();
    expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  };
  const download = async (label: string) => {
    const downloaded = page.waitForEvent('download');
    await button(label).click();
    return Bun.file(await (await downloaded).path()).text();
  };
  const responsive = async () => {
    for (const width of [320, 390, 880, 970, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await workspace.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    }
  };

  await page.goto(local);
  await expect(title).toHaveText('Example compound A');
  await responsive();
  await button('Show workflow').click();
  await expect(workspace.locator('.ws-flow')).toContainText('Illustration only');
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(workspace.locator('.ws-flow-figure svg')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await checkA11y();
  await button('Hide workflow').click();
  await button('Residual').click();
  await expect(chart.locator('button').first()).toContainText('GENE_H');
  await expect(workspace.locator('.ws-detail')).toContainText('−2.000');
  await button('Baseline').click();
  await expect(chart.locator('button').first()).toContainText('3.200');
  await button('Total change').click();
  await button('All genes').click();
  await expect(workspace.locator('.ws-table tbody tr')).toHaveCount(8);
  await workspace.getByLabel('Filter genes').fill('gene_a');
  await expect(workspace.locator('.ws-table tbody tr')).toHaveCount(1);
  const exported = await download('Export CSV');
  expect(exported.split('\n')).toHaveLength(9);
  expect(exported).toContain('"demo","synthetic"');
  expect(parseResultJSON(await download('Export JSON'))).toEqual(makeDemo());
  await checkA11y();

  await button('Compare').click();
  await expect(compare.locator('.ws-heat tbody tr')).toHaveCount(8);
  await expect(compare).not.toContainText('Pearson');
  await compare.getByRole('button', { name: 'GENE_A' }).click();
  await expect(compare.getByRole('img')).toHaveAccessibleName(/Selected gene GENE_A/);
  expect(await download('Export comparison CSV')).toContain('"demo","synthetic"');
  await compare.getByRole('button', { name: 'Residual' }).click();
  await expect(compare.getByRole('img')).toHaveAccessibleName(/Residuals.*Horizontal axis selected, vertical axis reference.*GENE_A/);
  const exampleRow = compare.getByRole('row').filter({ hasText: 'GENE_A' });
  await expect(exampleRow.getByRole('cell')).toHaveText(['+1.900', '+1.200', '+0.700']);
  const point = compare.locator('svg.ws-scatter circle').first();
  expect(Number(await point.getAttribute('cx')) - 195).toBeGreaterThan(145 - Number(await point.getAttribute('cy')));
  expect(await download('Export comparison CSV')).toContain('selected_residual,reference_residual');
  await responsive();
  await checkA11y();
  await compare.getByRole('button', { name: 'Total change' }).click();
  await compare.locator('select').selectOption('json');
  const reference = compare.getByLabel('Choose reference JSON');
  await reference.setInputFiles(file(JSON.stringify(makeDemo('knockdown'))));
  await expect(compare.getByRole('alert')).toContainText('same perturbation');
  await expect(compare.locator('svg.ws-scatter')).toHaveCount(0);
  await reference.setInputFiles(file(JSON.stringify(makeDemo('drug', 'B'))));
  await expect(compare.locator('svg.ws-scatter')).toHaveCount(1);
  await reference.setInputFiles(file(JSON.stringify({ ...makeDemo(), truncated: true })));
  await expect(compare.getByRole('alert')).toContainText('Partial');
  await expect(compare.locator('.ws-heat')).toHaveCount(0);

  const kind = experiment.locator('#perturbation-kind');
  const input = experiment.locator('#csv-file');
  await kind.selectOption('knockdown');
  await expect(title).toHaveText('Example compound A');
  await button('Your data').click();
  await expect(experiment.locator('#decoder')).toHaveValue('K562');
  await expect(experiment.locator('#gene')).toBeVisible();
  await expect(experiment.locator('#treatment')).toHaveCount(0);
  await input.setInputFiles(csv(control));
  await expect(experiment).toContainText('10 genes loaded');
  await kind.selectOption('drug');
  await expect(experiment.locator('#decoder')).toHaveValue('Tahoe');
  await expect(experiment.locator('#gene')).toHaveCount(0);
  await expect(experiment).not.toContainText('10 genes loaded');
  await button('Example data').click();
  await kind.selectOption('knockdown');
  await experiment.locator('#demo-treatment').selectOption('B');
  await button('Run example').click();
  await expect(title).toHaveText('Example knockdown B');
  expect(reads).toBe(0);
  expect(actions).toEqual([]);

  async function connect(remember: boolean) {
    await pair.getByRole('button', { name: 'Connect engine' }).click();
    const dialog = workspace.getByRole('dialog');
    await dialog.locator('#pair-key').fill('synthetic-browser-fixture');
    if (remember) await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: 'Connect local engine' }).click();
    await expect(pair).toContainText('Connected');
    expect(await keySaved()).toBe(remember);
  }
  await connect(false);
  expect(actions).toEqual([]);
  await button('Download model (4.49 GB)').click();
  await expect(workspace.getByRole('progressbar')).toBeVisible();
  await button('Pause').click();
  await workspace.getByRole('button', { name: /Resume download/ }).click();
  await button('Unload model').click();
  await button('Load model').click();
  await expect(button('Unload model')).toBeVisible();
  expect(actions).toEqual(['load', 'cancel', 'load', 'unload', 'load']);

  await experiment.locator('#sample').selectOption('google');
  for (const custom of [false, true]) {
    if (custom) await button('Your data').click();
    for (const target of ['drug', 'knockdown'] as const) {
      await kind.selectOption(target);
      if (custom) {
        await button('Run prediction').click();
        await expect(experiment.getByRole('alert')).toContainText('Choose a gene expression CSV');
        await input.setInputFiles(csv(control));
        await expect(experiment).toContainText('10 genes loaded');
      } else await experiment.locator('#cell').fill('9');
      if (target === 'drug') await experiment.locator('#treatment').fill('Fictional input');
      else await experiment.locator('#gene').fill('TEST-A');
      await button('Run prediction').click();
      await expect(title).toHaveText(`Fixture ${target}`);
      const prediction = predictions.at(-1)!;
      expect(prediction.kind).toBe(target);
      expect(prediction.dataset).toBe(target === 'drug' ? 'tahoe' : 'k562');
      expect(prediction.cell_index).toBe(custom ? 0 : 9);
      expect(prediction.genes).toEqual(custom ? genes : undefined);
      expect(prediction.expression).toEqual(custom ? control : undefined);
      expect(prediction.perturbation).toBe(target === 'drug' ? 'Fictional input' : '');
      expect(prediction.knockdown_gene).toBe(target === 'drug' ? undefined : 'TEST-A');
    }
  }
  expect(predictions).toHaveLength(4);

  await button('Compare').click();
  await expect(compare).toContainText('10 matched genes');
  await expect(compare.locator('option').filter({ hasText: 'Fixture drug' })).toHaveCount(0);
  await compare.locator('select').selectOption('observed');
  const observed = compare.getByLabel('Choose observed CSV');
  await observed.setInputFiles(csv(Array(10).fill(10)));
  await expect(compare.locator('.ws-heat')).toHaveCount(0);
  await compare.getByRole('checkbox').check();
  await expect(compare).toContainText('Pearson r = -1.000');
  await compare.getByRole('button', { name: 'Residual' }).click();
  await expect(compare).toContainText('Expression − mean baseline');
  await expect(compare.getByRole('checkbox')).toBeChecked();
  await expect(compare.getByRole('img')).toHaveAccessibleName(/Residuals.*Horizontal axis predicted, vertical axis observed/);
  expect(await download('Export comparison CSV')).toContain('predicted_residual,observed_residual');
  await button('All genes').click();
  await expect(compare).toBeHidden();
  await button('Compare').click();
  await expect(compare).toBeVisible();
  await expect(compare.getByRole('button', { name: 'Residual' })).toHaveAttribute('aria-pressed', 'true');
  await compare.getByRole('button', { name: 'Total change' }).click();
  await expect(compare).toContainText('Pearson r = -1.000');
  await checkA11y();
  await observed.setInputFiles(csv(control));
  await expect(compare.getByRole('checkbox')).not.toBeChecked();
  await expect(compare).not.toContainText('Pearson');
  await compare.getByRole('checkbox').check();
  await expect(compare).toContainText('Correlation is unavailable');
  await button('Remove reference').click();
  await expect(compare.locator('.ws-heat')).toHaveCount(0);
  await expect(compare.getByRole('checkbox')).toHaveCount(0);
  await observed.setInputFiles(file('gene,expression\ninvalid,NaN', true));
  await expect(compare.getByRole('alert')).toBeVisible();
  await expect(compare.locator('.ws-heat')).toHaveCount(0);

  const importer = workspace.getByLabel('Import result JSON');
  await importer.setInputFiles(file('{broken'));
  await expect(workspace.locator('.ws-session').getByRole('alert')).toBeVisible();
  await expect(title).toHaveText('Fixture knockdown');
  await importer.setInputFiles(file(JSON.stringify({ ...fixture('drug'), truncated: true })));
  await expect(workspace.locator('.ws-results')).toContainText('Partial output');
  await button('Compare').click();
  await expect(workspace.locator('.ws-results')).toContainText('Choose a complete run');
  await button('Clear session').click();
  await button('Clear').click();
  await expect(title).toHaveText('Example compound A');
  expect(await keySaved()).toBe(false);
  await connect(true);
  await button('Connected').click();
  await button('Disconnect').click();
  expect(await keySaved()).toBe(false);
  if (await Bun.file(join(root, 'study.html')).exists()) {
    const before = reads;
    await page.goto(notebook + '#workspace');
    await expect(button('Run example')).toBeVisible();
    await expect(button('Your data')).toBeDisabled();
    await button('Compare').click();
    await expect(workspace.locator('.ws-heat tbody tr')).toHaveCount(8);
    expect(reads).toBe(before);
  }
  expect(blocked).toEqual([]);
  expect(errors).toEqual([]);
  console.log('Offline workbench passed. Checked synthetic UI, exports, comparisons, pairing and all four mocked experiment combinations.');
} finally {
  await browser.close();
}
