import { describe, test, expect } from 'bun:test';
import { csvFor, makeDemo, parseExpressionCSV } from './demo';
import { parseConsent } from './consent';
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
test('consent expires and invalid records cannot enable tracking', () => {
  expect(parseConsent('{bad')).toBeNull();
  expect(parseConsent(JSON.stringify({ version: 1, necessary: true, expires: 5, updated: 1, preferences: true, statistics: true, marketing: true }), 6)).toBeNull();
  expect(parseConsent(JSON.stringify({ version: 1, necessary: true, expires: 10, updated: 1, preferences: false, statistics: 'true', marketing: false }), 6)).toBeNull();
});
