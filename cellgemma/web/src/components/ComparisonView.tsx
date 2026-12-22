import { useMemo, useRef, useState } from 'react';
import { Download, FileUp, Search } from 'lucide-react';
import { compareObserved, compareRuns, comparisonCSV, type Comparison, type ComparisonMeasure, type Pair } from '../lib/comparison';
import { download, makeDemo } from '../lib/demo';
import { readExpression } from '../lib/experiment';
import { MAX_RESULT_BYTES, parseResultJSON } from '../lib/results';
import { runName, type Run } from '../lib/session';
import type { Expression, Result } from '../lib/types';
import { axisLimit, numberText } from '../lib/visual';

function describe(run: Run) {
  return `Run ${run.id}, ${runName(run.result).slice(0, 80)} (${run.result.mode === 'demo' ? 'synthetic' : run.result.dataset})`;
}

export function ComparisonView({ active, runs }: { active: Run; runs: Run[] }) {
  const { result } = active;
  const demo = result.mode === 'demo';
  const example = useMemo(() => makeDemo(result.kind, result.perturbation.endsWith(' A') ? 'B' : 'A'), [result]);
  // Only offer plausible session matches. Full validation still runs on both
  // results before displaying any values or allowing an export.
  const others = runs.filter(({ id, result: ref }) => id !== active.id && ref.kind === result.kind &&
    ref.mode === result.mode && ref.control_fingerprint === result.control_fingerprint &&
    ref.rows.length === result.rows.length && !ref.truncated);
  const recent = others[0];
  const [choice, setChoice] = useState(demo ? 'example' : recent ? String(recent.id) : 'json');
  const [measure, setMeasure] = useState<ComparisonMeasure>('change');
  const [imported, setImported] = useState<Result | null>(null);
  const [measured, setMeasured] = useState<Expression | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [fileError, setFileError] = useState('');
  const [loading, setLoading] = useState(false);
  const reads = useRef(0);
  const observed = choice === 'observed';
  const reference = choice === 'example' ? example : choice === 'json' ? imported
    : others.find(run => String(run.id) === choice)?.result;
  const outcome = useMemo(() => {
    try {
      if (result.truncated) return { error: 'Choose a complete run to compare changes.' };
      if (observed && measured && confirmed) return { comparison: compareObserved(result, measured, true, measure) };
      if (!observed && reference) return { comparison: compareRuns(result, reference, measure) };
    } catch (e) { return { error: e instanceof Error ? e.message : 'These results cannot be compared.' }; }
    return {};
  }, [result, observed, measured, confirmed, reference, measure]);

  function reset() {
    reads.current++;
    setFileError('');
    setConfirmed(false);
    setImported(null);
    setMeasured(null);
    setLoading(false);
  }

  async function read(file?: File) {
    if (!file) return;
    reset();
    const id = reads.current;
    setLoading(true);
    try {
      if (observed) {
        const input = await readExpression(file);
        if (id === reads.current) setMeasured(input);
      } else {
        if (file.size > MAX_RESULT_BYTES) throw new Error('Result JSON exceeds 16 MB.');
        const run = parseResultJSON(await file.text());
        if (id === reads.current) setImported(run);
      }
    } catch (e) {
      if (id === reads.current) setFileError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      if (id === reads.current) setLoading(false);
    }
  }

  if (result.truncated) return <p className="ws-empty">Choose a complete run to compare changes.</p>;
  return <section className="ws-compare" aria-label="Compare expression changes">
    <div className="ws-compare-inputs">
      <label>Compare with
        <select value={choice} onChange={event => { reset(); setChoice(event.target.value); }}>
          {demo && <option value="example">{example.perturbation} (synthetic)</option>}
          {others.map(run => <option key={run.id} value={run.id}>{describe(run)}</option>)}
          <option value="json">Saved result JSON</option>
          {!demo && <option value="observed">Observed expression CSV</option>}
        </select>
      </label>
      {(choice === 'json' || observed) && <label className="ws-file">
        <FileUp size={16} aria-hidden="true"/>
        {loading ? 'Reading…' : observed ? 'Choose observed CSV' : 'Choose reference JSON'}
        <input type="file" key={choice} aria-label={observed ? 'Choose observed CSV' : 'Choose reference JSON'}
          accept={observed ? '.csv,text/csv' : '.json,application/json'}
          onChange={event => { void read(event.target.files?.[0]); event.target.value = ''; }}/>
      </label>}
      {(measured || imported) && <button className="ws-link" onClick={reset}>Remove reference</button>}
    </div>
    {choice === 'json' && <p className="ws-help">
      {imported ? `Imported reference from an unverified file. ${runName(imported).slice(0, 80)}.`
        : 'Choose a complete result for the same control and decoder. Gene symbols, baseline, units and control values must match.'}
    </p>}
    {observed && <>
      <p className="ws-help">Use gene,expression with one normalized log1p value after treatment for each gene.
        {' '}Both profiles use the same {measure === 'change' ? 'control' : 'mean baseline'} for each gene.</p>
      {measured && <label className="ws-confirm">
        <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>
        I verified that the assay, treatment, control and normalized log1p units match.
      </label>}
    </>}
    {(fileError || outcome.error) && <p className="ws-error" role="alert">{fileError || outcome.error}</p>}
    {outcome.comparison && <>
      {reference && !demo && (reference.model_repo !== result.model_repo || reference.model_revision !== result.model_revision) &&
        <p className="ws-status">Model sources or revisions differ. Interpret this comparison with that difference in mind.</p>}
      {reference && !demo && reference.rows.some(row => row.expression < 0 || row.expression > 100) &&
        <p className="ws-error" role="status">The reference contains estimates outside the input range of 0–100. Values are shown unchanged.</p>}
      <ComparisonPlot key={choice} comparison={outcome.comparison} result={result} setMeasure={setMeasure}/>
    </>}
  </section>;
}

const perPage = 8;

function ComparisonPlot({ comparison, result, setMeasure }: {
  comparison: Comparison; result: Result; setMeasure: (measure: ComparisonMeasure) => void;
}) {
  const { pairs, source, correlation, measure } = comparison;
  const observed = source === 'observed';
  const xLabel = observed ? 'Predicted' : 'Selected';
  const yLabel = observed ? 'Observed' : 'Reference';
  const residual = measure === 'residual';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [gene, setGene] = useState('');
  const sorted = useMemo(() => [...pairs].sort((a, b) =>
    Math.abs(b.difference) - Math.abs(a.difference) || a.gene.localeCompare(b.gene, 'en')), [pairs]);
  const filtered = useMemo(() => sorted.filter(row => row.gene.includes(search.toUpperCase().trim())), [sorted, search]);
  const shown = filtered.slice(page * perPage, (page + 1) * perPage);
  const picked = shown.find(row => row.gene === gene) ?? shown[0];
  const limit = useMemo(() => axisLimit(pairs.reduce((max, row) =>
    Math.max(max, Math.abs(row.selected), Math.abs(row.reference)), 0)), [pairs]);
  const heatLimit = Math.max(limit, Math.abs(sorted[0].difference));
  const filename = `cellarium-${result.mode}-${result.kind}-${measure}-comparison.csv`;

  return <>
    <div className="ws-compare-stats">
      <div className="ws-selector" role="group" aria-label="Comparison measure">
        <button aria-pressed={!residual} onClick={() => setMeasure('change')}>Total change</button>
        <button aria-pressed={residual} onClick={() => setMeasure('residual')}>Residual</button>
      </div>
      <span>{residual ? 'Expression − mean baseline' : 'Expression − control'}</span>
      <span>{pairs.length.toLocaleString('en-US')} matched genes</span>
      {correlation !== null && <span>Pearson r = {correlation.toFixed(3)}</span>}
    </div>
    <div className="ws-charts">
      <figure>
        <Scatter pairs={pairs} picked={picked} limit={limit} xLabel={xLabel} yLabel={yLabel} measure={measure}/>
        <figcaption>The dashed line marks equal {residual ? 'residuals' : 'changes'}. Select a gene in the heatmap to locate its point.</figcaption>
      </figure>
      <div className="ws-heat-wrap">
        {pairs.length > perPage && <label className="ws-search"><Search size={14} aria-hidden="true"/>
          <input type="search" aria-label="Filter heatmap genes" value={search} onChange={event => {
            setSearch(event.target.value); setPage(0); setGene('');
          }} placeholder="Find gene" autoComplete="off"/>
        </label>}
        <div className="ws-heat-scroll" role="region" aria-label={residual ? 'Heatmap of residuals' : 'Heatmap of total changes'} tabIndex={0}>
          <table className="ws-heat">
            <thead><tr>
              <th scope="col">Gene</th><th scope="col">{xLabel}</th><th scope="col">{yLabel}</th><th scope="col">Δ</th>
            </tr></thead>
            <tbody>{shown.map(row => <tr key={row.gene}>
              <th scope="row"><button onClick={() => setGene(row.gene)} aria-pressed={row === picked} title={row.gene}>{row.gene}</button></th>
              {[row.selected, row.reference, row.difference].map((value, i) => <td key={i} style={{
                background: `color-mix(in srgb, var(--chart-${value > 0 ? 'up' : 'down'}) ${Math.abs(value) / heatLimit * 36}%, var(--white))`,
              }}>{numberText(value, true)}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!shown.length && <p className="ws-help">No matching genes. Clear the heatmap filter to show all rows.</p>}
        {filtered.length > perPage && <div className="ws-pager">
          <span>{page * perPage + 1}–{Math.min((page + 1) * perPage, filtered.length)} of {filtered.length.toLocaleString('en-US')}</span>
          <button disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <button disabled={(page + 1) * perPage >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
        <p className="ws-help">Δ = {xLabel.toLowerCase()} − {yLabel.toLowerCase()}. Genes are sorted by absolute Δ. Stronger color indicates larger magnitude.</p>
      </div>
    </div>
    <div className="ws-comparison-footer">
      <p className="ws-help">{result.mode === 'demo' ? 'Two fictional examples. No model or measurements were used.'
        : correlation === null ? 'Correlation is unavailable for small or nearly constant vectors.'
        : `Correlation describes all paired ${residual ? 'residuals' : 'changes'}. Shared reference levels can affect it. No statistical significance or accuracy is implied.`}</p>
      <button onClick={() => download(filename, comparisonCSV(result, comparison))}>
        <Download size={15} aria-hidden="true"/>Export comparison CSV
      </button>
    </div>
  </>;
}

function Scatter({ pairs, picked, limit, xLabel, yLabel, measure }: {
  pairs: Pair[];
  picked?: Pair;
  limit: number;
  xLabel: string;
  yLabel: string;
  measure: ComparisonMeasure;
}) {
  const x = (n: number) => 195 + n / limit * 123;
  const y = (n: number) => 145 - n / limit * 123;
  const ticks = [-limit, 0, limit];
  // One SVG path keeps large output responsive while plotting all paired genes.
  const path = useMemo(() => pairs.map(row =>
    `M${x(row.selected).toFixed(2)} ${y(row.reference).toFixed(2)}h.01`).join(''), [pairs, limit]);
  const radius = pairs.length > 500 ? 1.5 : pairs.length > 60 ? 2.5 : 4;
  return <svg viewBox="0 0 350 322" className="ws-scatter" role="img"
    aria-label={`${measure === 'residual' ? 'Residuals' : 'Total changes'} for ${pairs.length} genes. Horizontal axis ${xLabel.toLowerCase()}, vertical axis ${yLabel.toLowerCase()}. ${picked ? `Selected gene ${picked.gene}` : ''}`}>
    <rect x="72" y="22" width="246" height="246" fill="var(--surface)" stroke="var(--border)"/>
    <path d="M195 22V268M72 145H318" stroke="var(--border-strong)" fill="none"/>
    <path d="M72 268L318 22" stroke="var(--muted)" strokeDasharray="4 5" fill="none"/>
    {ticks.map(n => <g key={n}>
      <text x={x(n)} y="286" textAnchor="middle">{numberText(n, false, true)}</text>
      <text x="65" y={y(n) + 4} textAnchor="end">{numberText(n, false, true)}</text>
    </g>)}
    <text x="195" y="310" textAnchor="middle">{xLabel} {measure}</text>
    <text transform="translate(15 145) rotate(-90)" textAnchor="middle">{yLabel} {measure}</text>
    <path d={path} fill="none" stroke="var(--muted)" strokeWidth={2 * radius} strokeLinecap="round"/>
    {picked && <g>
      <circle cx={x(picked.selected)} cy={y(picked.reference)} r="8" fill="var(--surface)" stroke="var(--teal)" strokeWidth="1.5"/>
      <circle cx={x(picked.selected)} cy={y(picked.reference)} r="4" fill="var(--teal)"/>
    </g>}
  </svg>;
}
