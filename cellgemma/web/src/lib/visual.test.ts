import { expect, test } from 'bun:test';
import { makeDemo } from './demo';
import { axisLimit, metricRows, numberText } from './visual';

test('gene order follows the selected numeric measure without changing export order', () => {
  const { rows } = makeDemo();
  const order = rows.map(row => row.gene);
  expect(metricRows(rows, 'change', '', 'all').slice(0, 3).map(row => row.gene))
    .toEqual(['GENE_A', 'GENE_H', 'GENE_B']);
  expect(metricRows(rows, 'residual', '', 'all')[0].gene).toBe('GENE_H');
  expect(metricRows(rows, 'baseline', '', 'all').map(row => row.gene)).toEqual(order);
  expect(metricRows(rows, 'change', 'gene_a', 'lower')).toHaveLength(0);
  expect(metricRows(rows, 'residual', ' gene_a ', 'higher')).toHaveLength(1);
  expect(rows.map(row => row.gene)).toEqual(order);
});

test('direction is computed independently for total and residual, with zero preserved', () => {
  const row = { ...makeDemo().rows[0], expression: 3.1, change: 0.1, residual: -0.1 };
  expect(metricRows([row], 'residual', '', 'lower')).toHaveLength(1);
  expect(metricRows([row], 'change', '', 'lower')).toHaveLength(0);
  const mean = { ...row, expression: 3.2, residual: 0, change: 0.2 };
  expect(metricRows([mean], 'residual', '', 'zero')).toHaveLength(1);
  expect(metricRows([mean], 'residual', '', 'higher')).toHaveLength(0);
  expect(numberText(0, true)).toBe('0.000');
  expect(numberText(-0.0000007, true)).toBe('−7.00e-7');
  expect(axisLimit(0)).toBeGreaterThan(0);
  expect(axisLimit(2.1)).toBe(2.5);
});
