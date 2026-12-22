import type { Dataset, Expression, Kind, Prediction } from './types';

export const symbolPattern = /^[A-Z0-9][A-Z0-9_.-]{0,39}$/;
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const maxInputBytes = 2_000_000;
const decoders = { drug: 'tahoe', knockdown: 'k562' } as const;

export function datasetFor(kind: Kind): Dataset {
  return decoders[kind];
}

// Preserve non-ASCII input so validation can reject it instead of silently
// translating, for example, one non-ASCII letter into two ASCII symbols.
export function uppercaseSymbol(symbol: string) {
  return symbol.replace(/[a-z]/g, letter => letter.toUpperCase());
}

// Commas, embedded quotes and newlines are not legal in either of these fields.
function columns(record: string) {
  return record.split(',').map(cell => cell.trim().replace(/^"([^"]*)"$/, '$1').trim());
}

export function parseExpressionCSV(text: string): Expression {
  if (new TextEncoder().encode(text).length > maxInputBytes) throw new Error('CSV exceeds 2 MB.');
  const lines = text.split(/\r?\n/);
  const first = lines.findIndex(line => line.trim());
  const header = columns(lines[first] ?? '');
  if (header.length !== 2 || header[0].toLowerCase() !== 'gene' || header[1].toLowerCase() !== 'expression') {
    throw new Error('Use exactly two CSV columns with the header gene,expression.');
  }
  const genes: string[] = [], expression: number[] = [];
  const seen = new Set<string>();
  for (let i = first + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    if (genes.length >= 30000) throw new Error('Include between 10 and 30,000 gene rows.');
    const fields = columns(lines[i]);
    const gene = uppercaseSymbol(fields[0]);
    const value = Number(fields[1]);
    if (fields.length !== 2 || !symbolPattern.test(gene) || !decimal.test(fields[1]) ||
        !Number.isFinite(value) || value < 0 || value > 100 || seen.has(gene)) {
      throw new Error(`Invalid or duplicate gene/value on row ${i + 1}. Use unique gene symbols and normalized values from 0 to 100.`);
    }
    seen.add(gene);
    genes.push(gene);
    expression.push(value);
  }
  if (genes.length < 10) throw new Error('Include between 10 and 30,000 gene rows.');
  return { genes, expression };
}

export async function readExpression(file: File) {
  if (file.size > maxInputBytes) throw new Error('CSV exceeds 2 MB.');
  return parseExpressionCSV(await file.text());
}

export type Inputs = {
  kind: Kind;
  source: 'custom' | 'sample';
  custom: Expression | null;
  cell: number;
  text: string;
  gene: string;
  maxTokens: number;
  seed: number;
  temperature: number;
};

function isIntegerIn(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Both tabs construct the same discriminated request. The decoder is never
// independent state and irrelevant treatment fields never leave the form.
export function buildPrediction(inputs: Inputs): Prediction {
  const { kind, source, cell, custom, maxTokens, seed, temperature } = inputs;
  if (source === 'custom' && !custom) throw new Error('Choose a gene expression CSV first.');
  if (source === 'sample' && !isIntegerIn(cell, 0, 99)) throw new Error('Choose a control cell from 0 to 99.');
  if (!isIntegerIn(maxTokens, 32, 8192) || !isIntegerIn(seed, 0, 2147483647) ||
      !Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    throw new Error('Check the token limit, seed and temperature in generation settings.');
  }
  const common = {
    cell_index: source === 'sample' ? cell : 0,
    max_tokens: maxTokens, seed, temperature,
  };
  let prediction: Prediction;
  if (kind === 'drug') {
    const text = inputs.text.trim();
    if (!text || text.length > 4000) throw new Error('Describe the treatment in 1 to 4,000 characters.');
    if (['<|', '<bos>', '<turn|>', 'Source:', 'Target:', 'Mean Global prediction:'].some(token => text.includes(token))) {
      throw new Error('Remove model control tokens and prompt labels from the description.');
    }
    prediction = { ...common, kind, dataset: decoders[kind], perturbation: text };
  } else {
    const gene = uppercaseSymbol(inputs.gene.trim());
    if (!/^[A-Z0-9][A-Z0-9.-]{0,29}$/.test(gene)) throw new Error('Enter one knockdown gene using letters, numbers, periods or hyphens.');
    prediction = { ...common, kind, dataset: decoders[kind], perturbation: '', knockdown_gene: gene };
  }
  if (source === 'custom' && custom) {
    prediction = { ...prediction, genes: custom.genes, expression: custom.expression };
  }
  if (new TextEncoder().encode(JSON.stringify(prediction)).length > maxInputBytes) {
    throw new Error('The prepared request exceeds the engine’s 2 MB limit.');
  }
  return prediction;
}
