import { isStandalone } from './pages';
import { validateResult } from './results';
import type { EngineState, Result } from './types';

const endpoint = 'http://127.0.0.1:8767';
const storageKey = 'cellarium-engine-key';
export type EngineAction = '/load' | '/unload' | '/cancel' | '/predict';

export function savedKey() {
  try {
    if (isStandalone()) return '';
    const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    // Prior releases stored a plain string without an explicit opt-in.
    if (value?.version === 2 && typeof value.key === 'string') return value.key as string;
  } catch { /* Storage is optional. */ }
  return '';
}

export function storeKey(key?: string) {
  try {
    if (key) sessionStorage.setItem(storageKey, JSON.stringify({ version: 2, key }));
    else sessionStorage.removeItem(storageKey);
  } catch { /* A blocked storage API leaves this connection in memory only. */ }
}

export async function engineRequest(
  key: string, path: EngineAction | '/state', body?: unknown, received?: string, signal?: AbortSignal,
) {
  if (isStandalone()) throw new Error('Open the local web app to pair the engine.');
  if (!key.trim()) throw new Error('Pair with the local engine first.');
  const url = new URL(path, endpoint);
  if (path === '/state' && received) url.searchParams.set('received', received);
  const timeout = AbortSignal.timeout(6000);
  const response = await fetch(url, {
    method: path === '/state' ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : 'Check the input format and settings.');
  }
  return data;
}

function isByteCount(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function readState(value: EngineState, received: string): { state: EngineState; result?: Result } {
  if (value?.version !== 2) throw new Error('Use the version 2 Cellarium engine. Restart the companion after upgrading.');
  if (!['not_loaded', 'loading', 'ready', 'error'].includes(value.model) ||
    (value.model_repo != null && typeof value.model_repo !== 'string') ||
    [value.free_bytes, value.cached_bytes, value.download_bytes].some(n => n != null && !isByteCount(n)) ||
    (value.cached != null && typeof value.cached !== 'boolean')) {
    throw new Error('The local engine sent an invalid status.');
  }
  if (value.job === null) return { state: value };
  const job = value.job;
  if (!job || typeof job.id !== 'string' || !job.id || typeof job.message !== 'string' ||
      typeof job.action !== 'string' || !['queued', 'running', 'cancelled', 'error', 'done'].includes(job.status) ||
      [job.tokens, job.total_bytes, job.downloaded_bytes].some(n => n != null && !isByteCount(n))) {
    throw new Error('The local engine sent an invalid job.');
  }
  // Keep the large result only in history. An unchanged job is acknowledged
  // by ID on the next poll and the companion can omit its result entirely.
  const { result, ...summary } = job;
  const state = { ...value, job: summary };
  if (job.status === 'done' && job.action === 'predict' && job.id !== received) {
    const checked = validateResult(result);
    if (checked.mode !== 'model') throw new Error('Unexpected demo data from the prediction engine.');
    return { state, result: checked };
  }
  return { state };
}
