import { pageHref } from '../lib/pages';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy } from 'lucide-react';
import { articles, type Article } from '../lib/articles';

export function FieldNotes() {
  return <section className="editorial">
    <h1>Field notes</h1>
    <p className="lede">A short guide to setting up Cellarium and reading an experiment.</p>
    <div className="article-list">
      <a href={pageHref('/how-it-works/')}><div><span className="article-category">Quick start</span>
        <h2>Setup and methods</h2><p>Choose an example, a Mac project or a paired local engine.</p>
      </div><ArrowRight size={22}/></a>
      {articles.map(a => <a key={a.slug} href={pageHref('/field-notes/' + a.slug + '/')}>
        <div><span className="article-category">{a.category}</span><h2>{a.title}</h2><p>{a.description}</p></div>
        <ArrowRight size={22}/>
      </a>)}
    </div>
  </section>;
}

export function ArticlePage({ article }: { article: Article }) {
  return <article className="article">
    <a className="back-link" href={pageHref('/field-notes/')}><ArrowLeft size={17}/>All guides</a>
    <h1>{article.title}</h1>
    <p className="lede">{article.description}</p>
    {article.sections.map(s => <section key={s.title}>
      <h2>{s.title}</h2>{s.paragraphs.map(p => <p key={p}>{p}</p>)}
    </section>)}
    <aside className="article-sources"><h2>Further reading</h2>
      {article.sources.map(s => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></p>)}
    </aside>
    <a className="button primary" href={pageHref('/')}>Open the workspace</a>
  </article>;
}

export function Commands({ children }: { children: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  async function copy() {
    try { await navigator.clipboard.writeText(children); setStatus('copied'); }
    catch { setStatus('failed'); }
  }
  return <div className="copy-code">
    <pre>{children}</pre>
    <button onClick={copy} type="button" aria-label="Copy setup commands">
      {status === 'copied' ? <Check size={15}/> : <Copy size={15}/>} {status === 'copied' ? 'Copied' : 'Copy'}
    </button>
    <span role="status" className={status === 'failed' ? 'copy-error' : 'sr-only'}>
      {status === 'failed' ? 'Clipboard access is unavailable. Select the commands to copy them.' : status === 'copied' ? 'Copied.' : ''}
    </span>
  </div>;
}

export function HowItWorks() {
  return <article className="article">
    <h1>Setup and methods</h1>
    <p className="lede">Start with the <a href={pageHref('/')}>fictional example</a>. It works without installing a model, creating an account or supplying a dataset.</p>
    <h2>Read a response</h2>
    <p>Pick a drug example for Tahoe or a knockdown example for K562. Inspect the same gene in the chart and table, then compare the two example scenarios. All demo values are fictional.</p>
    <dl>
      <dt>Control</dt><dd>The starting expression.</dd>
      <dt>Mean baseline</dt><dd>The control plus the decoder’s average shift, floored at zero. It describes the expected response across the dataset.</dd>
      <dt>Residual</dt><dd>Predicted expression minus the mean baseline. Its sign can differ from total change.</dd>
      <dt>Total change</dt><dd>Predicted expression minus control. For model runs the difference is on the normalized log1p scale.</dd>
    </dl>
    <p><a href={pageHref('/field-notes/from-gene-ranks-to-expression/')}>Read the worked example</a> before interpreting ranks or comparing runs.</p>
    <h2>Keep a study record</h2>
    <p>Choose a gene, select Add to Study and review the new note before saving. For a larger snapshot, export a version 2 result as JSON and attach it in <a href={pageHref('/study/')}>Study</a>. Save the complete result separately for later checks. Browser storage is optional and may be cleared by your browser.</p>
    <h2>Use the Mac app</h2>
    <p>The <a href={pageHref('/download/')}>native app</a> includes a private engine. Open Models to check file sizes and available space. Download or load only when needed. The Study button opens the offline notebook in your browser.</p>
    <section id="setup">
      <h2>Pair the browser with a local engine</h2>
      <p>For browser predictions you need an Apple silicon Mac running macOS 27 or later, Python 3.12, Bun and uv. Start from the root of your Cellarium checkout.</p>
      <Commands>{'uv venv --python 3.12\nuv pip install -r cellgemma/requirements.txt\ncd cellgemma/web\nbun install --frozen-lockfile\nbun run local'}</Commands>
      <p>Visit <a href="http://127.0.0.1:3000" target="_blank" rel="noreferrer">127.0.0.1:3000</a>. Choose Connect engine and paste the temporary key printed in your terminal. Keep the key private. The engine listens on loopback. Select a model action to download or load weights.</p>
      <p>The companion defaults to 4-bit. To use BF16, stop it and start <code>CELLARIUM_VARIANT=bf16 bun run local</code> in the same web folder. A complete custom conversion can also be supplied via <code>CELLGEMMA_MODEL_PATH</code>. The native app and companion have separate cache defaults.</p>
      <details><summary>Pairing and connection problems</summary>
        <p>Use the page served by your own checkout. Each engine restart creates a new key. Check that the local services have exclusive use of ports 3000 and 8767. The bundled offline notebook does not pair with the CellGemma engine.</p>
        <p>For a separately hosted build, use <code>bun run local --origin https://study.example.org</code> with the exact HTTPS origin you trust with your key and results. Browser permissions may prevent pairing. Keep the engine port private and use the local app if in doubt.</p>
      </details>
    </section>
    <h2>Use a study model</h2>
    <p>Study can send reviewed text to a separately configured service on the same computer. MedGemma handles text questions and EmbeddingGemma Biomed provides vectors for note search. These services require their own model access, installation, compatible endpoint and browser permissions. They are optional.</p>
    <h2>Evidence and scope</h2>
    <p>Neither MLX variant has an independent accuracy report in this release. Review the <a href="https://huggingface.co/google/cellgemma-e4b" target="_blank" rel="noreferrer">upstream model limitations</a> and the validation plan under <code>docs/validation.md</code> in this checkout. Keep patient data and clinical decisions outside this preview.</p>
  </article>;
}

export function Privacy() {
  return <article className="article">
    <h1>Privacy and storage</h1>
    <p className="lede">Use synthetic or appropriately de-identified material. Keep names, records, credentials and other sensitive information out of project notes and exports.</p>
    <h2>What leaves the device</h2>
    <p>A hosted preview requests the website from its host. The site includes no third-party analytics, advertising pixels or remote fonts. External links contact their destinations when opened. A model download contacts Hugging Face.</p>
    <p>CSV imports are parsed on this device. The native app uses a private pipe. A paired browser sends experiment requests to the local Cellarium engine. The optional Study tools show the text that will go to your chosen loopback service before sending. That service has its own logging, retention and forwarding policies. Verify them before use.</p>
    <h2>What stays here</h2>
    <dl>
      <dt>Workspace and Study</dt><dd>Work stays in memory by default. Switching sections keeps open drafts. Closing or reloading can discard unsaved work. Notebook storage, if enabled, keeps plain text in this browser profile. Use the notebook storage controls to remove the saved copy.</dd>
      <dt>Appearance</dt><dd>A theme selection is saved in this browser when storage is available. You can change it in the header.</dd>
      <dt>Connection</dt><dd>Pairing uses memory by default. If you ask the browser to remember the engine key for this tab, disconnect to clear it. Study endpoint keys are never saved with a project.</dd>
      <dt>Mac projects and exports</dt><dd>Files you save may include notes, full results, input details and linkable control identifiers. They are unencrypted. Keep them out of shared folders and cloud sync unless your research policy permits it.</dd>
      <dt>Downloaded models</dt><dd>Model files persist after you quit. Releasing memory leaves the files available offline. Use Show files in the native Models view to inspect storage.</dd>
    </dl>
    <h2>On a shared computer</h2>
    <p>Disconnect from the engine, remove any saved notebook copy, close the app and check exported files. Clearing site data removes local preferences and saved projects for this origin. Export anything you need first.</p>
  </article>;
}
