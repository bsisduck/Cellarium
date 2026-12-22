import { describe, expect, test } from 'bun:test';
import { csvFor, makeDemo } from './demo';
import { MODEL_UNITS, parseResultJSON, resultJSON, validateResult } from './results';
import type { Result } from './types';

function model(): Result {
  const demo = makeDemo();
  return {
    ...demo, mode: 'model', dataset: 'tahoe', units: MODEL_UNITS,
    control_fingerprint: `sha256:${'a'.repeat(64)}`, model_repo: 'test/fixture',
    provenance: 'Synthetic unit test fixture', temperature: 0.7, seed: 42, tokens: 10,
    rows: Array.from({ length: 12 }, (_, i) => ({ ...demo.rows[i % demo.rows.length], gene: `TEST_${i}` })),
  };
}

describe('Versioned results', () => {
  test('both matched demo pairs have correct arithmetic, labels and no invented ranks', () => {
    for (const kind of ['drug', 'knockdown'] as const) for (const scenario of ['A', 'B'] as const) {
      const result = makeDemo(kind, scenario);
      expect(parseResultJSON(JSON.stringify(result))).toEqual(result);
      expect(result.rows.every(row => !row.residual_rank)).toBe(true);
      const csv = csvFor(result).split('\n');
      expect(csv[0]).toContain('predicted_expression,residual,change');
      expect(csv).toHaveLength(9);
      expect(csv[1]).toContain(`"demo","synthetic","${kind}","arbitrary units"`);
    }
  });
  test('validates paired metadata and strips unknown fields when re-exported', () => {
    const valid = model();
    expect(validateResult({ ...valid, extra: 'private' })).toEqual(valid);
    expect(() => parseResultJSON('{broken')).toThrow('JSON');
    expect(() => validateResult({ ...makeDemo(), rows: makeDemo().rows.slice(0, 7) })).toThrow('number of genes');
    expect(validateResult({ ...valid, tokens: 8192, max_tokens: 8192 }).tokens).toBe(8192);
    for (const patch of [
      { schema_version: 1 }, { mode: 'demo' }, { dataset: 'k562' }, { kind: 'knockdown' }, { units: 'counts' },
      { control_fingerprint: null }, { seed: undefined }, { tokens: undefined }, { tokens: 8193 },
      { model_repo: 'x'.repeat(513) }, { perturbation: 'x'.repeat(100001) }, { provenance: '🚀'.repeat(25001) }, { truncated: 0 }, { temperature: 3 }, { provenance: '' }, { model_repo: null },
      { rows: [] }, { rows: valid.rows.slice(1, 4) }, { rows: [...valid.rows, valid.rows[0]] },
    ]) {
      expect(() => validateResult({ ...valid, ...patch })).toThrow();
    }
  });
  test('requires consistent computed values and keeps negative decoder estimates intact', () => {
    const valid = model();
    const update = (patch: object) => validateResult({
      ...valid, rows: [{ ...valid.rows[0], ...patch }, ...valid.rows.slice(1)],
    });
    for (const patch of [
      { gene: '=1+2' }, { gene: 'lower' }, { expression: NaN }, { change: Infinity }, { change: 0 },
      { control: -1 }, { baseline: -1 }, { residual: 0 }, { control: '3' },
      { residual_direction: 'up', residual_rank: 8193 }, { residual_direction: 'down' }, { residual_rank: 1 }, { residual_direction: 'up', residual_rank: -1 },
    ]) expect(() => update(patch)).toThrow();
    expect(update({ expression: -1, change: -4, residual: -4.2 }).rows[0].expression).toBe(-1);
    expect(update({ change: Math.fround(valid.rows[0].change) }).rows).toHaveLength(valid.rows.length);
  });
});

test('all result exports derive signed quantities from authoritative expression levels', () => {
  const input = model();
  Object.assign(input.rows[0], {
    control: 10, baseline: 9, expression: 10, change: 5e-7, residual: 1.0000005,
    residual_direction: 'up', residual_rank: 1,
  });
  const expected = { ...input.rows[0], change: 0, residual: 1 };
  expect(validateResult(input).rows[0]).toEqual(expected);
  expect(parseResultJSON(JSON.stringify(input)).rows[0]).toEqual(expected);
  expect(JSON.parse(resultJSON(input)).rows[0]).toEqual(expected);
  expect(csvFor(input).split('\n')[1]).toStartWith('"TEST_0","10","9","10","1","0","up","1"');
  expect(input.rows[0].change).toBe(5e-7);
});
