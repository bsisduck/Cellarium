import { useCallback, useEffect, useRef, useState } from 'react';
import type { EngineState, Prediction, Result } from './types';
const endpoint = 'http://127.0.0.1:8767';
export function useEngine(onResult: (result: Result) => void) {
  const [key, setKey] = useState('');
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<EngineState>({ model: 'not_loaded', job: null });
  const [error, setError] = useState('');
  const received = useRef('');
  const resultCallback = useRef(onResult); resultCallback.current = onResult;
  const request = useCallback(async (path: string, body?: unknown, override?: string) => {
    const response = await fetch(endpoint + path, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${override ?? key}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(6000), cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Check the input format and settings.');
    return data;
  }, [key]);
  useEffect(() => { try { setKey(sessionStorage.getItem('cellarium-engine-key') || ''); } catch {} }, []);
  const update = useCallback((next: EngineState) => {
    setState(next); setConnected(true); setError('');
    if (next.job?.status === 'done' && next.job.result && received.current !== next.job.id) { received.current = next.job.id; resultCallback.current(next.job.result); }
  }, []);
  useEffect(() => {
    if (!key) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try { const next = await request('/state'); if (active) update(next); }
      catch (e) { if (active) { setConnected(false); setError(e instanceof Error ? e.message : 'Local engine unavailable.'); } }
      if (active) timer = setTimeout(poll, 1200);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [key, request, update]);
  const pair = async (value: string) => {
    const next = await request('/state', undefined, value.trim());
    update(next); setKey(value.trim());
    try { sessionStorage.setItem('cellarium-engine-key', value.trim()); } catch {}
  };
  const action = async (path: string, body: unknown = {}) => {
    setError('');
    try { await request(path, body); update(await request('/state')); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action failed.'); throw e; }
  };
  const disconnect = () => { setKey(''); setConnected(false); setState({ model: 'not_loaded', job: null }); try { sessionStorage.removeItem('cellarium-engine-key'); } catch {} };
  return { state, connected, error, pair, disconnect, action, predict: (payload: Prediction) => action('/predict', payload), busy: connected && !!state.job && ['queued', 'running'].includes(state.job.status) };
}
