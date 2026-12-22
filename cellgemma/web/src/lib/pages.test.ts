import { expect, test } from 'bun:test';
import { currentPath, fileLink, pages } from './pages';
import { releaseLink } from './release';

test('normal URLs and single-file routes address the same views', () => {
  for (const { path } of pages) {
    expect(currentPath({ protocol: 'https:', pathname: path, hash: '' })).toBe(path);
    expect(currentPath({ protocol: 'https:', pathname: path + 'index.html', hash: '' })).toBe(path);
    expect(currentPath({ protocol: 'file:', pathname: '/offline/study.html', hash: fileLink(path) })).toBe(path);
  }
  expect(currentPath({ protocol: 'file:', pathname: '/offline/study.html', hash: '' })).toBe('/study/');
  expect(currentPath({ protocol: 'https:', pathname: '/unknown', hash: '' })).toBe('/404/');
});

test('public setup never advertises a partial, credentialed or preview package', () => {
  const sha = 'a'.repeat(64);
  expect(releaseLink('', '', false).url).toBe('');
  for (const url of ['/downloads/app-preview.dmg', '/downloads/../other.dmg', 'https://example.org/app.dmg?private=1',
    'https://name@example.org/app.dmg', 'http://example.org/app.dmg', 'file:///test.dmg', 'https://example.org/test.zip']) {
    expect(() => releaseLink(url, sha, true)).toThrow();
  }
  expect(() => releaseLink('/downloads/app.dmg', sha, false)).toThrow();
  expect(() => releaseLink('/downloads/app.dmg', '', true)).toThrow();
  expect(releaseLink('/downloads/app.dmg', sha, true).sha256).toBe(sha);
});
