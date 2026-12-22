import { describe, test, expect } from 'bun:test';
import { csvFor, makeDemo } from './demo';
import { parseExpressionCSV } from './experiment';
describe('Scientific data boundaries', () => {
  test('demo exports remain unmistakably synthetic', () => { const csv = csvFor(makeDemo()); expect(csv).toContain('"demo"'); expect(csv).toContain('"synthetic"'); expect(csv).toContain('arbitrary units'); });
  test('CSV never silently accepts repeated genes or malformed values', () => {
    const csv = 'gene,expression\n' + Array.from({ length: 10 }, (_, i) => `G${i},1.5`).join('\n');
    expect(parseExpressionCSV(csv).genes).toHaveLength(10);
    expect(() => parseExpressionCSV(csv.replace('G9', 'G1'))).toThrow('duplicate');
    expect(() => parseExpressionCSV(csv.replace('G9,1.5', 'G9,NaN'))).toThrow('Invalid');
    expect(() => parseExpressionCSV(csv.replace('G9,1.5', 'G9,'))).toThrow('Invalid');
  });
});
