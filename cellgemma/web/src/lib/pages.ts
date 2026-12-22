import { articles } from './articles';

export const pages = [
  { path: '/', title: 'Cellarium | Cell response workspace', description: 'Explore a synthetic experiment, check baseline and residual expression, and compare compatible CellGemma runs.' },
  { path: '/study/', title: 'Study notebook | Cellarium', description: 'Organize projects, sources and notes. Attach a result or review a question with an optional local model.' },
  { path: '/about/', title: 'Cellarium | Cell biology for students and researchers', description: 'A private, open-source workspace for cell response predictions and study notes. Explore fictional examples without a model.' },
  { path: '/field-notes/', title: 'Field notes | Cellarium', description: 'Short guides to interpreting expression, preparing data, and keeping research files private.' },
  { path: '/how-it-works/', title: 'Setup and methods | Cellarium', description: 'Set up the local engine, check storage, understand the expression scale and learn how data moves through the app.' },
  { path: '/privacy/', title: 'Privacy and storage | Cellarium', description: 'How Cellarium handles inputs, notes, model downloads, optional local endpoints and saved files.' },
  { path: '/download/', title: 'Install Cellarium for Mac', description: 'Use Cellarium on Apple silicon or try a synthetic example in your browser without installing anything.' },
  ...articles.map(a => ({ path: '/field-notes/' + a.slug + '/', title: a.title + ' | Cellarium', description: a.description })),
  { path: '/404/', title: 'Page not found | Cellarium', description: 'Return to the Cellarium workspace.' },
];

export const themeKey = 'cellarium.theme.v1';
export const themeSetup = 'try{if(localStorage.getItem("' + themeKey + '")==="light")document.documentElement.dataset.theme="light"}catch{}';

export function fileLink(path: string) {
  return path === '/' ? '#workspace' : '#' + path.slice(1, -1);
}

export function currentPath(location: Pick<Location, 'protocol' | 'hash' | 'pathname'>) {
  if (location.protocol === 'file:' || ['/study.html', '/preview.html'].includes(location.pathname)) {
    const initial = location.pathname.endsWith('/preview.html') ? '/about/' : '/study/';
    return pages.find(page => fileLink(page.path) === location.hash)?.path ?? initial;
  }
  const path = location.pathname.replace(/\/index\.html$/, '/');
  return pages.some(page => page.path === path) ? path : '/404/';
}

export function isStandalone() {
  return typeof location !== 'undefined' && (location.protocol === 'file:' || ['/study.html', '/preview.html'].includes(location.pathname));
}

// Keep native link actions (open in new tab, copy link) inside a single file.
export function pageHref(path: string) {
  return isStandalone() ? fileLink(path.split('#')[0]) : path;
}
