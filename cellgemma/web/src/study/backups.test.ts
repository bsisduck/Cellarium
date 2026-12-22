import { expect, test } from 'bun:test';
import { trackBackups } from './useLibrary';

const edited = { unsaved: ['A', 'B'] };
const offered = trackBackups(edited, { type: 'offer', id: 'A' });

test('requesting or canceling an export does not dismiss the close warning', () => {
  expect(offered).toEqual({ unsaved: ['A', 'B'], pending: 'A' });
  const canceled = trackBackups(offered, { type: 'dismiss' });
  expect(canceled).toEqual(edited);
  expect(trackBackups(canceled, { type: 'confirm', id: 'A' })).toEqual(edited);
});

test('confirmation applies only to the project and revision just offered', () => {
  expect(trackBackups(offered, { type: 'confirm', id: 'B' })).toEqual(offered);
  expect(trackBackups(offered, { type: 'confirm', id: 'A' })).toEqual({ unsaved: ['B'] });
  const revised = trackBackups(offered, { type: 'edit', existing: ['A', 'B'], changed: 'A' });
  expect(revised.pending).toBeUndefined();
  expect(trackBackups(revised, { type: 'confirm', id: 'A' })).toEqual(edited);
  expect(trackBackups(offered, { type: 'edit', existing: ['B'] })).toEqual({ unsaved: ['B'] });
});

test('browser saving clears pending prompts and removing a browser copy restores the warning', () => {
  const saved = trackBackups(offered, { type: 'reset', unsaved: [] });
  expect(saved).toEqual({ unsaved: [] });
  expect(trackBackups(saved, { type: 'offer', id: 'A' })).toEqual(saved);
  const localOnly = trackBackups(saved, { type: 'reset', unsaved: ['A', 'B'] });
  expect(localOnly).toEqual(edited);
});
