import { pageHref } from '../lib/pages';
import { useEffect, useRef, useState } from 'react';
import { Copy, X } from 'lucide-react';

type ConnectionProps = {
  open: boolean;
  onClose: () => void;
  pair: (key: string, remember?: boolean, signal?: AbortSignal) => Promise<void>;
  connected: boolean;
  paired: boolean;
  disconnect: () => void;
};

export function Connection({ open, onClose, pair, connected, paired, disconnect }: ConnectionProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [origin, setOrigin] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [remember, setRemember] = useState(false);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (location.protocol === 'https:') setOrigin(location.origin); }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else {
      dialog.current?.close();
      setKey('');
      setPending(false);
      setError('');
      setRemember(false);
      setCopied(false);
    }
    return () => { request.current?.abort(); };
  }, [open]);

  const command = 'bun run local';
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    try {
      await pair(key, remember, controller.signal);
      if (!controller.signal.aborted) onClose();
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return <dialog className="connection" aria-labelledby="connection-title" ref={dialog} onCancel={onClose} onClose={onClose}>
    <div className="section-heading">
      <h2 id="connection-title">{connected ? 'Engine connected' : 'Connect a local engine'}</h2>
      <button className="icon-button" aria-label="Close connection" onClick={onClose}><X size={20}/></button>
    </div>
    {connected ? <>
      <p>Experiments go directly to the Cellarium engine at <code>127.0.0.1:8767</code>. Disconnecting removes the pairing key from this tab. Operations already running on your Mac continue.</p>
      <div className="button-row">
        <button onClick={() => { disconnect(); onClose(); }}>Disconnect</button>
        <button className="primary" onClick={onClose}>Done</button>
      </div>
    </> : <>
      <p>Pair this tab with the HTTP companion on your Apple silicon Mac. Connecting checks the cache and reads the last result. You choose when to download or load a model.</p>
      <ol className="setup-steps">
        <li>Follow the <a href={pageHref('/how-it-works/#setup')} target="_blank" rel="noreferrer">setup guide</a> in a new tab.</li>
        <li>From <code>cellgemma/web</code>, start the companion.
          <div className="command"><code>{command}</code><button aria-label="Copy start command" onClick={async () => {
            try { await navigator.clipboard.writeText(command); setCopied(true); }
            catch { setError('Select and copy the command above.'); }
          }}><Copy size={16}/>{copied ? 'Copied' : 'Copy'}</button></div>
        </li>
        <li>Open the <a href="http://127.0.0.1:3000/" target="_blank" rel="noreferrer">local app</a> and paste the temporary key printed in your terminal.</li>
      </ol>
      {origin && <p className="notice">To pair this hosted tab instead, first verify that you trust this site with your key and results. Restart the companion with <code>bun run local --origin {origin}</code>. Browser permissions may still prevent access.</p>}
      <form onSubmit={submit}>
        <label htmlFor="pair-key">Session pairing key</label>
        <input id="pair-key" type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)}
          required minLength={16} maxLength={1024} disabled={pending} placeholder="Temporary key"/>
        <label className="ws-check">
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} disabled={pending}/>
          Keep the key and reconnect on reload in this tab
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="button-row">
          {paired && <button type="button" onClick={() => { disconnect(); onClose(); }}>Disconnect</button>}
          <button className="primary" disabled={pending}>{pending ? 'Connecting…' : 'Connect local engine'}</button>
        </div>
      </form>
      <small>The Mac app uses a private connection. Browser predictions need this separate companion. 4-bit requires 4.49 GB of model files and BF16 requires 15.60 GB.</small>
    </>}
  </dialog>;
}
