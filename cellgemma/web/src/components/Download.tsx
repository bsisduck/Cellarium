import { ArrowDownToLine, Monitor, Cpu } from 'lucide-react';
import { macRelease } from '../lib/release';

export function Download() {
  return <article className="article download-page">
    <h1>CellGemma for Mac</h1>
    <p className="lede">A native workspace for CellGemma. Download the app and explore cellular responses on your Mac. Your model gets ready automatically after the first setup.</p>
    <div className="download-card">
      <Monitor size={40} strokeWidth={1.4}/>
      <div><h2>Cellarium 0.1.0</h2><p>Apple Silicon · macOS 27 or later</p>
        {macRelease.url ? <><a className="button primary" href={macRelease.url} download><ArrowDownToLine size={17}/> Download {macRelease.notarized ? 'for Mac' : 'developer preview'}</a><p className="small-note">{macRelease.notarized ? 'Signed and notarized by Apple.' : 'Signed developer preview. Apple notarization is still pending; macOS may block this preview.'}</p></> : <p>The Mac download will appear here when the release package is published. You can try the browser example now.</p>}
      </div>
    </div>
    <div className="download-facts"><div><Cpu size={21}/><strong>Runs on your Mac</strong><p>Native Rune interface with a bundled MLX engine. No Python or Bun setup needed.</p></div><div><strong>Local experiments</strong><p>Your input and predictions stay on your machine. Hugging Face supplies the model download.</p></div></div>
    <h2>From download to your first experiment</h2>
    <ol className="how-steps"><li><h3>Install Cellarium</h3><p>Open the disk image and drag Cellarium to Applications.</p></li><li><h3>Explore the example</h3><p>Try the fictional example without downloading model weights. Learn the chart, gene filter and export controls.</p></li><li><h3>Download the model once</h3><p>Select “Download model”. The app shows progress while it downloads 4.49 GB. After that, the model loads automatically at startup, even offline. Start with at least 16 GB of unified memory and 8 GB of free storage.</p></li><li><h3>Run a research prediction</h3><p>Select a supplied Tahoe or K562 control, or import normalized log1p expression. Describe a perturbation, run CellGemma, and export the complete result.</p></li></ol>
    <h2>Made for exploration</h2><p>CellGemma predicts cell perturbation responses. It is not a clinical diagnostic tool. Results need experimental validation; the biological accuracy of this quantized conversion has not been benchmarked.</p>
    <p>The Mac app is a separate native Rune application. The browser workspace connects to a local companion using the <a href="/how-it-works/#setup">developer setup</a>.</p>
    {macRelease.sha256 && <details><summary>Verify this download</summary><p>SHA-256 checksum</p><pre className="checksum">{macRelease.sha256}</pre></details>}
    <a className="back-link" href="/">Explore the browser example</a>
  </article>;
}
