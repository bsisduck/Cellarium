import { pageHref } from '../lib/pages';
import { useRef, useState } from 'react';
import { Play, Upload } from 'lucide-react';
import { drugExample } from '../lib/demo';
import { buildPrediction, datasetFor, readExpression, uppercaseSymbol } from '../lib/experiment';
import type { Expression, Kind, Prediction, Scenario } from '../lib/types';

type Props = {
  busy: boolean;
  ready: boolean;
  connected: boolean;
  offline: boolean;
  connect: () => void;
  runDemo: (kind: Kind, scenario: Scenario) => void;
  run: (payload: Prediction) => Promise<void>;
};

export function Experiment({ busy, ready, connected, offline, runDemo, run, connect }: Props) {
  const [customSource, setCustomSource] = useState(false);
  const [sample, setSample] = useState<'synthetic' | 'google'>('synthetic');
  const [scenario, setScenario] = useState<Scenario>('A');
  const [kind, setKind] = useState<Kind>('drug');
  const [text, setText] = useState(drugExample);
  const [gene, setGene] = useState('MYC');
  const [cell, setCell] = useState('0');
  const [maxTokens, setMaxTokens] = useState('512');
  const [seed, setSeed] = useState('42');
  const [temperature, setTemperature] = useState('0.7');
  const [custom, setCustom] = useState<Expression | null>(null);
  const [filename, setFilename] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [settings, setSettings] = useState(false);
  const uploadId = useRef(0);
  const demo = !customSource && sample === 'synthetic';
  const decoder = datasetFor(kind) === 'tahoe' ? 'Tahoe' : 'K562';

  function discardControl() {
    uploadId.current++;
    setCustom(null);
    setFilename('');
    setReading(false);
    setError('');
  }

  async function chooseFile(file?: File) {
    discardControl();
    if (!file) return;
    const id = uploadId.current;
    setReading(true);
    try {
      const parsed = await readExpression(file);
      if (id === uploadId.current) { setCustom(parsed); setFilename(file.name); }
    } catch (e) {
      if (id === uploadId.current) setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      if (id === uploadId.current) setReading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (busy || reading) return;
    if (demo) { runDemo(kind, scenario); return; }
    if (!ready || offline) return;
    let payload: Prediction;
    try {
      payload = buildPrediction({
        kind, source: customSource ? 'custom' : 'sample', custom, cell: parseFloat(cell),
        text, gene, maxTokens: parseFloat(maxTokens), seed: parseFloat(seed), temperature: parseFloat(temperature),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your inputs.');
      return;
    }
    // The engine banner reports transport errors and retains the previous run.
    await run(payload).catch(() => {});
  }

  return <section className="ws-experiment" aria-labelledby="experiment-heading">
    <h2 id="experiment-heading">Experiment</h2>
    <div className="ws-selector" role="group" aria-label="Input source">
      <button aria-pressed={!customSource} disabled={busy} onClick={() => {
        if (customSource) { discardControl(); setCustomSource(false); }
      }}>Example data</button>
      <button aria-pressed={customSource} disabled={busy || offline} onClick={() => {
        if (!customSource) { setError(''); setCustomSource(true); }
      }}>Your data</button>
    </div>
    <form onSubmit={submit} autoComplete="off">
      <fieldset disabled={busy}>
        <label>Perturbation
          <select id="perturbation-kind" value={kind} onChange={event => {
            discardControl();
            setKind(event.target.value as Kind);
            setCell('0');
          }}>
            <option value="drug">Drug response</option>
            <option value="knockdown">Gene knockdown</option>
          </select>
        </label>
        {customSource ? <>
          <label>Matched decoder<input id="decoder" readOnly value={decoder}/></label>
          <label className="ws-file">
            <Upload size={17} aria-hidden="true"/>
            <span>{reading ? 'Reading file…' : filename || 'Choose expression CSV'}</span>
            <input id="csv-file" key={kind} type="file" aria-label="Choose expression CSV" accept=".csv,text/csv"
              onChange={event => { void chooseFile(event.target.files?.[0]); event.target.value = ''; }}/>
          </label>
          <p className="ws-help">
            {custom ? `${custom.genes.length.toLocaleString('en-US')} genes loaded. ` : 'Use the header gene,expression and normalized log1p values. Limit 2 MB. '}
            <a href={pageHref('/field-notes/prepare-expression-data/')} target="_blank" rel="noreferrer">CSV guide</a>
          </p>
        </> : <>
          <label>Control sample
            <select id="sample" value={sample} onChange={event => {
              setSample(event.target.value as typeof sample);
              setError('');
            }}>
              <option value="synthetic">Synthetic cell (8 genes)</option>
              {!offline && <option value="google">{decoder} control from Google</option>}
            </select>
          </label>
          {demo ? <label>Example treatment
            <select id="demo-treatment" value={scenario} onChange={event => setScenario(event.target.value as Scenario)}>
              {['A', 'B'].map(id => <option value={id} key={id}>Example {kind === 'drug' ? 'compound' : 'knockdown'} {id}</option>)}
            </select>
          </label> : <label>Control cell index (0–99)
            <input id="cell" type="number" min="0" max="99" value={cell} onChange={e => setCell(e.target.value)} required/>
          </label>}
        </>}

        {!demo && (kind === 'knockdown' ? <>
          <label>Knockdown gene
            <input id="gene" value={gene} onChange={e => setGene(uppercaseSymbol(e.target.value))}
              maxLength={30} pattern={String.raw`[A-Za-z0-9][A-Za-z0-9.\-]{0,29}`} required/>
          </label>
          <p className="ws-help">The K562 decoder uses the gene description supplied with the model.</p>
        </> : <>
          <label>Treatment and conditions
            <textarea id="treatment" rows={5} value={text} onChange={e => setText(e.target.value)} maxLength={4000} required/>
          </label>
          <p className="ws-help">Keep the model’s field names and specify concentration units.</p>
        </>)}

        {!demo && <details open={settings} className="ws-settings" onToggle={event => setSettings(event.currentTarget.open)}>
          <summary>Generation settings</summary>
          <div className="ws-settings-fields" onInvalid={() => setSettings(true)}>
            <label>Tokens<input type="number" min="32" max="8192" value={maxTokens} onChange={event => setMaxTokens(event.target.value)} required/></label>
            <label>Temperature<input type="number" min="0" max="2" step="any" value={temperature} onChange={event => setTemperature(event.target.value)} required/></label>
            <label>Seed<input type="number" min="0" max="2147483647" value={seed} onChange={event => setSeed(event.target.value)} required/></label>
          </div>
          <p className="ws-help">A short token limit can truncate a prediction. Partial runs cannot be compared.</p>
        </details>}

        {error && <p className="ws-error" role="alert">{error}</p>}
        {demo || ready ? <button className="primary ws-run" disabled={busy || reading}>
          <Play size={16} aria-hidden="true"/>{demo ? 'Run example' : 'Run prediction'}
        </button> : connected
          ? <p className="ws-help">Load the model above to enable predictions.</p>
          : <button className="primary ws-run" type="button" onClick={connect}>Connect engine</button>}
        <p className="ws-help">{demo ? 'Fictional data. No model or download required.' : 'Use de-identified research data only. Check that the assay matches the decoder.'}</p>
      </fieldset>
    </form>
  </section>;
}
