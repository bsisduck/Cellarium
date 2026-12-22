import type { Result } from '../lib/types';

export function WorkflowOverview({ result }: { result: Result }) {
  const demo = result.mode === 'demo';
  return <section className="ws-flow" aria-label="Workflow overview">
    <dl>
      <dt>Control profile</dt>
      <dd>{result.rows.length.toLocaleString('en-US')} {demo ? 'fictional' : 'normalized'} genes</dd>
      <dt>{result.kind === 'drug' ? 'Treatment context' : 'Knockdown context'}</dt>
      <dd>{demo ? result.perturbation : result.kind === 'drug' ? 'Drug description' : 'Target description'}</dd>
    </dl>
    <div className="ws-flow-figure">
      <svg viewBox="0 0 220 132" fill="none" stroke="currentColor" aria-hidden="true">
        <g strokeWidth="1.5" strokeLinecap="round">
          <path d="M3 32C42 32 35 58 74 58M3 100C42 100 35 74 74 74"/>
          <path d="M146 58C178 58 184 19 215 19M146 66H215M146 74C178 74 184 113 215 113"/>
          <path d="m209 15 6 4-6 4m0 39 6 4-6 4m0 39 6 4-6 4"/>
        </g>
        <circle cx="110" cy="66" r="36" fill="currentColor" fillOpacity=".06" strokeWidth="1.6"/>
        <circle cx="110" cy="66" r="31" strokeDasharray="1 3" opacity=".65"/>
        <path d="M91 68c1-10 10-19 21-16s16 12 11 22-18 17-28 9q-5-4-4-15Z"
          strokeWidth="1.2" fill="currentColor" fillOpacity=".15"/>
        <g fill="currentColor">
          <circle cx="105" cy="67" r="5"/><circle cx="101" cy="44" r="2"/><circle cx="117" cy="43" r="1"/>
          <circle cx="130" cy="51" r="2"/><circle cx="133" cy="71" r="2"/><circle cx="120" cy="87" r="1.5"/>
          <circle cx="88" cy="56" r="1.5"/><circle cx="109" cy="90" r="1"/>
        </g>
      </svg>
      <span>{demo ? 'Illustration only' : `CellGemma / ${result.dataset === 'tahoe' ? 'Tahoe' : 'K562'}`}</span>
    </div>
    <dl>
      <dt>Mean baseline</dt><dd>Expected expression after the average shift.</dd>
      <dt>Residual</dt><dd>Signed deviation from that baseline.</dd>
      <dt>Predicted expression</dt><dd>Baseline + residual. Subtract control for total change.</dd>
    </dl>
  </section>;
}
