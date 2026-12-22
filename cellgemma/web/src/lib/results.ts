import { datasetFor, symbolPattern } from './experiment';
import type { Result, Row } from './types';

export const MODEL_UNITS = 'difference in normalized log1p expression (prediction − control)';
export const MAX_RESULT_BYTES = 16_000_000;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function limitedText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && !!value.trim() && new TextEncoder().encode(value).length <= limit;
}

function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(Math.fround(value));
}

function consistent(value: number, expected: number) {
  return Math.abs(value - expected) <= 1e-6 * Math.max(1, Math.abs(expected));
}

// The exported differences are redundant. Tolerate serialization noise on
// import, then derive every displayed and scored difference from the levels.
export function expressionRow(gene: string, control: number, baseline: number, expression: number): Row {
  return { gene, control, baseline, expression, residual: expression - baseline, change: expression - control };
}

function validateRow(row: unknown, seen: Set<string>, index: number): Row {
  if (!record(row)) throw new Error(`Invalid result row ${index + 1}.`);
  const { gene, control, baseline, expression, residual, change, residual_direction, residual_rank } = row;
  if (typeof gene !== 'string' || !symbolPattern.test(gene) || seen.has(gene)) {
    throw new Error(`Invalid or duplicate gene on result row ${index + 1}.`);
  }
  seen.add(gene);
  // Preserve out-of-range decoder estimates. They need a warning, not clipping.
  if (!numeric(control) || control < 0 || control > 100 || !numeric(baseline) || baseline < 0 ||
      !numeric(expression) || !numeric(residual) || !numeric(change)) {
    throw new Error(`Invalid expression values on result row ${index + 1}.`);
  }
  const clean = expressionRow(gene, control, baseline, expression);
  if (!consistent(change, clean.change) || !consistent(residual, clean.residual)) {
    throw new Error(`Inconsistent residual or total change on result row ${index + 1}.`);
  }
  if (residual_direction != null || residual_rank != null) {
    if ((residual_direction !== 'up' && residual_direction !== 'down') ||
        !numeric(residual_rank) || !Number.isSafeInteger(residual_rank) || residual_rank < 1 || residual_rank > 8192) {
      throw new Error(`Invalid residual rank on result row ${index + 1}.`);
    }
    clean.residual_direction = residual_direction;
    clean.residual_rank = residual_rank;
  }
  return clean;
}

// The same boundary applies to engine responses, imported runs and notebook
// attachments. Copy only recognized fields so re-export cannot leak extra keys.
export function validateResult(value: unknown): Result {
  if (!record(value) || value.schema_version !== 2) throw new Error('Choose a Cellarium version 2 result JSON file.');
  const { mode, kind, dataset, control_fingerprint, provenance, perturbation, notice, raw, units, truncated, rows } = value;
  if ((mode !== 'demo' && mode !== 'model') || (kind !== 'drug' && kind !== 'knockdown') ||
      (dataset !== 'synthetic' && dataset !== 'tahoe' && dataset !== 'k562') ||
      dataset !== (mode === 'demo' ? 'synthetic' : datasetFor(kind))) {
    throw new Error('The saved mode, perturbation type and decoder do not match.');
  }
  if (typeof control_fingerprint !== 'string' || (mode === 'model'
    ? !/^sha256:[a-f0-9]{64}$/.test(control_fingerprint)
    : control_fingerprint !== 'demo:synthetic-v2')) {
    throw new Error('Invalid control fingerprint.');
  }
  if (units !== (mode === 'model' ? MODEL_UNITS : 'arbitrary units') || typeof units !== 'string') {
    throw new Error('Unexpected units for this result.');
  }
  if (!limitedText(provenance, 100_000) || !limitedText(perturbation, 100_000) ||
      (notice !== undefined && typeof notice !== 'string') || (raw !== undefined && typeof raw !== 'string') ||
      typeof truncated !== 'boolean') {
    throw new Error('Missing result provenance, treatment or output details.');
  }
  if (!Array.isArray(rows) || (mode === 'demo' ? rows.length !== 8 : rows.length < 10 || rows.length > 30000)) {
    throw new Error('The result has an invalid number of genes.');
  }
  const seen = new Set<string>();
  const result: Result = {
    schema_version: 2, mode, kind, dataset, control_fingerprint, provenance, perturbation,
    notice: notice ?? (mode === 'demo' ? 'Fictional interface example.' : 'Unverified research prediction.'),
    raw: raw ?? '', units, truncated, rows: rows.map((row, i) => validateRow(row, seen, i)),
  };
  if (mode === 'model') {
    if (!limitedText(value.model_repo, 512)) throw new Error('Missing or invalid model source.');
    if (value.seed === undefined || value.tokens === undefined) throw new Error('Missing generation seed or token count.');
    result.model_repo = value.model_repo;
    if (value.model_revision !== undefined) {
      if (typeof value.model_revision !== 'string' && value.model_revision !== null) throw new Error('Invalid model revision.');
      result.model_revision = value.model_revision;
    }
    for (const [name, min, max] of [
      ['seconds', 0, Number.MAX_SAFE_INTEGER], ['tokens', 0, 8192], ['max_tokens', 32, 8192],
      ['temperature', 0, 2], ['seed', 0, 2147483647],
    ] as const) {
      const field = value[name];
      if (field === undefined) continue;
      if (!numeric(field) || field < min || field > max ||
          (name !== 'seconds' && name !== 'temperature' && !Number.isInteger(field))) {
        throw new Error(`Invalid ${name} in generation metadata.`);
      }
      result[name] = field;
    }
  }
  return result;
}

export function parseResultJSON(text: string): Result {
  if (new TextEncoder().encode(text).length > MAX_RESULT_BYTES) throw new Error('Result JSON exceeds 16 MB.');
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { throw new Error('Could not read the file as JSON. Choose a Cellarium result export.'); }
  return validateResult(value);
}

export function resultJSON(result: Result) {
  return JSON.stringify(validateResult(result));
}
