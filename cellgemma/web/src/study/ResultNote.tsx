import { useState } from 'react';
import { Paperclip } from 'lucide-react';
import { decimal, signed, snapshotLabel, type Snapshot } from './notebook';

function Reading({ snapshot }: { snapshot: Snapshot }) {
  const [gene, setGene] = useState('');
  const reading = snapshot.rows.find(r => r.gene === gene) ?? snapshot.rows[0];
  const { control, baseline, expression } = reading;
  const min = Math.min(0, expression);
  const span = Math.max(control, baseline, expression) - min || 1;
  const zero = 100 * -min / span;
  return <>
    <p className="study-mode">{snapshotLabel(snapshot)}</p>
    <p>{snapshot.dataset === 'synthetic' ? 'Fictional data' : snapshot.dataset.toUpperCase()}
      {' · '}{snapshot.kind === 'drug' ? 'Drug' : 'Knockdown'}</p>
    {snapshot.truncated && <p className="study-danger">Partial output. Generation stopped early.</p>}
    {snapshot.selection === 'single' ? <p className="study-mode">Selected gene · {reading.gene}</p> : <>
      <label htmlFor="snapshot-gene">Gene</label>
      <select id="snapshot-gene" value={reading.gene} onChange={event => setGene(event.target.value)}>
        {snapshot.rows.map(row => <option key={row.gene}>{row.gene}</option>)}
      </select>
    </>}
    <div className="study-readings">
      {([['Control', control], ['Mean baseline', baseline], ['Prediction', expression]] as const).map(([label, value]) =>
        <div key={label}>
          <div className="study-between"><span>{label}</span><b>{decimal(value)}</b></div>
          <div className="study-scale" aria-hidden="true">
            <span style={{ left: Math.min(zero, 100 * (value - min) / span) + '%', width: 100 * Math.abs(value) / span + '%' }}/>
          </div>
        </div>)}
    </div>
    {expression < 0 && <p className="study-danger">This decoder estimate is below zero.</p>}
    {([['Residual', baseline, 'baseline'], ['Total change', control, 'control']] as const).map(([label, reference, name]) => {
      const delta = expression - reference;
      return <div key={label} className="study-delta">
        <div className="study-between">
          <strong>{label}</strong>
          <b className={delta < 0 ? 'study-danger' : delta > 0 ? 'study-positive' : undefined}>
            {signed(delta)}
          </b>
        </div>
        <span>Prediction − {name}</span>
      </div>;
    })}
    <p className="study-unit">{snapshot.mode === 'demo' ? 'Arbitrary units' : 'Normalized log1p expression'}.</p>
    {snapshot.selection === 'single'
      ? <p>One selected gene from a result with {snapshot.count} genes.</p>
      : <p>Showing {snapshot.rows.length} of {snapshot.count} genes by absolute total change.</p>}
  </>;
}

export function ResultNote({ snapshot, attach, detach }: {
  snapshot?: Snapshot; attach: () => void; detach: () => void;
}) {
  return <aside className="study-snapshot" aria-label="Result snapshot">
    <h2>Result snapshot</h2>
    {snapshot ? <Reading snapshot={snapshot}/> : <>
      <p>Attach a result JSON file from the workbench or Mac app.</p>
      <p>The notebook keeps up to five genes with the largest absolute total change. Keep the original file for the full result.</p>
    </>}
    <div className="study-actions">
      <button onClick={attach}><Paperclip size={15}/>{snapshot ? 'Replace' : 'Attach result'}</button>
      {snapshot && <button className="study-quiet" onClick={detach}>Remove</button>}
    </div>
  </aside>;
}
