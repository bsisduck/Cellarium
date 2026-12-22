import { useEffect, useRef, useState } from 'react';
import { Copy, X, Laptop } from 'lucide-react';
export function Connection({ open, onClose, pair, connected, disconnect }: { open: boolean; onClose: () => void; pair: (key: string) => Promise<void>; connected: boolean; disconnect: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => { if (location.protocol === 'https:') setOrigin(location.origin); }, []);
  const [key, setKey] = useState(''); const [error, setError] = useState(''); const [pending, setPending] = useState(false); const [copied, setCopied] = useState(false);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  const command = 'bun run local';
  return <dialog className="connection" ref={dialog} onCancel={onClose} onClose={onClose}>
    <div className="section-heading"><h2><Laptop size={24}/> Your Mac, your model</h2><button className="icon-button" aria-label="Close connection" onClick={onClose}><X/></button></div>
    <p>Run the local engine on an Apple Silicon Mac, then pair this browser tab. Your experiment inputs go directly to your Mac.</p>
    <ol className="setup-steps"><li>Install the project using the <a href="/how-it-works/#setup">setup guide</a>.</li><li>From <code>cellgemma/web</code>, start the app and engine:<div className="command"><code>{command}</code><button aria-label="Copy start command" onClick={async () => { try { await navigator.clipboard.writeText(command); setCopied(true); } catch { setError('Select and copy the command above.'); } }}><Copy size={16}/>{copied ? 'Copied' : 'Copy'}</button></div></li><li>Paste the pairing key printed in your terminal.</li></ol>
    {origin && <p className="notice">For this deployed site, add <code>--origin {origin}</code> to the Python engine command. Allow local network access if your browser asks. If it blocks the connection, open the local app at <a href="http://127.0.0.1:3000">127.0.0.1:3000</a>.</p>}
    <form onSubmit={async e => { e.preventDefault(); setPending(true); setError(''); try { await pair(key); setKey(''); onClose(); } catch (e) { setError(e instanceof Error ? e.message : 'Connection failed.'); } finally { setPending(false); } }}>
      <label htmlFor="pair-key">Session pairing key</label><input id="pair-key" type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} required minLength={16} placeholder="Paste the key from your terminal"/>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="button-row">{connected && <button type="button" onClick={() => { disconnect(); onClose(); }}>Disconnect</button>}<button className="primary" disabled={pending}>{pending ? 'Connecting…' : 'Connect local engine'}</button></div>
    </form>
    <small>MLX requires macOS and Apple Silicon. The default 4-bit download is 4.49 GB. BF16 requires 15.60 GB. Start with 16 GB of unified memory; available memory depends on other apps and generation length.</small>
  </dialog>;
}
