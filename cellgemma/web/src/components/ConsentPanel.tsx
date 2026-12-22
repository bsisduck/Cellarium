import { useEffect, useRef, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import { denied, readConsent, saveConsent, type Choices } from '../lib/consent';
export function ConsentPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('Consent');
  const [choices, setChoices] = useState<Choices>(denied);
  const [saved, setSaved] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { const c = readConsent(); setSaved(!!c); setChoices(c || denied); setOpen(!c); }, []);
  function show() { const c = readConsent(); setChoices(c || denied); setOpen(true); setTimeout(() => panel.current?.focus(), 0); }
  function choose(value: Choices) { saveConsent(value); setChoices(value); setSaved(true); setOpen(false); }
  return <>
    <button className="privacy-trigger" onClick={show}><Cookie size={16}/> Privacy settings</button>
    {open && <div className="consent-panel" role="region" aria-label="Cookie consent preferences" ref={panel} tabIndex={-1}>
      <div className="consent-top"><strong>Your privacy, your choice</strong>{saved && <button className="icon-button" aria-label="Close privacy settings" onClick={() => setOpen(false)}><X size={18}/></button>}</div>
      <div className="tabs" role="tablist" aria-label="Consent information">{['Consent', 'Details', 'About'].map(t => <button key={t} role="tab" id={`consent-tab-${t}`} aria-controls="consent-content" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div id="consent-content" role="tabpanel" aria-labelledby={`consent-tab-${tab}`}>
        {tab === 'Consent' && <p>Essential storage remembers your privacy choice and local connection. Optional categories stay off until you choose them. No analytics or advertising services are installed.</p>}
        {tab === 'Details' && <div className="consent-details"><label><span><b>Necessary</b><small>Privacy choice: 180 days. Engine pairing: this tab.</small></span><input type="checkbox" checked disabled aria-label="Necessary, always active"/></label>{(['preferences', 'statistics', 'marketing'] as const).map(category => <label key={category}><span><b>{category[0].toUpperCase() + category.slice(1)}</b><small>No services installed in this category.</small></span><input type="checkbox" checked={choices[category]} onChange={e => setChoices({ ...choices, [category]: e.target.checked })}/></label>)}</div>}
        {tab === 'About' && <p>This independent consent manager stores your selection on this device. You can reopen it at any time. It does not scan domains or send consent logs to a cloud service. <a href="/privacy/">Read our privacy notice</a>.</p>}
      </div>
      <div className="consent-actions"><button onClick={() => choose(denied)}>Reject all</button><button onClick={() => choose(choices)}>Allow selection</button><button className="primary" onClick={() => choose({ preferences: true, statistics: true, marketing: true })}>Allow all</button></div>
    </div>}
  </>;
}
