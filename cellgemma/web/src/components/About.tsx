import { pageHref } from '../lib/pages';
import { useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, ChartNoAxesColumn, Monitor, X } from 'lucide-react';
import { CellPortrait } from './CellPortrait';
import './about.css';

const views = [
  { title: 'Mac workspace', image: 'mac-chart', icon: Monitor, href: '/download/', action: 'Mac setup',
    heading: 'Trace a prediction back to its control.',
    copy: 'Inspect the mean baseline, residual and total change for the same gene. The native app keeps the experiment settings, provenance and chart together.' },
  { title: 'Compare runs', image: 'mac-compare', icon: ChartNoAxesColumn, href: '/', action: 'Explore a comparison',
    heading: 'Check what changed between runs.',
    copy: 'Look at two compatible runs side by side. The workspace checks units, control values and gene coverage before it shows a comparison.' },
  { title: 'Study notebook', image: 'study', icon: BookOpen, href: '/study/', action: 'Open Study',
    heading: 'Keep a question with the evidence.',
    copy: 'Collect sources, attach a result and write a note for the next discussion. Organize a project by topic or by experiment and export a copy whenever you choose.' },
];

function screenshot(name: string) {
  const local = globalThis as typeof globalThis & { cellariumImages?: Record<string, string> };
  return local.cellariumImages?.[name] || '/images/' + name + '.webp';
}
export function About() {
  const [selected, select] = useState(0);
  const enlarged = useRef<HTMLDialogElement>(null);
  const view = views[selected];
  return <article className="about">
    <section className="about-intro">
      <div>
        <h1>How does a cell respond?</h1>
        <p>Explore CellGemma predictions gene by gene. Compare a response with its baseline, then keep the evidence and your questions in a project notebook.</p>
        <div className="about-actions">
          <a className="button primary" href={pageHref('/')}>Try a sample experiment</a>
          <a className="button" href={pageHref('/study/')}>Open notebook</a>
        </div>
        <p className="intro-note">Fictional examples work without an account or a model download.</p>
      </div>
      <figure className="cell-portrait">
        <CellPortrait/>
        <figcaption>Cell illustration</figcaption>
      </figure>
    </section>
    <section className="product-gallery" aria-label="Explore the app">
      <div role="group" aria-label="Screen to preview" className="gallery-chooser">
        {views.map(({ title, icon: Icon }, i) => <button key={title} aria-pressed={i === selected} onClick={() => select(i)}>
          <Icon size={18}/>{title}
        </button>)}
      </div>
      <div className="gallery-details">
        <div aria-live="polite">
          <h2>{view.heading}</h2><p>{view.copy}</p>
          <a href={pageHref(view.href)}>{view.action}</a>
        </div>
        <figure>
          <button type="button" className="screen-preview" onClick={() => enlarged.current?.showModal()} aria-label={'Enlarge ' + view.title + ' screenshot'}>
            <img src={screenshot(view.image)} alt={view.title + ' in Cellarium using fictional data'}/>
          </button>
          <figcaption>Cellarium preview with synthetic data</figcaption>
        </figure>
      </div>
      <dialog className="enlarged" ref={enlarged} aria-label={view.title}>
        <div><span>{view.title} · Synthetic data</span>
          <button type="button" aria-label="Close preview" onClick={() => enlarged.current?.close()}><X size={18}/></button>
        </div>
        <img src={screenshot(view.image)} alt={view.title + ' using fictional data'}/>
      </dialog>
    </section>
    <section className="about-method">
      <h2>One gene, two different changes</h2>
      <div className="about-example">
        <div>
          <p>Suppose a gene starts at 1.0, with a mean baseline of 4.0. A prediction of 3.0 sits below the baseline, yet above the control.</p>
          <p>The residual is <strong className="fall">−1.0</strong>. The total change is <strong className="rise">+2.0</strong>.</p>
          <a href={pageHref('/field-notes/from-gene-ranks-to-expression/')}>Read the interpretation guide</a>
        </div>
        <figure className="example-profile" aria-label="Illustrative expression in arbitrary units">
          {['Control', 'Baseline', 'Predicted'].map((name, i) => {
            const value = [1, 4, 3][i];
            return <div key={name}><span>{name}</span><span className="about-track"><span style={{ width: value * 25 + '%' }}/></span><b>{value.toFixed(1)}</b></div>;
          })}
          <figcaption>Fictional gene in arbitrary units</figcaption>
        </figure>
      </div>
    </section>
    <section className="about-scope">
      <h2>For study and research</h2>
      <div>
        <p>Cellarium is an independent open-source project for medical students and researchers. Neither local conversion has an independent accuracy report. Keep identifiable records out of the app and do not use it for patient care.</p>
        <div className="about-actions">
          <a href={pageHref('/how-it-works/')}>Setup and methods</a>
          <a href="https://github.com/bsisduck/Cellarium" target="_blank" rel="noreferrer">Source on GitHub <ArrowUpRight size={16}/></a>
        </div>
      </div>
    </section>
  </article>;
}
