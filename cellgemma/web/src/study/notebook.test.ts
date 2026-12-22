import { describe, expect, test } from 'bun:test';
import { makeDemo } from '../lib/demo';
import { MODEL_UNITS } from '../lib/results';
import {
  attachResult, exportProject, findNotes, importProject, limits, newProject, openLibrary, startProject,
  previewCapture, STORAGE_KEY, unusedName, updateLibrary,
} from './notebook';

function mockModelRun() {
  const mock = makeDemo();
  return {
    ...mock, mode: 'model' as const, dataset: 'tahoe', units: MODEL_UNITS, truncated: true,
    model_repo: 'test/fixture', seed: 42, tokens: 10, control_fingerprint: 'sha256:' + 'a'.repeat(64),
    provenance: 'Synthetic unit test', raw: 'private raw response',
    rows: Array.from({ length: 10 }, (_, i) => ({ ...mock.rows[i % 8], gene: 'TEST_' + i })),
  };
}

describe('Project backups', () => {
  test('round trips notes and sources without internal IDs or unknown input fields', () => {
    const input = JSON.parse(exportProject(startProject()));
    Object.assign(input.project.notes[0], { token: 'discard', id: 'foreign-id' });
    Object.assign(input.project.notes[0].snapshot.rows[0], { raw: 'discard', change: 100 });
    const first = importProject(JSON.stringify(input));
    const second = importProject(exportProject(first));
    expect(first.notes[0].id).not.toBe(second.notes[0].id);
    expect(exportProject(second)).toBe(exportProject(startProject()));
    expect(exportProject(second)).not.toContain('discard');
    expect(second.notes[0].snapshot?.mode).toBe('demo');
    expect(findNotes(second, 'gEnE_a')).toHaveLength(1);
    expect(findNotes(second, 'EXAMPLE COMPOUND')).toHaveLength(1);
    expect(findNotes(second, '   ')).toHaveLength(3);
    expect(unusedName(first.name, [first])).toBe('Example study (2)');
    expect(newProject(' Article ').name).toBe('Article');
  });
  test('rejects invalid projects before adding any note', () => {
    const input = JSON.parse(exportProject(startProject()));
    const project = input.project, note = project.notes[0], snapshot = note.snapshot;
    for (const raw of ['{broken', 'null', '[]', '{}', JSON.stringify({ ...input, version: 3 })]) {
      expect(() => importProject(raw)).toThrow();
    }
    const testProject = (change: object) => () => importProject(JSON.stringify({ ...input, project: { ...project, ...change } }));
    for (const change of [{ name: '' }, { notes: [] }, { notes: [null] }, { notes: Array(61).fill(note) }]) {
      expect(testProject(change)).toThrow();
    }
    for (const patch of [{ body: false }, { body: 'x'.repeat(limits.body + 1) }, { title: {} }, { sources: null }]) {
      expect(testProject({ notes: [{ ...note, ...patch }] })).toThrow();
    }
    for (const patch of [
      { mode: 'model' }, { dataset: 'tahoe' }, { kind: 'other' }, { count: 0 }, { truncated: 1 }, { units: 'counts' },
      { rows: Array(5).fill(snapshot.rows[0]) }, { rows: [{ ...snapshot.rows[0], control: null }], count: 1 },
    ]) expect(testProject({ notes: [{ ...note, snapshot: { ...snapshot, ...patch } }] })).toThrow('snapshot');
  });
  test('attaches validated snippets and rejects tampered calculations', () => {
    for (const run of [makeDemo(), mockModelRun()]) {
      const reading = attachResult(JSON.stringify(run));
      expect(reading.rows).toHaveLength(5);
      expect(reading.truncated).toBe(run.truncated);
      expect(reading.mode).toBe(run.mode);
      expect('change' in reading.rows[0]).toBeFalse();
      expect(JSON.stringify(reading)).not.toContain('raw');
      expect(JSON.stringify(reading)).not.toContain('fingerprint');
      const invalid = { ...run, rows: [{ ...run.rows[0], residual: 42 }, ...run.rows.slice(1)] };
      expect(() => attachResult(JSON.stringify(invalid))).toThrow('Inconsistent');
    }
  });
  test('keeps a selected gene even when it falls outside the five largest changes', () => {
    const result = { ...makeDemo(), raw: 'private raw', provenance: 'private source', perturbation: 'private treatment' };
    const ordinary = attachResult(JSON.stringify(result));
    const selected = result.rows.find(row => !ordinary.rows.some(r => r.gene === row.gene))!;
    const preview = previewCapture(result, selected.gene);
    expect(preview.title).toContain('Synthetic example');
    expect(preview.snapshot.selection).toBe('single');
    expect(preview.snapshot.rows).toHaveLength(1);
    expect(preview.snapshot.rows[0].gene).toBe(selected.gene);
    expect(preview.body).toContain('Mean baseline');
    expect(preview.body).toContain('Residual');
    expect(preview.body).toContain('Total change');
    const project = newProject('One gene');
    project.notes[0] = { ...project.notes[0], ...preview };
    const text = exportProject(project);
    expect(text).not.toContain('private');
    expect(text).not.toContain('fingerprint');
    expect(text).not.toContain(ordinary.rows[0].gene);
    expect(importProject(text).notes[0].snapshot).toEqual(preview.snapshot);
    const altered = JSON.parse(text);
    altered.project.notes[0].snapshot.rows.push(ordinary.rows[0]);
    expect(() => importProject(JSON.stringify(altered))).toThrow('snapshot');
    expect(() => previewCapture(result, 'ABSENT')).toThrow('missing');
    const modified = { ...selected, change: 1000 };
    const rows = result.rows.map(row => row.gene === selected.gene ? modified : row);
    expect(() => previewCapture({ ...result, rows }, modified.gene)).toThrow('Inconsistent');
  });
  test('flags partial model output and retains no raw response or model identifiers', () => {
    const result = mockModelRun();
    const preview = previewCapture(result, result.rows[0].gene);
    expect(preview.title).toContain('Unverified model output (partial)');
    expect(preview.snapshot.truncated).toBeTrue();
    expect(preview.sources).toContain('normalized log1p');
    expect(JSON.stringify(preview)).not.toContain(result.raw);
    expect(JSON.stringify(preview)).not.toContain(result.control_fingerprint);
    expect(JSON.stringify(preview)).not.toContain(result.model_repo);
  });
  test('reads native project notes without splitting Unicode or carrying full run records', () => {
    const notes = 'x'.repeat(limits.body - 1) + '𐐷' + 'y'.repeat(limits.body + 2);
    const input = { format: 'cellarium-project', version: 1, title: 'Mac project', notes, runs: [mockModelRun()] };
    const project = importProject(JSON.stringify(input));
    expect(project.name).toBe(input.title);
    expect(project.notes).toHaveLength(4);
    expect(project.notes[1].body).toStartWith('𐐷');
    expect(project.notes.map(note => note.body).join('')).toBe(notes);
    expect(project.notes.at(-1)?.snapshot?.truncated).toBeTrue();
    expect(exportProject(project)).not.toContain('private raw');
    expect(importProject(JSON.stringify({ ...input, runs: [], notes: '' })).notes).toHaveLength(1);
    for (const change of [{ title: ' ' }, { notes: [] }, { runs: [makeDemo()] }, { runs: Array(9).fill(mockModelRun()) }]) {
      expect(() => importProject(JSON.stringify({ ...input, ...change }))).toThrow();
    }
  });
});

test('browser copy needs explicit storage, detects another tab and preserves data when full', () => {
  let stored: string | null = null, isFull = false;
  const store = {
    getItem: (key: string) => key === STORAGE_KEY ? stored : null,
    setItem: (key: string, value: string) => {
      if (isFull) throw new Error('storage full');
      if (key === STORAGE_KEY) stored = value;
    },
    removeItem: (key: string) => { if (key === STORAGE_KEY) stored = null; },
  };
  const projects = [startProject(), newProject('Second')];
  expect(openLibrary(store)).toBeNull();
  const raw = updateLibrary(store, null, projects)!;
  const loaded = openLibrary(store)!;
  expect(loaded.raw).toBe(raw);
  expect(loaded.projects.map(exportProject)).toEqual(projects.map(exportProject));
  expect(() => updateLibrary(store, null, projects)).toThrow('another tab');
  expect(() => updateLibrary(store, null, null)).toThrow('another tab');
  isFull = true;
  expect(() => updateLibrary(store, raw, [startProject()])).toThrow('full');
  expect(store.getItem(STORAGE_KEY)).toBe(raw);
  expect(updateLibrary(store, raw, null)).toBeNull();
  expect(openLibrary(store)).toBeNull();
  stored = '{';
  expect(() => openLibrary(store)).toThrow();
});
