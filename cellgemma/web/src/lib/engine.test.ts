import { expect, test } from 'bun:test';
import { makeDemo } from './demo';
import { readState } from './engine';
import { MODEL_UNITS } from './results';
import type { EngineState } from './types';

const example = makeDemo();
const state: EngineState = {
  version: 2, model: 'ready',
  job: {
    id: 'test-job', status: 'done', action: 'predict', tokens: 10, message: 'Complete',
    result: {
      ...example, mode: 'model', dataset: 'tahoe', units: MODEL_UNITS,
      model_repo: 'test/fixture', seed: 42, tokens: 10, control_fingerprint: `sha256:${'0'.repeat(64)}`,
      rows: Array.from({ length: 10 }, (_, i) => ({ ...example.rows[0], gene: `GENE_${i}` })),
    },
  },
};

test('a completed job is checked once and its rows kept out of engine status', () => {
  const first = readState(state, '');
  expect(first.result?.rows).toHaveLength(10);
  expect(first.state.job?.result).toBeUndefined();
  expect(readState(first.state, state.job!.id).result).toBeUndefined();
  expect(readState(state, state.job!.id).result).toBeUndefined();
});

test('rejects invalid engine state, missing or synthetic predictions and corrupted bytes', () => {
  expect(() => readState({ ...state, version: 1 }, '')).toThrow('version');
  expect(() => readState({ ...state, free_bytes: -1 }, '')).toThrow('status');
  expect(() => readState({ ...state, job: { ...state.job!, result: undefined } }, '')).toThrow('version');
  expect(() => readState({ ...state, job: { ...state.job!, result: example } }, '')).toThrow('demo');
  expect(() => readState({ ...state, job: { ...state.job!, id: '' } }, '')).toThrow('job');
});
