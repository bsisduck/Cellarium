import { useState } from 'react';
import { Download, Laptop, Search } from 'lucide-react';
import type { Result } from '../lib/types';
import { csvFor, download } from '../lib/demo';
export function Results({ result }: { result: Result }) {
  const [filter, setFilter] = useState('');
  const [direction, setDirection] = useState('all');
  const visible = result.rows.filter(r => r.gene.toLowerCase().includes(filter.toLowerCase()) && (direction === 'all' || (direction === 'up' ? r.change > 0 : r.change < 0)));
  const chart = visible.slice(0, 8);
  const extent = Math.max(...chart.map(r => Math.abs(r.change)), 0.1);
  return <section className="results panel" aria-labelledby="results-heading">
    <div className="results-heading"><div><h2 id="results-heading">Predicted gene response</h2><span className={`badge ${result.mode === 'demo' ? 'demo' : 'live'}`}>{result.mode === 'demo' ? 'Demo data' : 'Local prediction'}</span></div><button onClick={() => download(`cellarium-${result.mode}-${result.dataset}.csv`, csvFor(result))}><Download size={18}/><span>Export CSV</span></button></div>
    <div className="results-body">
      {result.mode === 'model' && <><div className="result-meta"><span>{result.dataset} decoder</span><span>{result.tokens} tokens</span><span>{result.seconds}s</span></div>{result.truncated && <p className="notice">Output reached the token limit. This is a partial prediction; use a larger output limit for a fuller gene list.</p>}
      <div className="filters"><label><Search size={16}/><input aria-label="Filter genes" value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find a gene"/></label><select aria-label="Filter by expression change" value={direction} onChange={e => setDirection(e.target.value)}><option value="all">All changes</option><option value="up">Higher expression</option><option value="down">Lower expression</option></select></div></>}
      <div className="gene-chart" role="img" aria-label={`${result.mode === 'demo' ? 'Synthetic demo' : 'Predicted expression change'}: ${chart.map(r => `${r.gene} ${r.change.toFixed(2)}`).join(', ')}`}>
        {chart.map(row => <div className="chart-row" key={row.gene}><span className="chart-gene">{row.gene}</span><div className="bar-track"><span className={`gene-bar ${row.change >= 0 ? 'up' : 'down'}`} style={{ width: `${Math.abs(row.change) / extent * 45}%`, left: row.change >= 0 ? '50%' : `${50 - Math.abs(row.change) / extent * 45}%` }}/><span className="zero-line"/></div></div>)}
        {!chart.length && <p className="empty">No genes match this filter. Try another symbol or direction.</p>}
        <div className="chart-axis"><span/ ><div><span>−{extent.toFixed(1)}</span><span>0</span><span>+{extent.toFixed(1)}</span></div></div>
      </div>
      <p className="axis-title">{result.mode === 'demo' ? result.units : 'Predicted − control · normalized log1p expression'}</p>
      <div className="legend"><span><i className="up"/> Higher expression</span><span><i className="down"/> Lower expression</span></div>
      <div className="table-scroll"><table><thead><tr><th>Gene</th><th>Expression change</th><th>{result.mode === 'demo' ? 'Illustrative value' : 'Residual rank'}</th></tr></thead><tbody>{visible.slice(0, result.mode === 'demo' ? 3 : 12).map(row => <tr key={row.gene}><th scope="row">{row.gene}</th><td><span className={`direction ${row.change >= 0 ? 'up' : 'down'}`}>{row.change >= 0 ? '+' : ''}{row.change.toFixed(3)}</span></td><td>{result.mode === 'demo' ? 'Synthetic' : row.residual_rank ? `${row.residual_direction} #${row.residual_rank}` : 'Mean baseline'}</td></tr>)}</tbody></table></div>
      <p className="result-notice">{result.notice}</p>
      {result.mode === 'model' && <details><summary>Inspect provenance & raw output</summary><p>{result.provenance}</p><p>Residual ranks are relative to the mean shift. The chart shows total change from control.</p><pre className="raw-output">{result.raw}</pre><button onClick={() => download('cellarium-experiment.json', JSON.stringify(result, null, 2), 'application/json')}><Download size={16}/> Export full experiment</button></details>}
    </div>
    <div className="result-footer"><span><Laptop size={17}/> Your inputs stay on your machine</span><span>Research use only</span></div>
  </section>;
}
