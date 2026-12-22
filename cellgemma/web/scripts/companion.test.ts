import { expect, test } from 'bun:test';
import { companionArgs } from './companion';

test('pairing stays local unless one exact HTTPS origin is requested', () => {
  expect(companionArgs([])).toEqual([]);
  expect(companionArgs(['--origin', 'https://Study.example.org:443/'])).toEqual(['--origin', 'https://study.example.org']);
  expect(companionArgs(['--origin', 'https://study.example.org:8443'])).toEqual(['--origin', 'https://study.example.org:8443']);
  for (const host of ['*', 'null', 'http://example.org', 'https://*.example.org', 'https://user@example.org',
    'https://example.org/path', 'https://example.org?a', 'https://example.org#b', 'https://exam ple.org',
    'https://example.org:70000', 'https://example.org;whoami', 'https://a..org']) {
    expect(() => companionArgs(['--origin', host])).toThrow();
  }
  expect(() => companionArgs(['--origin', 'https://example.org', '--origin', 'https://x.org'])).toThrow();
  expect(() => companionArgs(['--port', '9999'])).toThrow();
});
