import { useCallback, useEffect, useRef, useState } from 'react';
import { engineRequest, readState, savedKey, storeKey, type EngineAction } from './engine';
import type { EngineState, Prediction, Result } from './types';

const empty: EngineState = { model: 'not_loaded', job: null };

export function useEngine(onResult: (result: Result) => void) {
  const [key, setKey] = useState('');
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<EngineState>(empty);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');
  const received = useRef('');
  const resultCallback = useRef(onResult);
  const sequence = useRef(0);
  const posting = useRef(false);
  resultCallback.current = onResult;

  useEffect(() => { setKey(savedKey()); }, []);

  const update = useCallback((snapshot: EngineState) => {
    const { state, result } = readState(snapshot, received.current);
    setState(state);
    setConnected(true);
    setError('');
    if (state.job && result) {
      received.current = state.job.id;
      resultCallback.current(result);
    }
    return state.job?.status === 'running' || state.job?.status === 'queued';
  }, []);

  useEffect(() => {
    if (!key) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const current = sequence.current;
      let delay = 1200;
      if (!posting.current) {
        try {
          const next = await engineRequest(key, '/state', undefined, received.current);
          if (active && current === sequence.current) delay = update(next) ? 1200 : 5500;
        } catch (e) {
          if (active && current === sequence.current) {
            setConnected(false);
            setError(e instanceof Error ? e.message : 'Local engine unavailable.');
            delay = 5500;
          }
        }
      }
      if (active) timer = setTimeout(poll, delay);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [key, update, pending]);

  const pair = async (value: string, remember = false, signal?: AbortSignal) => {
    const token = value.trim();
    const next = await engineRequest(token, '/state', undefined, received.current, signal);
    if (signal?.aborted) return;
    update(next);
    sequence.current++;
    setKey(token);
    setActionError('');
    storeKey(remember ? token : undefined);
  };

  const action = async (path: EngineAction, body: unknown = {}) => {
    if (posting.current) throw new Error('Wait for the current request to finish.');
    const current = ++sequence.current;
    posting.current = true;
    setPending(true);
    setActionError('');
    try {
      await engineRequest(key, path, body);
      const next = await engineRequest(key, '/state', undefined, received.current);
      if (current === sequence.current) update(next);
    } catch (e) {
      if (current === sequence.current) setActionError(e instanceof Error ? e.message : 'The action failed.');
      throw e;
    } finally {
      if (current === sequence.current) {
        posting.current = false;
        setPending(false);
      }
    }
  };

  const disconnect = () => {
    sequence.current++;
    posting.current = false;
    received.current = '';
    setPending(false);
    setKey('');
    setConnected(false);
    setState(empty);
    setError('');
    setActionError('');
    storeKey();
  };
  return {
    state, connected, paired: !!key, error: error || actionError,
    pair, disconnect, action, predict: (payload: Prediction) => action('/predict', payload),
    pending, busy: pending || (connected && !!state.job && ['queued', 'running'].includes(state.job.status)),
  };
}
