import { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { MAX_RESULT_BYTES, parseResultJSON } from '../lib/results';
import { runName, type Session } from '../lib/session';
import type { Result } from '../lib/types';

type Props = {
  session: Session;
  select: (id: number) => void;
  open: (result: Result) => void;
  clear: () => void;
  busy: boolean;
};

export function SessionList({ session, select, open, clear, busy }: Props) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sequence = useRef(0);

  async function read(file?: File) {
    if (!file) return;
    const id = ++sequence.current;
    setError('');
    setPending(true);
    try {
      if (file.size > MAX_RESULT_BYTES) throw new Error('Result JSON exceeds 16 MB.');
      const result = parseResultJSON(await file.text());
      if (sequence.current === id) open(result);
    } catch (e) {
      if (sequence.current === id) setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      if (sequence.current === id) setPending(false);
    }
  }

  return <section className="ws-session" aria-labelledby="ws-session-heading">
    <div className="ws-row">
      <h2 id="ws-session-heading">Session</h2>
      <label className="ws-file ws-import"><FileUp size={15} aria-hidden="true"/>
        {pending ? 'Reading…' : 'Import JSON'}
        <input type="file" accept=".json,application/json" aria-label="Import result JSON" disabled={busy || pending}
          onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }}/>
      </label>
    </div>
    {error && <p className="ws-error" role="alert">{error}</p>}
    <ul className="ws-history">{session.runs.map(run => <li key={run.id}>
      <button aria-current={session.active === run.id} onClick={() => select(run.id)}>
        <span className="ws-run-id">{run.id}</span>
        <span><strong>{runName(run.result)}</strong>
          <small>{run.source === 'import' ? 'Imported ' : ''}{run.result.mode === 'demo'
            ? 'Synthetic' : run.result.dataset === 'tahoe' ? 'Tahoe' : 'K562'}{run.result.truncated && ' (partial)'}</small>
        </span>
      </button>
    </li>)}</ul>
    <p className="ws-help">This tab holds up to eight runs plus examples. Export a result to keep it.</p>
    {confirm ? <div className="ws-clear">
      <p>Remove inputs and results from this tab and disconnect the engine?</p>
      <div>
        <button onClick={() => setConfirm(false)}>Keep session</button>
        <button disabled={busy || pending} onClick={() => {
          sequence.current++;
          setConfirm(false);
          setError('');
          clear();
        }}>Clear</button>
      </div>
    </div> : <button className="ws-link" disabled={busy || pending} onClick={() => setConfirm(true)}>Clear session</button>}
  </section>;
}
