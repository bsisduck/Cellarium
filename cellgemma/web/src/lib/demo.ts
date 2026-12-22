import type { Result } from './types';
export const drugExample = 'Drug name: Panobinostat\nDrug SMILES: Cc1[nH]c2ccccc2c1CCNCc1ccc(/C=C/C(=O)NO)cc1\nConcentration: 0.5 uM';
export function makeDemo(kind = 'drug'): Result {
  const changes = kind === 'drug' ? [2.1, 1.6, 1.2, 0.7, -0.55, -0.9, -1.3, -1.8] : [1.4, -1.7, 0.6, -0.4, 1.1, -0.8, 1.9, -1.2];
  return { mode: 'demo', dataset: 'synthetic', provenance: 'Hand-authored interface example. No model was run.', perturbation: 'Example compound',
    rows: changes.map((change, i) => ({ gene: `GENE_${String.fromCharCode(65 + i)}`, control: 3, baseline: 3.2, expression: 3 + change, change, residual_direction: change > 0 ? 'up' : 'down', residual_rank: i + 1 })),
    raw: '', truncated: false, units: 'Illustrative change · arbitrary units', notice: 'Fictional values for exploring the interface. These are not biological predictions.' };
}
export function parseExpressionCSV(text: string) {
  const lines = text.trim().split(/\r?\n/);
  if (lines[0]?.trim().toLowerCase() !== 'gene,expression') throw new Error('Use exactly two CSV columns: gene,expression. Values must already be normalized and log1p transformed.');
  if (lines.length < 11 || lines.length > 30001) throw new Error('Include between 10 and 30,000 gene rows.');
  const genes: string[] = [], expression: number[] = [];
  const seen = new Set<string>();
  for (const [i, line] of lines.slice(1).entries()) {
    const fields = line.split(',');
    const gene = fields[0]?.trim().toUpperCase();
    const value = Number(fields[1]);
    if (fields.length !== 2 || !gene || !/^[A-Z0-9][A-Z0-9_.-]{0,39}$/.test(gene) || !fields[1].trim() || !Number.isFinite(value) || value < 0 || value > 100 || seen.has(gene)) throw new Error(`Invalid or duplicate gene/value on row ${i + 2}. Use unique gene symbols and normalized values from 0 to 100.`);
    seen.add(gene); genes.push(gene); expression.push(value);
  }
  return { genes, expression };
}
export function csvFor(result: Result) {
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const header = ['gene', 'control', 'baseline', 'predicted_expression', 'change', 'residual_direction', 'residual_rank', 'mode', 'dataset', 'units', 'truncated'];
  return [header.join(','), ...result.rows.map(r => [r.gene, r.control, r.baseline, r.expression, r.change, r.residual_direction, r.residual_rank, result.mode, result.dataset, result.units, result.truncated].map(escape).join(','))].join('\n');
}
export function download(name: string, value: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
