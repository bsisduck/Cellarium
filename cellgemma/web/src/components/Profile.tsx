import type { Row } from '../lib/types';
import { axisLimit, directionClass, metrics, numberText, type Metric } from '../lib/visual';

export function Profile({ rows, metric, selected, pick }: {
  rows: Row[];
  metric: Metric;
  selected: string;
  pick: (gene: string) => void;
}) {
  const chart = rows.slice(0, 10);
  const limit = axisLimit(Math.max(...chart.map(row => Math.abs(row[metric]))));
  const signed = metric !== 'baseline';
  const ticks = signed ? [-limit, 0, limit] : [0, limit / 2, limit];
  return <div className="ws-profile" role="group" aria-label={`${metrics[metric].label} by gene`}>
    <div className="ws-profile-label">
      <span>{chart.length < rows.length ? `Top ${chart.length} of ${rows.length.toLocaleString('en-US')}` : `${chart.length} genes`}</span>
      <span>{metrics[metric].formula}</span>
    </div>
    {chart.map(row => {
      const value = row[metric];
      const width = Math.abs(value) / limit * (signed ? 50 : 100);
      const left = signed ? (value >= 0 ? 50 : 50 - width) : 0;
      const tone = signed ? directionClass(value) : 'ws-neutral';
      return <button key={row.gene} className="ws-bar-row"
        aria-pressed={selected === row.gene} onClick={() => pick(row.gene)}>
        <span title={row.gene}>{row.gene}</span>
        <span className={`ws-track ${signed ? 'ws-signed' : ''}`} aria-hidden="true">
          <span className={`ws-bar ${tone}`} style={{ width: `${width}%`, left: `${left}%` }}/>
        </span>
        <span className={tone}>{numberText(value, signed)}</span>
      </button>;
    })}
    <div className="ws-axis" aria-hidden="true">
      <div>{ticks.map(value => <span key={value}>{numberText(value, signed, true)}</span>)}</div>
    </div>
  </div>;
}

export function GeneDetail({ row, onCapture }: { row: Row; onCapture: () => void }) {
  return <section className="ws-detail" aria-label="Selected gene" aria-live="polite">
    <h3>{row.gene}</h3>
    <dl>
      <div><dt>Control</dt><dd>{numberText(row.control)}</dd></div>
      <div><dt>Mean baseline</dt><dd>{numberText(row.baseline)}</dd></div>
      <div><dt>Predicted</dt><dd>{numberText(row.expression)}</dd></div>
      <div><dt>Residual</dt><dd className={directionClass(row.residual)}>{numberText(row.residual, true)}</dd></div>
      <div><dt>Total change</dt><dd className={directionClass(row.change)}>{numberText(row.change, true)}</dd></div>
    </dl>
    <div className="ws-gene-note">
      <p>Residual = predicted − mean baseline. Total change = predicted − control.</p>
      <button onClick={onCapture}>Add to Study<span className="sr-only">, {row.gene}</span></button>
    </div>
  </section>;
}

export const PAGE_SIZE = 25;

export function Pager({ page, count, onPage }: { page: number; count: number; onPage: (page: number) => void }) {
  return <div className="ws-pager">
    <span>{page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, count)} of {count.toLocaleString('en-US')} genes</span>
    <button disabled={!page} onClick={() => onPage(page - 1)}>Previous</button>
    <button disabled={(page + 1) * PAGE_SIZE >= count} onClick={() => onPage(page + 1)}>Next</button>
  </div>;
}

export function GeneTable({ rows, metric, selected, pick, page, onPage }: {
  rows: Row[];
  metric: Metric;
  selected: string;
  pick: (gene: string) => void;
  page: number;
  onPage: (page: number) => void;
}) {
  return <>
    <div className="ws-table" role="region" aria-label="Gene expression values" tabIndex={0}>
      <table>
        <caption>Sorted by absolute {metrics[metric].label.toLowerCase()}. Rank refers to generated tokens within each direction.</caption>
        <thead><tr>
          {['Gene', 'Control', 'Baseline', 'Predicted', 'Residual', 'Total change', 'Token rank'].map(title =>
            <th key={title} scope="col">{title}</th>)}
        </tr></thead>
        <tbody>
          {rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(row => <tr key={row.gene}>
            <th scope="row"><button onClick={() => pick(row.gene)} aria-pressed={row.gene === selected}>{row.gene}</button></th>
            <td>{numberText(row.control)}</td>
            <td>{numberText(row.baseline)}</td>
            <td>{numberText(row.expression)}</td>
            <td className={directionClass(row.residual)}>{numberText(row.residual, true)}</td>
            <td className={directionClass(row.change)}>{numberText(row.change, true)}</td>
            <td>{row.residual_rank ? `${row.residual_direction} #${row.residual_rank}` : '—'}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Pager page={page} count={rows.length} onPage={onPage}/>
  </>;
}
