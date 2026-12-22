import { expressionRow, validateResult } from './results';
import type { Kind, Result, Scenario } from './types';

export const drugExample = 'Drug name: Panobinostat\nDrug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\nConcentration: 0.5 uM';

const examples = {
  drug: {
    A: [2.1, 1.6, 1.2, 0.7, -0.55, -0.9, -1.3, -1.8],
    B: [1.4, 1.9, -0.6, 0.3, -1.1, 0.5, -1.7, -0.8],
  },
  knockdown: {
    A: [1.4, -1.7, 0.6, -0.4, 1.1, -0.8, 1.9, -1.2],
    B: [1.1, -1.3, 1.6, -0.6, 0.15, 0.4, 1.3, -1.8],
  },
};

export function makeDemo(kind: Kind = 'drug', scenario: Scenario = 'A'): Result {
  return {
    schema_version: 2, mode: 'demo', dataset: 'synthetic', kind,
    control_fingerprint: 'demo:synthetic-v2',
    provenance: 'Hand-authored interface example. No model was run.',
    perturbation: `Example ${kind === 'drug' ? 'compound' : 'knockdown'} ${scenario}`,
    rows: examples[kind][scenario].map((change, i) =>
      expressionRow('GENE_' + String.fromCharCode(65 + i), 3, 3.2, Number((3 + change).toFixed(3)))),
    raw: '', truncated: false, units: 'arbitrary units',
    notice: 'Fictional values for exploring the interface. No model was run.',
  };
}

export function csvFor(input: Result) {
  const result = validateResult(input);
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const header = [
    'gene', 'control', 'baseline', 'predicted_expression', 'residual', 'change',
    'residual_direction', 'residual_rank', 'mode', 'dataset', 'kind', 'units',
    'truncated', 'control_fingerprint', 'schema_version',
  ];
  return [header.join(','), ...result.rows.map(r => [
    r.gene, r.control, r.baseline, r.expression, r.residual, r.change,
    r.residual_direction, r.residual_rank, result.mode, result.dataset, result.kind,
    result.units, result.truncated, result.control_fingerprint, result.schema_version,
  ].map(escape).join(','))].join('\n');
}

export function download(name: string, value: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
