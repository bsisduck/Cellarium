import { expect, test } from 'bun:test';
import { compareObserved, compareRuns, comparisonCSV } from './comparison';
import { makeDemo } from './demo';
import { MODEL_UNITS } from './results';
import type { Result } from './types';

function fixture(): Result {
  return {
    ...makeDemo(), mode: 'model', dataset: 'tahoe', units: MODEL_UNITS, model_repo: 'test/fixture', seed: 42, tokens: 10,
    control_fingerprint: `sha256:${'b'.repeat(64)}`,
    rows: Array.from({ length: 10 }, (_, i) => ({
      gene: `GENE_${i}`, control: i + 10, baseline: i + 12,
      expression: 2 * i + 10, change: i, residual: i - 2,
    })),
  };
}

test('aligns by gene, keeps signed differences and suppresses demo correlations', () => {
  const a = makeDemo('drug', 'A');
  const b = makeDemo('drug', 'B');
  b.rows.reverse();
  const comparison = compareRuns(a, b);
  expect(comparison.pairs[0].gene).toBe('GENE_A');
  expect(comparison.pairs[0].selected).toBeCloseTo(2.1);
  expect(comparison.pairs[0].reference).toBeCloseTo(1.4);
  expect(comparison.pairs[0].difference).toBeCloseTo(0.7);
  expect(comparison.pairs).toHaveLength(8);
  expect(comparison.correlation).toBeNull();
  const csv = comparisonCSV(a, comparison);
  expect(csv).toContain('selected_minus_reference');
  expect(csv).toContain('"demo","synthetic"');
  expect(csv.split('\n')).toHaveLength(9);
});

test('rejects mismatched mode, kind, schema, units, genes, control or baseline', () => {
  const selected = fixture();
  for (const patch of [
    { dataset: 'k562', kind: 'knockdown' }, { schema_version: 1 }, { truncated: true }, { units: 'wrong' },
    { control_fingerprint: `sha256:${'a'.repeat(64)}` },
  ]) expect(() => compareRuns(selected, { ...selected, ...patch } as Result)).toThrow();
  for (const patch of [
    { gene: 'GENE_X' }, { gene: 'GENE_1' }, { control: 11, change: -1 }, { baseline: 13, residual: -3 },
  ]) {
    const reference = fixture();
    Object.assign(reference.rows[0], patch);
    expect(() => compareRuns(selected, reference)).toThrow();
  }
  expect(() => compareRuns(selected, makeDemo())).toThrow('Synthetic');
});

test('uses observed minus matched control, with explicit confirmation and exact coverage', () => {
  const selected = fixture();
  const observed = { genes: selected.rows.map(r => r.gene).reverse(), expression: Array(10).fill(10) };
  const compared = compareObserved(selected, observed, true);
  expect(compared.correlation).toBeCloseTo(-1);
  const csv = comparisonCSV(selected, compared);
  expect(csv).toContain('predicted_change,observed_change,predicted_minus_observed');
  expect(csv).toContain('"GENE_1","1","-1","2","model"');
  expect(compareObserved(selected, observed, true).pairs[1]).toEqual({
    gene: 'GENE_1', selected: 1, reference: -1, difference: 2,
  });
  expect(() => compareObserved(selected, observed, false)).toThrow('Confirm');
  expect(() => compareObserved({ ...selected, truncated: true }, observed, true)).toThrow('complete');
  expect(() => compareObserved(makeDemo(), observed, true)).toThrow('complete');
  for (const patch of [
    { genes: ['X', ...observed.genes.slice(1)] }, { genes: observed.genes.slice(1) },
    { genes: Array(10).fill('GENE_1') }, { expression: Array(10).fill(NaN) },
    { expression: Array(10).fill(100.1) }, { expression: Array(10).fill(-1) },
  ]) expect(() => compareObserved(selected, { ...observed, ...patch }, true)).toThrow();
});

test('residual comparisons subtract the matched mean baseline on both axes and name it in exports', () => {
  const a = makeDemo('drug', 'A');
  const b = makeDemo('drug', 'B');
  const residual = compareRuns(a, b, 'residual');
  expect(residual.pairs[0].selected).toBeCloseTo(1.9);
  expect(residual.pairs[0].reference).toBeCloseTo(1.2);
  expect(residual.pairs[0].difference).toBeCloseTo(0.7);
  expect(comparisonCSV(a, residual)).toContain('selected_residual,reference_residual');
  expect(residual.correlation).toBeNull();
  const run = fixture();
  const observations = { genes: run.rows.map(row => row.gene), expression: run.rows.map(row => row.baseline) };
  expect(() => compareObserved(run, observations, false, 'residual')).toThrow('Confirm');
  const data = compareObserved(run, observations, true, 'residual');
  expect(data.pairs[1]).toEqual({ gene: 'GENE_1', selected: -1, reference: 0, difference: -1 });
  expect(data.correlation).toBeNull();
  const csv = comparisonCSV(run, data);
  expect(csv).toContain('predicted_residual,observed_residual,predicted_minus_observed');
  expect(csv).toContain('expression − mean baseline');
  expect(csv).not.toContain('prediction − control');
});

test('correlation is computed from the chosen measure even when the shared mean shift varies', () => {
  const run = fixture();
  run.rows.forEach(row => {
    row.baseline = row.expression;
    row.residual = 0;
  });
  const observations = { genes: run.rows.map(row => row.gene), expression: run.rows.map(row => row.expression) };
  expect(compareObserved(run, observations, true).correlation).toBeCloseTo(1);
  expect(compareObserved(run, observations, true, 'residual').correlation).toBeNull();
});

test('constant or near-constant vectors never yield a misleading correlation', () => {
  const selected = fixture();
  const observed = {
    genes: selected.rows.map(r => r.gene),
    expression: selected.rows.map(r => r.control + 1),
  };
  expect(compareObserved(selected, observed, true).correlation).toBeNull();
  observed.expression[0] += 1e-14;
  expect(compareObserved(selected, observed, true).correlation).toBeNull();
  expect(compareRuns(selected, fixture()).correlation).toBeCloseTo(1);
});

test('the full 30,000-gene limit pairs every row regardless of input order', () => {
  const selected = fixture();
  selected.rows = Array.from({ length: 30_000 }, (_, i) => ({
    ...selected.rows[i % 10], gene: `TEST_${i}`,
  }));
  const comparison = compareRuns(selected, { ...selected, rows: [...selected.rows].reverse() });
  expect(comparison.pairs).toHaveLength(30_000);
  expect(comparison.pairs.every(row => row.difference === 0)).toBe(true);
  expect(comparison.correlation).toBeCloseTo(1);
});

test('rounded redundant fields cannot create a correlation when the prediction has no change', () => {
  const selected = fixture();
  selected.rows = selected.rows.map(({ gene }, i) => ({
    gene, control: 10, baseline: 10, expression: 10, residual: i * 1e-7, change: i * 1e-7,
  }));
  const observed = { genes: selected.rows.map(row => row.gene), expression: selected.rows.map((_, i) => 10 + i) };
  const comparison = compareObserved(selected, observed, true);
  expect(comparison.correlation).toBeNull();
  expect(comparison.pairs.every(row => row.selected === 0)).toBe(true);
  expect(comparisonCSV(selected, comparison)).toContain('"GENE_9","0","9","-9"');
  const matched = { ...selected, rows: selected.rows.map((row, i) => ({
    ...row, expression: 10 + i, change: i, residual: i,
  })) };
  expect(compareRuns(selected, matched).correlation).toBeNull();
  expect(compareRuns(matched, selected).pairs.every(row => row.reference === 0)).toBe(true);
});

test('both sides use the same absolute and relative L2 stability threshold', () => {
  const vector = (base: number, step: number) => {
    const run = fixture();
    run.rows = run.rows.map(({ gene }, i) => {
      const expression = base + step * i;
      return { gene, control: 0, baseline: 0, expression, change: expression, residual: expression };
    });
    return run;
  };
  const varying = vector(0, 1);
  for (const nearlyFlat of [vector(0, 1e-15), vector(10, 2e-12)]) {
    expect(compareRuns(nearlyFlat, varying).correlation).toBeNull();
    expect(compareRuns(varying, nearlyFlat).correlation).toBeNull();
  }
  expect(compareRuns(vector(0, 1e-12), varying).correlation).toBeCloseTo(1);
  expect(compareRuns(vector(10, 1e-10), varying).correlation).toBeCloseTo(1);
});
