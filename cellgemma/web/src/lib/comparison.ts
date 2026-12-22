import { validateResult } from './results';
import type { Expression, Result } from './types';

export type Pair = { gene: string; selected: number; reference: number; difference: number };
export type ComparisonMeasure = 'change' | 'residual';
export type Comparison = {
  source: 'run' | 'observed';
  measure: ComparisonMeasure;
  pairs: Pair[];
  correlation: number | null;
};

const minimumPairs = 10;

// Correlation is descriptive only. Decline small, constant or numerically
// near-constant vectors, including nonzero floating point noise.
function pearson(pairs: Pair[]) {
  if (pairs.length < minimumPairs) return null;
  const { selected: x0, reference: y0 } = pairs[0];
  let sx = 0, sy = 0, rawXX = 0, rawYY = 0;
  for (const { selected: x, reference: y } of pairs) {
    // Center relative to a sample before summing to keep constants exact.
    sx += x - x0; sy += y - y0;
    rawXX += x * x; rawYY += y * y;
  }
  const mx = x0 + sx / pairs.length, my = y0 + sy / pairs.length;
  let xx = 0, yy = 0, xy = 0;
  for (const { selected: x, reference: y } of pairs) {
    const dx = x - mx, dy = y - my;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
  }
  const normX = Math.sqrt(xx), normY = Math.sqrt(yy);
  if (normX <= 1e-12 * Math.max(1, Math.sqrt(rawXX)) ||
      normY <= 1e-12 * Math.max(1, Math.sqrt(rawYY))) return null;
  const r = xy / (normX * normY);
  return Number.isFinite(r) ? Math.min(1, Math.max(-1, r)) : null;
}

function assemble(source: Comparison['source'], result: Result, reference: Map<string, number>, measure: ComparisonMeasure): Comparison {
  if (result.rows.length !== reference.size) throw new Error('Both files must include exactly the same genes.');
  const pairs = result.rows.map(row => {
    const gene = row.gene, selected = row[measure];
    const value = reference.get(gene);
    if (value === undefined) throw new Error('Both files must include exactly the same genes.');
    return { gene, selected, reference: value, difference: selected - value };
  });
  return { source, measure, pairs, correlation: result.mode === 'model' ? pearson(pairs) : null };
}

export function compareRuns(input: Result, otherRun: Result, measure: ComparisonMeasure = 'change'): Comparison {
  const selected = validateResult(input);
  const reference = validateResult(otherRun);
  if (selected.truncated || reference.truncated) throw new Error('Choose complete results. Partial predictions cannot be compared.');
  if (selected.mode !== reference.mode) throw new Error('Synthetic and model results cannot be compared.');
  if (selected.dataset !== reference.dataset || selected.kind !== reference.kind) {
    throw new Error('Choose a run with the same perturbation type and decoder.');
  }
  if (selected.units !== reference.units) throw new Error('Choose a run with the same expression units.');
  if (selected.control_fingerprint !== reference.control_fingerprint) throw new Error('The control fingerprints differ.');
  const byGene = new Map(reference.rows.map(row => [row.gene, row]));
  for (const row of selected.rows) {
    const other = byGene.get(row.gene);
    if (!other) throw new Error('Both files must include exactly the same genes.');
    if (row.control !== other.control) throw new Error('Control expression differs between these runs.');
    if (row.baseline !== other.baseline) throw new Error('Mean baseline expression differs between these runs.');
  }
  return assemble('run', selected, new Map(reference.rows.map(row => [row.gene, row[measure]])), measure);
}

export function compareObserved(input: Result, observed: Expression, confirmed: boolean, measure: ComparisonMeasure = 'change'): Comparison {
  const selected = validateResult(input);
  if (selected.mode !== 'model' || selected.truncated) throw new Error('Observed data require a complete model prediction.');
  if (!confirmed) throw new Error('Confirm the assay, treatment, control and normalized log1p units first.');
  if (observed.genes.length !== observed.expression.length || observed.genes.length !== selected.rows.length) {
    throw new Error('The observed file must include exactly the same genes.');
  }
  const levels = new Map(selected.rows.map(row => [row.gene, measure === 'change' ? row.control : row.baseline]));
  const changes = new Map<string, number>();
  for (const [i, gene] of observed.genes.entries()) {
    const level = levels.get(gene);
    const measurement = observed.expression[i];
    if (level === undefined || changes.has(gene)) throw new Error('Provide exactly one observation for each prediction gene.');
    if (!Number.isFinite(measurement) || measurement < 0 || measurement > 100) {
      throw new Error('Use finite normalized log1p measurements from 0 to 100.');
    }
    changes.set(gene, measurement - level);
  }
  return assemble('observed', selected, changes, measure);
}

export function comparisonCSV(result: Result, comparison: Comparison) {
  const { measure } = comparison;
  const values = comparison.source === 'observed'
    ? `predicted_${measure},observed_${measure}` : `selected_${measure},reference_${measure}`;
  const units = result.mode === 'model' && measure === 'residual'
    ? 'difference in normalized log1p expression (expression − mean baseline)' : result.units;
  const difference = comparison.source === 'observed' ? 'predicted_minus_observed' : 'selected_minus_reference';
  const header = `gene,${values},${difference},mode,dataset,kind,units,reference_type,control_fingerprint,schema_version`;
  return [header, ...comparison.pairs.map(row => [
    row.gene, row.selected, row.reference, row.difference, result.mode, result.dataset, result.kind,
    units, comparison.source, result.control_fingerprint, result.schema_version,
  ].map(item => `"${String(item).replaceAll('"', '""')}"`).join(','))].join('\n');
}
