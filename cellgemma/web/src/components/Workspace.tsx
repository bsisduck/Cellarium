import { isStandalone, pageHref } from '../lib/pages';
import { useEffect, useState } from 'react';
import { Cable, Square, Unplug, Workflow } from 'lucide-react';
import { makeDemo } from '../lib/demo';
import type { EngineAction } from '../lib/engine';
import { addRun, initialSession, runName, type Run } from '../lib/session';
import type { Result } from '../lib/types';
import { useEngine } from '../lib/useEngine';
import { Experiment } from './Experiment';
import { Results } from './Results';
import { Connection } from './Connection';
import { SessionList } from './SessionList';
import '../workspace.css';

function gigabytes(bytes: number) {
  return `${(bytes / 1e9).toFixed(2)} GB`;
}

export function Workspace({ onCapture }: { onCapture: (result: Result, gene: string) => void }) {
  const [session, setSession] = useState(initialSession);
  const [reset, setReset] = useState(0);
  const [workflow, setWorkflow] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => { setOffline(isStandalone()); }, []);

  function display(result: Result, source: Run['source']) {
    setSession(previous => addRun(previous, result, source));
    setAnnouncement(`${result.mode === 'demo' ? 'Synthetic example' : 'Prediction'} opened. ${runName(result)}.`);
  }

  const active = session.runs.find(run => run.id === session.active)!;
  const engine = useEngine(result => display(result, 'local'));
  const { model, job, model_repo, cached, download_bytes, cached_bytes, free_bytes } = engine.state;
  const ready = engine.connected && model === 'ready';
  const safeAction = (path: EngineAction) => { void engine.action(path).catch(() => {}); };
  const total = download_bytes ?? 4_489_644_980;
  const remaining = Math.max(0, total - (cached_bytes || 0));
  const shortOnSpace = !cached && free_bytes != null && free_bytes < remaining;
  const format = model_repo?.endsWith('-bf16') ? 'BF16' : '4-bit';

  return <div className="ws">
    <header className="ws-header">
      <h1>Cell response</h1>
      <button className="ws-workflow-toggle" aria-expanded={workflow} aria-controls="ws-workflow"
        onClick={() => setWorkflow(!workflow)}>
        <Workflow size={16} aria-hidden="true"/>{workflow ? 'Hide workflow' : 'Show workflow'}
      </button>
      <div className="ws-pair" role="group" aria-label="Local model status">
        <span>CellGemma E4B{engine.connected && ` ${format}`}</span>
        {offline ? <a href="http://127.0.0.1:3000/" target="_blank" rel="noreferrer">Open local app</a>
          : <button onClick={() => setPairing(true)} disabled={engine.pending}>
            <Cable size={16} aria-hidden="true"/>{engine.connected ? 'Connected' : engine.paired ? 'Reconnect engine' : 'Connect engine'}
          </button>}
      </div>
    </header>
    {engine.connected && !engine.busy && <section className="ws-engine" aria-label="Model setup">
      <div>
        <strong>{ready ? 'Model ready' : cached ? 'Model files available' : cached_bytes ? 'Partial download' : 'Model download required'}</strong>
        <span>{format} for Apple silicon</span>
        {!ready && !cached && <span>{gigabytes(cached_bytes || 0)} of {gigabytes(total)} cached</span>}
        {free_bytes != null && !ready && <span>{gigabytes(free_bytes)} free</span>}
      </div>
      {ready ? <button onClick={() => safeAction('/unload')}><Unplug size={15} aria-hidden="true"/>Unload model</button>
        : <button className="primary" onClick={() => safeAction('/load')}>{cached ? 'Load model'
          : shortOnSpace ? 'Retry download' : cached_bytes ? `Resume download (${gigabytes(remaining)})` : `Download model (${gigabytes(total)})`}</button>}
    </section>}
    {engine.connected && !engine.busy && shortOnSpace && !ready && <p className="ws-error" role="alert">
      Free at least {gigabytes(remaining)} on the cache drive. The engine checks storage again when you request a download.
    </p>}
    {engine.busy && <div className="ws-engine" role="status">
      <div>
        <strong>{engine.pending ? 'Updating engine…' : job?.message}</strong>
        {!engine.pending && job?.tokens ? <span>{job.tokens} tokens generated</span> : null}
        {job?.phase === 'download' && job.total_bytes ? <>
          <progress aria-label="Model download" value={job.downloaded_bytes || 0} max={job.total_bytes}/>
          <span>{gigabytes(job.downloaded_bytes || 0)} / {gigabytes(job.total_bytes)}</span>
        </> : null}
      </div>
      <button disabled={engine.pending} onClick={() => safeAction('/cancel')}>
        <Square size={13} aria-hidden="true"/>{job?.phase === 'download' ? 'Pause' : 'Cancel'}
      </button>
    </div>}
    {(engine.error || job?.status === 'error') && <p className="ws-error" role="alert">
      {engine.error || job?.message} {!engine.connected && 'Start the local companion and reconnect.'}
    </p>}
    {job?.status === 'cancelled' && <p className="ws-status" role="status">{job.message}</p>}
    <div className="ws-grid">
      <aside className="ws-inputs" aria-label="Experiment controls and session">
        <Experiment key={reset} busy={engine.busy} ready={ready} connected={engine.connected} offline={offline}
          connect={() => setPairing(true)}
          runDemo={(kind, scenario) => display(makeDemo(kind, scenario), 'example')}
          run={engine.predict}/>
        <SessionList session={session} busy={engine.busy} open={result => display(result, 'import')}
          select={id => setSession(previous => ({ ...previous, active: id }))} clear={() => {
            engine.disconnect();
            setSession(initialSession());
            setReset(previous => previous + 1);
            setAnnouncement('Session cleared. Showing a synthetic example.');
          }}/>
      </aside>
      <Results key={`${reset}-${active.id}`} active={active} runs={session.runs} workflow={workflow} offline={offline}
        onCapture={gene => onCapture(active.result, gene)}/>
    </div>
    <span className="sr-only" role="status">{announcement}</span>
    <footer className="ws-footer">
      <span>Research preview. Independent validation is pending. Exclude identifiable patient data.</span>
      {!offline && <div>
        <a href={pageHref('/field-notes/from-gene-ranks-to-expression/')} target="_blank" rel="noreferrer">Reading expression changes</a>
        <a href={pageHref('/how-it-works/#setup')} target="_blank" rel="noreferrer">Engine setup</a>
      </div>}
    </footer>
    <Connection open={pairing} onClose={() => setPairing(false)} pair={engine.pair}
      connected={engine.connected} paired={engine.paired} disconnect={engine.disconnect}/>
  </div>;
}
