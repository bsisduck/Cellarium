import { useState } from 'react';
import { Circle, LoaderCircle, Square, Unplug } from 'lucide-react';
import { makeDemo } from '../lib/demo';
import { useEngine } from '../lib/useEngine';
import { Experiment } from './Experiment';
import { Results } from './Results';
import { Connection } from './Connection';
export function Workspace() {
  const [result, setResult] = useState(makeDemo()); const [pairing, setPairing] = useState(false); const [announcement, setAnnouncement] = useState('');
  const engine = useEngine(setResult);
  const job = engine.state.job;
  const ready = engine.connected && engine.state.model === 'ready';
  const modelLabel = !engine.connected ? 'Local engine not connected' : engine.state.model === 'ready' ? 'Model ready' : engine.state.model === 'loading' ? (job?.phase === 'download' ? 'Downloading model' : 'Preparing model') : engine.state.model === 'error' ? 'Load failed' : 'Model not loaded';
  const safeAction = (path: string) => { void engine.action(path).catch(() => {}); };
  return <>
    <section className="page-intro"><div><h1>Cell perturbation workspace</h1><p>Set up an experiment and explore predicted gene responses.</p></div><a href="https://huggingface.co/google/cellgemma-e4b" target="_blank" rel="noreferrer">Powered by CellGemma</a></section>
    <section className="model-strip" aria-label="Local model status"><strong>CellGemma E4B{engine.connected && (engine.state.model_repo?.endsWith('-bf16') ? ' BF16' : ' 4-bit')}</strong><span className="model-platform">Apple Silicon</span><span className="model-status">{engine.busy ? <LoaderCircle className="spin" size={15}/> : <Circle size={14}/>} {modelLabel}</span><div className="model-actions"><button className="connection-button" onClick={() => setPairing(true)}><span className={`status-dot ${engine.connected ? 'connected' : ''}`}/>{engine.connected ? 'Connected' : 'Connect engine'}</button>{!engine.connected ? <a className="button primary" href="/download/">Mac setup</a> : ready ? <button aria-label="Unload model to free memory" disabled={engine.busy} onClick={() => safeAction('/unload')}><Unplug size={16}/> Unload</button> : <button className="primary" disabled={engine.busy} onClick={() => engine.connected ? safeAction('/load') : setPairing(true)}>{engine.state.cached ? 'Resume model' : `Download model (${((engine.state.download_bytes ?? 4489644980) / 1e9).toFixed(2)} GB)`}</button>}</div></section>
    {engine.busy && <div className="job-status" role="status"><LoaderCircle className="spin" size={18}/><span>{job?.message} {job?.tokens ? `${job.tokens} tokens generated` : ''}{job?.phase === 'download' && job.total_bytes ? <span className="download-progress"><progress aria-label="Model download" value={job.downloaded_bytes || 0} max={job.total_bytes}/>{((job.downloaded_bytes || 0) / 1e9).toFixed(2)} / {(job.total_bytes / 1e9).toFixed(2)} GB</span> : null}</span><button onClick={() => safeAction('/cancel')}><Square size={13}/> Cancel</button></div>}
    {(engine.error || job?.status === 'error') && <p className="error" role="alert">{engine.error || job?.message} {!engine.connected && 'Start the local engine and reconnect. If using a hosted page, check the allowed origin and browser local-network permission.'}</p>}
    {job?.status === 'cancelled' && <p className="notice" role="status">{job.message}</p>}
    <div className="workbench"><Experiment busy={engine.busy} ready={ready} connect={() => { if (engine.connected) safeAction('/load'); else setPairing(true); }} runDemo={kind => { setResult(makeDemo(kind)); setAnnouncement('Example refreshed. These results are synthetic; no model was run.'); }} run={engine.predict}/><Results result={result}/></div>
    <span className="sr-only" role="status">{announcement}</span>
    <section className="notes-preview"><h2>Notes from the lab</h2><div><a href="/field-notes/cellgemma-is-not-a-chatbot/"><strong>CellGemma is not a chatbot</strong><p>What the model does, and how to ask it the right question.</p></a><a href="/field-notes/from-gene-ranks-to-expression/"><strong>From gene ranks to expression</strong><p>Understand the two stages behind every prediction.</p></a></div></section>
    <Connection open={pairing} onClose={() => setPairing(false)} pair={engine.pair} connected={engine.connected} disconnect={engine.disconnect}/>
  </>;
}
