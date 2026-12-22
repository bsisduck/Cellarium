import type { Row } from './types';

export const metrics = {
  change: { label: 'Total change', formula: 'Predicted − control' },
  residual: { label: 'Residual', formula: 'Predicted − mean baseline' },
  baseline: { label: 'Baseline', formula: 'Expected expression after the mean shift' },
};

export type Metric = keyof typeof metrics;
export type Direction = 'all' | 'higher' | 'lower' | 'zero';

export function metricRows(rows: Row[], metric: Metric, search: string, direction: Direction) {
  const match = search.trim().toUpperCase();
  return rows.filter(row => row.gene.includes(match) && (metric === 'baseline' || direction === 'all' ||
    (direction === 'higher' ? row[metric] > 0 : direction === 'lower' ? row[metric] < 0 : row[metric] === 0)))
    .sort((a, b) => Math.abs(b[metric]) - Math.abs(a[metric]) || a.gene.localeCompare(b.gene, 'en'));
}

export function axisLimit(largest: number) {
  if (!(largest > 0)) return 1;
  const unit = 10 ** Math.floor(Math.log10(largest));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(n => unit * n).find(n => n >= largest) ?? largest;
}

export function numberText(value: number, signed = false, axis = false) {
  const abs = Math.abs(value);
  let digits = (abs > 0 && abs < 0.001) || abs >= 10000
    ? abs.toExponential(2)
    : abs.toFixed(3);
  if (axis && !digits.includes('e')) digits = String(Number(digits));
  return (value < 0 ? '−' : signed && value > 0 ? '+' : '') + digits;
}

export function directionClass(value: number) {
  return value > 0 ? 'ws-positive' : value < 0 ? 'ws-negative' : '';
}
