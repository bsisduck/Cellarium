import { describe, expect, test } from 'bun:test';
import { buildPrediction, datasetFor, parseExpressionCSV, type Inputs } from './experiment';

const lines = Array.from({ length: 10 }, (_, i) => `GENE_${i},1.5`);
const csv = ['gene,expression', ...lines].join('\n');
const inputs: Inputs = {
  source: 'sample', kind: 'drug', cell: 7, text: 'Example compound', gene: 'gene-a',
  custom: parseExpressionCSV(csv), maxTokens: 512, temperature: 0.7, seed: 42,
};

describe('Experiment selection', () => {
  for (const kind of ['drug', 'knockdown'] as const) {
    for (const source of ['sample', 'custom'] as const) {
      test(`${kind} on ${source} sends one decoder and only its relevant controls`, () => {
        const payload = buildPrediction({ ...inputs, kind, source });
        expect(payload.kind).toBe(kind);
        expect(payload.dataset).toBe(datasetFor(kind));
        if (kind === 'drug') {
          expect(payload.dataset).toBe('tahoe');
          expect(payload.perturbation).toBe(inputs.text);
          expect(Object.hasOwn(payload, 'knockdown_gene')).toBe(false);
        } else {
          expect(payload.dataset).toBe('k562');
          expect(payload.perturbation).toBe('');
          expect(payload.knockdown_gene).toBe('GENE-A');
        }
        if (source === 'custom') {
          expect(payload.cell_index).toBe(0);
          expect(payload.genes).toEqual(inputs.custom!.genes);
          expect(payload.expression).toEqual(inputs.custom!.expression);
        } else {
          expect(payload.cell_index).toBe(7);
          expect(Object.hasOwn(payload, 'genes')).toBe(false);
          expect(Object.hasOwn(payload, 'expression')).toBe(false);
        }
      });
    }
  }

  test('incomplete controls, wrong treatment and stale settings fail before submission', () => {
    for (const patch of [
      { source: 'custom', custom: null }, { cell: 100 }, { cell: 0.5 }, { seed: -1 }, { seed: NaN },
      { maxTokens: 31 }, { maxTokens: 8193 }, { temperature: 2.1 }, { temperature: NaN },
      { text: ' ' }, { text: '<bos>' }, { text: 'Target: ' }, { text: 'x'.repeat(4001) },
      { kind: 'knockdown', gene: '-ABC' }, { kind: 'knockdown', gene: '' }, { kind: 'knockdown', gene: 'TWO GENES' },
      { kind: 'knockdown', gene: 'x'.repeat(31) },
    ] as const) {
      expect(() => buildPrediction({ ...inputs, ...patch })).toThrow();
    }
  });
});

describe('Expression CSV', () => {
  test('accepts a UTF-8 BOM, CRLF, quoted fields and decimal exponents', () => {
    const data = parseExpressionCSV(['\uFEFF"Gene", "Expression"', '"gene_0", "1.5e+0"', ...lines.slice(1)].join('\r\n'));
    expect(data).toEqual(inputs.custom!);
    expect(parseExpressionCSV(csv.replace('GENE_1', '\nGENE_1'))).toEqual(inputs.custom!);
  });
  test('rejects invalid numbers, unsupported records and duplicate symbols before rendering', () => {
    for (const row of ['a,', 'a,0xF', 'a,NaN', 'a,-1', 'a,101', 'a,1e500', 'a,1,1', ',0', '-a,1', '=b,2',
      'gene_1,1', '"gene_1",1', 'a,"2', 'a,2"', 'A'.repeat(41) + ',1', 'ß,2']) {
      expect(() => parseExpressionCSV(csv.replace(lines[0], row))).toThrow();
    }
    expect(() => parseExpressionCSV(csv.replace('gene,expression', 'gene,change'))).toThrow('header');
    expect(() => parseExpressionCSV(csv.replace(lines[0] + '\n', ''))).toThrow('10');
    expect(() => parseExpressionCSV('a'.repeat(2_000_001))).toThrow('2 MB');
  });
});

test('the CSV reader accepts exactly 30,000 genes and rejects one additional record', () => {
  const maximum = 'gene,expression\n' + Array.from({ length: 30_000 }, (_, i) => `TEST_${i},1.5`).join('\n');
  expect(parseExpressionCSV(maximum).genes).toHaveLength(30_000);
  expect(() => parseExpressionCSV(maximum + '\nEXTRA,1.5')).toThrow('30,000');
});
