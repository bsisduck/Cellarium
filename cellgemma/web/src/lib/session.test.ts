import { expect, test } from 'bun:test';
import { makeDemo } from './demo';
import { addRun, initialSession } from './session';

test('examples and imports do not silently displace the last local run', () => {
  let session = initialSession();
  session = addRun(session, makeDemo(), 'local');
  const local = session.active;
  for (let i = 0; i < 12; i++) session = addRun(session, makeDemo(), 'import');
  for (let i = 0; i < 12; i++) session = addRun(session, makeDemo('knockdown', 'B'), 'example');
  expect(session.runs.filter(run => run.source !== 'example')).toHaveLength(8);
  expect(session.runs.some(run => run.id === local)).toBe(true);
  expect(session.runs.filter(run => run.source === 'example')).toHaveLength(2);
  expect(session.runs.find(run => run.id === session.active)?.result.kind).toBe('knockdown');
});
