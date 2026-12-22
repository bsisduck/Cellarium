import { useState } from 'react';
import { Play, Upload, FlaskConical } from 'lucide-react';
import { drugExample, parseExpressionCSV } from '../lib/demo';
import type { Prediction } from '../lib/types';
export function Experiment({ busy, ready, runDemo, run, connect }: { busy: boolean; ready: boolean; runDemo: (kind: string) => void; run: (payload: Prediction) => Promise<void>; connect: () => void }) {
  const [tab, setTab] = useState('Example data'); const [sample, setSample] = useState('synthetic');
  const [kind, setKind] = useState('drug'); const [text, setText] = useState(drugExample); const [gene, setGene] = useState('MYC');
  const [dataset, setDataset] = useState<'tahoe' | 'k562'>('tahoe'); const [cell, setCell] = useState(0);
  const [maxTokens, setMaxTokens] = useState(512); const [seed, setSeed] = useState(42); const [temperature, setTemperature] = useState(0.7);
  const [custom, setCustom] = useState<ReturnType<typeof parseExpressionCSV> | null>(null); const [filename, setFilename] = useState(''); const [error, setError] = useState('');
  const demo = tab === 'Example data' && sample === 'synthetic';
  const effectiveDataset = tab === 'Your data' ? dataset : kind === 'drug' ? 'tahoe' : 'k562';
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError('');
    if (demo) { runDemo(kind); return; }
    if (!ready) { connect(); return; }
    if (tab === 'Your data' && !custom) { setError('Choose a gene expression CSV first.'); return; }
    try { await run({ dataset: effectiveDataset, cell_index: cell, perturbation: text, ...(kind === 'knockdown' && effectiveDataset === 'k562' ? { knockdown_gene: gene } : {}), max_tokens: maxTokens, seed, temperature, ...(tab === 'Your data' ? custom! : {}) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Prediction could not start.'); }
  }
  return <section className="experiment panel" aria-labelledby="experiment-heading">
    <h2 id="experiment-heading">Set up an experiment</h2>
    <div className="tabs" role="tablist" aria-label="Input source">{['Example data', 'Your data'].map(t => <button key={t} role="tab" aria-selected={tab === t} aria-controls="experiment-fields" id={`input-${t.replace(' ', '-')}`} onClick={() => { setTab(t); setError(''); }}>{t}</button>)}</div>
    <form id="experiment-fields" role="tabpanel" aria-labelledby={`input-${tab.replace(' ', '-')}`} onSubmit={submit}>
      <label htmlFor="perturbation-kind">Perturbation</label><select id="perturbation-kind" value={kind} onChange={e => setKind(e.target.value)}><option value="drug">Drug response</option><option value="knockdown">Gene knockdown</option></select>
      {tab === 'Example data' ? <><label htmlFor="sample">Sample</label><select id="sample" value={sample} onChange={e => setSample(e.target.value)}><option value="synthetic">Synthetic epithelial cell · demo</option><option value="google">Google {kind === 'drug' ? 'Tahoe' : 'K562'} control · real inference</option></select>{!demo && <><label htmlFor="cell">Control cell index (0–99)</label><input id="cell" type="number" min="0" max="99" value={cell} onChange={e => setCell(e.target.valueAsNumber)} required/></>}</> : <>
        <label htmlFor="decoder">Matched dataset / decoder</label><select id="decoder" value={dataset} onChange={e => setDataset(e.target.value as 'tahoe' | 'k562')}><option value="tahoe">Tahoe · drug screens</option><option value="k562">K562 · CRISPRi</option></select>
        <label className="upload-zone" htmlFor="csv-file"><Upload size={23}/><b>{filename || 'Choose expression CSV'}</b><span>gene,expression · up to 2 MB</span><input id="csv-file" type="file" accept=".csv,text/csv" onChange={async e => { const file = e.target.files?.[0]; setError(''); setCustom(null); setFilename(''); if (!file) return; try { if (file.size > 2_000_000) throw new Error('CSV must be smaller than 2 MB.'); setCustom(parseExpressionCSV(await file.text())); setFilename(file.name); } catch (e) { setError(e instanceof Error ? e.message : 'Could not read the file.'); } }}/></label>
        <p className="field-note">Use normalized log1p expression with uppercase gene symbols. The decoder must match your assay. <a href="/field-notes/prepare-expression-data/">CSV guide</a></p>
      </>}
      {demo ? <><label htmlFor="demo-treatment">Treatment</label><input id="demo-treatment" value={kind === 'drug' ? 'Example compound' : 'Example gene knockdown'} readOnly/><label>Baseline genes (preview)</label><div className="gene-chips">{['ACTB', 'GAPDH', 'MALAT1', 'RPLP0'].map(g => <span key={g}>{g}</span>)}</div><p className="sample-note"><FlaskConical size={17}/> Synthetic example · for exploring the interface</p></> : kind === 'knockdown' && effectiveDataset === 'k562' ? <><label htmlFor="gene">Knockdown gene</label><input id="gene" value={gene} onChange={e => setGene(e.target.value.toUpperCase())} pattern="[A-Za-z0-9.\-]{1,30}" required/><p className="field-note">The engine adds the gene’s official knowledge-graph description.</p></> : <><label htmlFor="treatment">Treatment and experimental conditions</label><textarea id="treatment" rows={5} value={text} onChange={e => setText(e.target.value)} maxLength={4000} required/><p className="field-note">Use the model’s exact field names, SMILES and explicit concentration units.</p></>}
      {!demo && <details className="generation-settings"><summary>Generation settings</summary><div className="settings-grid"><label>Output tokens<input type="number" min="32" max="8192" value={maxTokens} onChange={e => setMaxTokens(e.target.valueAsNumber)} required/></label><label>Temperature<input type="number" min="0" max="2" step="0.1" value={temperature} onChange={e => setTemperature(e.target.valueAsNumber)} required/></label><label>Seed<input type="number" min="0" max="2147483647" value={seed} onChange={e => setSeed(e.target.valueAsNumber)} required/></label></div><p className="field-note">512 tokens is a quick preview. Google’s evaluation uses up to 8,192 tokens at temperature 0.7.</p></details>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary run-button" disabled={busy}><Play size={16}/>{demo ? 'Run example' : ready ? 'Run prediction' : 'Connect & load model'}</button>
      {!demo && <small className="research-note">Research use only. Predictions require biological validation.</small>}
    </form>
  </section>;
}
