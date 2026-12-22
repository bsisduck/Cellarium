import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowUpRight, Moon, Sun } from 'lucide-react';
import { Workspace } from './components/Workspace';
import { Study, type Capture } from './study/Study';
import { ArticlePage, FieldNotes, HowItWorks, Privacy } from './components/Pages';
import { About } from './components/About';
import { articles } from './lib/articles';
import { currentPath, fileLink, pageHref, pages, themeKey } from './lib/pages';
import { Download } from './components/Download';

export function Logo() {
  return <svg viewBox="0 0 48 48" width="36" height="36" fill="none" aria-hidden="true">
    <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="2"/>
    <circle cx="29" cy="17" r="6" stroke="currentColor" strokeWidth="2"/>
    <circle cx="16" cy="30" r="4" stroke="currentColor" strokeWidth="2"/>
    <circle cx="17" cy="16" r="2" fill="currentColor"/>
    <circle cx="29" cy="32" r="2.5" fill="currentColor"/>
  </svg>;
}

function Appearance() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === 'light'), []);
  const toggle = () => {
    const next = light ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    setLight(!light);
    try { localStorage.setItem(themeKey, next); } catch { /* The tab still changes theme. */ }
  };
  const action = light ? 'Switch to dark mode' : 'Switch to light mode';
  return <button className="theme-toggle icon-button" title={action} aria-label={action} onClick={toggle}>
    {light ? <Moon size={19}/> : <Sun size={20}/>}
  </button>;
}

const navigation = [['/', 'Workspace'], ['/study/', 'Study'], ['/field-notes/', 'Guides'], ['/about/', 'About']];
function Page({ path }: { path: string }) {
  const article = articles.find(a => path === '/field-notes/' + a.slug + '/');
  if (article) return <ArticlePage article={article}/>;
  switch (path) {
    case '/': case '/study/': return null;
    case '/about/': return <About/>;
    case '/download/': return <Download/>;
    case '/field-notes/': return <FieldNotes/>;
    case '/how-it-works/': return <HowItWorks/>;
    case '/privacy/': return <Privacy/>;
    default: return <section className="article"><h1>Page unavailable</h1><p>Return to the <a href={pageHref('/')}>workspace</a> or open the <a href={pageHref('/field-notes/')}>guides</a>.</p></section>;
  }
}

export default function App({ path = '/', standalone = false }: { path?: string; standalone?: boolean }) {
  const [route, setRoute] = useState(path);
  const [capture, setCapture] = useState<Capture>();
  const [active, setActive] = useState(() => new Set([path]));
  const content = useRef<HTMLElement>(null);
  const link = (href: string) => standalone ? fileLink(href) : href;

  // Preserve experiments and draft notes across in-app navigation. Do not mount
  // either workspace until visited, so informational pages do no engine polling.
  function show(next: string, anchor = '') {
    if (next !== '/study/') setCapture(undefined);
    setRoute(next);
    setActive(old => old.has(next) ? old : new Set([...old, next]));
    document.title = pages.find(page => page.path === next)?.title || 'Cellarium';
    requestAnimationFrame(() => {
      if (!document.querySelector('dialog[open]')) content.current?.focus({ preventScroll: true });
      const target = anchor && document.getElementById(anchor.slice(1));
      if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  }

  useEffect(() => {
    const back = () => {
      // The background views stay mounted, so dismiss modal controls before
      // moving through browser history or they can leave the new page inert.
      for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) {
        if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      }
      show(currentPath(location), location.hash);
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  function follow(e: MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
    const a = e.target instanceof Element && e.target.closest('a');
    if (!a || a.target || a.hasAttribute('download')) return;
    const href = a.getAttribute('href') || '';
    const [absolute, fragment] = href.split('#');
    const page = pages.find(p => p.path === absolute || (standalone && fileLink(p.path) === href));
    if (!page) return;
    e.preventDefault();
    const anchor = absolute && fragment ? '#' + fragment : '';
    const dest = link(page.path) + (standalone ? '' : anchor);
    if (dest !== (standalone ? location.hash : location.pathname + location.hash)) {
      history.pushState(null, '', dest);
    }
    show(page.path, anchor);
  }

  return <div className="app-shell" onClick={follow}>
    <a href="#main" className="skip-link" onClick={e => { e.preventDefault(); content.current?.focus(); }}>Skip to content</a>
    <header className="site-header">
      <div className="site-navigation">
        <a className="brand" href={link('/about/')} aria-label="About Cellarium"><Logo/><span>Cellarium</span></a>
        <nav aria-label="Main navigation">
          {navigation.map(([href, label]) => {
            const selected = route === href || (href === '/field-notes/' && (route.startsWith(href) || route === '/how-it-works/'));
            return <a key={href} href={link(href)} aria-current={selected ? 'page' : undefined}>{label}</a>;
          })}
        </nav>
        <div className="header-actions">
          <Appearance/>
          <a className="button install-link" href={link('/download/')} aria-current={route === '/download/' ? 'page' : undefined}>Mac setup</a>
        </div>
      </div>
    </header>
    <main id="main" ref={content} tabIndex={-1}>
      {active.has('/') && <div hidden={route !== '/'}><Workspace onCapture={(result, gene) => {
        setCapture({ result, gene });
        history.pushState(null, '', link('/study/'));
        show('/study/');
      }}/></div>}
      {active.has('/study/') && <div hidden={route !== '/study/'}><Study capture={capture} clearCapture={() => setCapture(undefined)}/></div>}
      <Page path={route}/>
    </main>
    <footer className="site-footer">
      <span>Independent research preview. No clinical use.</span>
      <div className="footer-links">
        <a href={link('/how-it-works/')}>Setup &amp; methods</a>
        <a href={link('/privacy/')}>Privacy</a>
        <a href="https://github.com/bsisduck/Cellarium" target="_blank" rel="noreferrer">Source <ArrowUpRight size={14}/></a>
      </div>
    </footer>
  </div>;
}
