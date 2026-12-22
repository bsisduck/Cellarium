import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { csvFor, download } from '../lib/demo';
import { resultJSON } from '../lib/results';
import { runName, type Run } from '../lib/session';
import { metricRows, metrics, type Direction, type Metric } from '../lib/visual';
import { GeneDetail, GeneTable, PAGE_SIZE, Profile } from './Profile';
import { ComparisonView } from './ComparisonView';
import { WorkflowOverview } from './WorkflowOverview';

type Props = { active: Run; runs: Run[]; workflow: boolean; offline: boolean; onCapture: (gene: string) => void };
const views = ['Response', 'All genes', 'Compare'] as const;

export function Results({ active, workflow, offline, runs, onCapture }: Props) {
  const { result, source } = active;
  const [view, setView] = useState<typeof views[number]>('Response');
  const [metric, setMetric] = useState<Metric>('change');
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<Direction>('all');
  const [gene, setGene] = useState('');
  const [page, setPage] = useState(0);
  const [openedComparison, setOpenedComparison] = useState(false);
  const rows = useMemo(() => metricRows(result.rows, metric, search, direction), [result, metric, search, direction]);
  const selected = rows.find(row => row.gene === gene) ?? rows[page * PAGE_SIZE] ?? rows[0];
  const demo = result.mode === 'demo';
  const file = `cellarium-${result.mode}-${result.kind}-${active.id}`;
  const name = runName(result);
  const outliers = useMemo(() => result.rows.filter(row => row.expression < 0 || row.expression > 100).length, [result]);

  function resetPage() { setGene(''); setPage(0); }

  return <section className="ws-results" aria-labelledby="results-heading">
    <header className="ws-result-title">
      <div>
        <p>{source === 'import' ? 'Imported ' : ''}{demo ? 'Synthetic example' : `${result.dataset === 'tahoe' ? 'Tahoe' : 'K562'} prediction`}</p>
        <h2 id="results-heading" title={name}>{name}</h2>
      </div>
      <div className="ws-exports">
        <button onClick={() => download(file + '.csv', csvFor(result))}>
          <Download size={15} aria-hidden="true"/>Export CSV
        </button>
        <button onClick={() => download(file + '.json', resultJSON(result), 'application/json')}>Export JSON</button>
      </div>
    </header>
    <div id="ws-workflow" hidden={!workflow}>{workflow && <WorkflowOverview result={result}/>}</div>
    {result.truncated && <p className="ws-error" role="status">Partial output. The token limit cut this prediction short. Comparisons require a complete run.</p>}
    {outliers > 0 && <p className="ws-error" role="status">
      {outliers.toLocaleString('en-US')} predicted {outliers === 1 ? 'value falls' : 'values fall'} outside the input range of 0–100. Values are shown unchanged.
    </p>}
    <div className="ws-views" role="group" aria-label="Result view">
      {views.map(label => <button key={label} aria-pressed={view === label} onClick={() => {
        setView(label);
        if (label === 'Compare') setOpenedComparison(true);
        if (label === 'Response' && !rows.slice(0, 10).some(row => row.gene === gene)) resetPage();
        else if (label === 'All genes') setPage(Math.max(0, Math.floor(rows.findIndex(row => row.gene === gene) / PAGE_SIZE)));
      }}>{label}</button>)}
      <span>{demo ? 'Arbitrary units' : 'Normalized log1p units'}</span>
    </div>

    {openedComparison && <div hidden={view !== 'Compare'}>
      <ComparisonView key={active.id} active={active} runs={runs}/>
    </div>}
    {view !== 'Compare' && <div className="ws-response">
      <div className="ws-filters">
        <div className="ws-selector" role="group" aria-label="Expression measure">
          {(Object.keys(metrics) as Metric[]).map(key => <button key={key} aria-pressed={key === metric}
            onClick={() => { setMetric(key); setDirection('all'); resetPage(); }}>{metrics[key].label}</button>)}
        </div>
        <label className="ws-search"><Search size={14} aria-hidden="true"/>
          <input type="search" aria-label="Filter genes" value={search} onChange={event => {
            setSearch(event.target.value); resetPage();
          }} placeholder="Find gene" autoComplete="off"/>
        </label>
        {metric !== 'baseline' && <select aria-label="Filter by expression change" value={direction}
          onChange={event => { setDirection(event.target.value as Direction); resetPage(); }}>
          <option value="all">All signs</option>
          <option value="higher">Positive</option>
          <option value="lower">Negative</option>
          <option value="zero">Zero</option>
        </select>}
      </div>
      {selected ? <>
        {view === 'Response'
          ? <Profile rows={rows} metric={metric} selected={selected.gene} pick={setGene}/>
          : <GeneTable rows={rows} metric={metric} selected={selected.gene} pick={setGene}
            page={page} onPage={next => { setPage(next); setGene(''); }}/>}
        <GeneDetail row={selected} onCapture={() => onCapture(selected.gene)}/>
      </> : <div className="ws-empty">
        <p>No genes match these filters.</p>
        <button onClick={() => { setSearch(''); setDirection('all'); resetPage(); }}>Reset filters</button>
      </div>}
    </div>}
    <details className="ws-provenance">
      <summary>Provenance and export details</summary>
      <p>{result.provenance}</p>
      <p>{result.notice}</p>
      {source === 'import' && <p>Source metadata came from the imported file. Its origin is unverified.</p>}
      <dl>
        <dt>Result</dt><dd>{result.rows.length.toLocaleString('en-US')} genes, version {result.schema_version}, {result.truncated ? 'partial' : 'complete'}</dd>
        <dt>Control</dt><dd><code>{result.control_fingerprint}</code></dd>
        <dt>Treatment</dt><dd>{result.perturbation}</dd>
        {!demo && <>
          <dt>Model</dt><dd>{result.model_repo}</dd>
          <dt>Revision</dt><dd>{result.model_revision || 'Unspecified'}</dd>
          <dt>Generation</dt><dd>{result.tokens ?? '—'} of {result.max_tokens ?? '—'} tokens, seed {result.seed ?? '—'}, temperature {result.temperature ?? '—'}</dd>
          <dt>Duration</dt><dd>{result.seconds == null ? 'Unspecified' : `${result.seconds} s`}</dd>
        </>}
      </dl>
      {!demo && <details><summary>Raw output</summary><pre>{result.raw}</pre></details>}
      <p>CSV includes every gene, even with filters applied. JSON includes the treatment, expression values and raw output. Review it before sharing.</p>
      <p>Attach the JSON export to a project in <a href={offline ? '#study' : '/study/'}>Study</a>.</p>
    </details>
  </section>;
}
