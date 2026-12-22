import { pageHref } from '../lib/pages';
import { ArrowDownToLine, Apple } from 'lucide-react';
import { macRelease } from '../lib/release';
import { Commands } from './Pages';

export function Download() {
  return <article className="article">
    <h1>Cellarium for Mac</h1>
    <p className="lede">Work with local projects, compare expression profiles and open an offline study notebook. Model files are separate, so you can explore the app first.</p>
    <section className="download-box">
      <h2><Apple size={23} aria-hidden="true"/> Apple silicon</h2>
      <p>macOS 27 or later. A packaged copy includes the local engine and needs no separate Python setup.</p>
      {macRelease.url ? <>
        <a className="button primary" href={macRelease.url} download><ArrowDownToLine size={17}/> Download signed Mac installer</a>
        <p>Developer ID signed and notarized. Compare the SHA-256 checksum before installing.</p>
        <pre>{macRelease.sha256}</pre>
      </> : <>
        <p><strong>A public installer is not available in this preview.</strong> Try the browser example or build a local copy from source below.</p>
        <a className="button primary" href={pageHref('/')}>Try the example</a>
        <a className="button" href={pageHref('/study/')}>Open Study</a>
      </>}
    </section>
    <h2>Install a packaged copy</h2>
    <ol>
      <li>Open the disk image, drag Cellarium to Applications and eject the image.</li>
      <li>Open Cellarium from Applications. If macOS blocks an unverified preview, use the browser example or a trusted source build. Keep system protections enabled.</li>
      <li>Choose <strong>Explore sample results</strong> to work offline. In <strong>Models</strong>, check storage before choosing a format. Model loading is always explicit.</li>
    </ol>
    <h2>Choose a model</h2>
    <dl>
      <dt>CellGemma 4-bit · 4.49 GB</dt><dd>The smaller MLX conversion. Download it once and use Load model for later sessions.</dd>
      <dt>CellGemma BF16 · 15.60 GB</dt><dd>A larger download with higher memory demands. Allow additional disk space for temporary files.</dd>
    </dl>
    <p>Pause keeps completed files for a later retry. Release memory frees the loaded model while keeping the files. Both conversions need independent scientific evaluation.</p>
    <h2>Build your own copy</h2>
    <p>From this version’s source directory, with Apple’s command line tools, Rust, Python 3.12, uv and Bun installed, run the local build script. This creates a development app without starting it or downloading weights.</p>
    <Commands>{'./cellgemma/macos/script/build_and_run.sh --build'}</Commands>
    <p>The app is written to <code>cellgemma/artifacts/macos/Cellarium.app</code>. Public source may lag this local preview.</p>
    <a className="button" href={pageHref('/how-it-works/')}>Browser engine setup</a>
    <a className="button" href="https://github.com/bsisduck/Cellarium" target="_blank" rel="noreferrer">Source repository</a>
  </article>;
}
