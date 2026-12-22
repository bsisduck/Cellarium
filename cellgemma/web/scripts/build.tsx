import { renderToString } from 'react-dom/server';
import { mkdir, cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import App from '../src/App';
import { articles } from '../src/lib/articles';

const root = join(import.meta.dir, '..');
const output = join(root, 'dist');
const configured = process.env.PUBLIC_SITE_URL;
const site = new URL(configured || 'http://localhost:3000');
if (configured && (site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash)) throw new Error('PUBLIC_SITE_URL must be an HTTPS origin without a path.');
const download = process.env.PUBLIC_MAC_DOWNLOAD_URL || '';
if (download && !download.startsWith('/downloads/') && !download.startsWith('https://')) throw new Error('PUBLIC_MAC_DOWNLOAD_URL must be HTTPS or a /downloads/ path.');
if (process.env.PUBLIC_MAC_SHA256 && !/^[a-f0-9]{64}$/i.test(process.env.PUBLIC_MAC_SHA256)) throw new Error('PUBLIC_MAC_SHA256 must contain 64 hex characters.');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const built = await Bun.build({ entrypoints: [join(root, 'src/main.tsx')], outdir: join(output, 'assets'), target: 'browser', minify: true, splitting: true, naming: '[name]-[hash].[ext]', define: { 'process.env.NODE_ENV': JSON.stringify('production'), ...Object.fromEntries(['PUBLIC_MAC_DOWNLOAD_URL', 'PUBLIC_MAC_SHA256', 'PUBLIC_MAC_NOTARIZED'].map(key => [`process.env.${key}`, JSON.stringify(process.env[key] || '')])) } });
if (!built.success) throw new AggregateError(built.logs, 'Browser build failed');
const js = built.outputs.find(a => a.kind === 'entry-point' && a.path.endsWith('.js'))!;
const css = built.outputs.filter(a => a.path.endsWith('.css'));
const asset = (path: string) => `/assets/${path.split('/').pop()}`;
const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const pages = [
  { path: '/', title: 'Cellarium — Run CellGemma locally on your Mac', description: 'Explore CellGemma E4B with a local MLX engine. Load the model, try example data, predict gene expression changes and export results on Apple Silicon.' },
  { path: '/field-notes/', title: 'Field notes — CellGemma guides | Cellarium', description: 'Practical guides to CellGemma, expression data, gene perturbation predictions and private local MLX inference.' },
  { path: '/how-it-works/', title: 'Set up local CellGemma inference | Cellarium', description: 'Install the Apple Silicon MLX companion, pair your browser, download CellGemma and run predictions locally.' },
  { path: '/privacy/', title: 'Privacy & cookie preferences | Cellarium', description: 'How Cellarium handles experiment inputs, local model downloads, browser storage and consent preferences.' },
  { path: '/download/', title: 'Download Cellarium for Mac — Native CellGemma with MLX', description: 'Run CellGemma locally with a native macOS app built in Rune. Bundled MLX engine, example data, expression import and research exports on Apple Silicon.' },
  ...articles.map(a => ({ path: `/field-notes/${a.slug}/`, title: `${a.title} | Cellarium`, description: a.description })),
  { path: '/404/', title: 'Page not found | Cellarium', description: 'Find your way back to the Cellarium workspace.' }
];
for (const page of pages) {
  const canonical = new URL(page.path, site).href;
  const article = articles.find(a => page.path === `/field-notes/${a.slug}/`);
  const schema = article ? { '@context': 'https://schema.org', '@type': 'TechArticle', headline: article.title, description: article.description, datePublished: '2026-12-02', dateModified: '2026-12-02', author: { '@type': 'Organization', name: 'Cellarium' }, mainEntityOfPage: canonical } : page.path === '/' ? { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Cellarium', applicationCategory: 'ScienceApplication', operatingSystem: 'macOS on Apple Silicon', description: page.description, url: canonical } : null;
  const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#087f82"><title>${escape(page.title)}</title><meta name="description" content="${escape(page.description)}"><meta name="robots" content="${configured && page.path !== '/404/' ? 'index,follow' : 'noindex,nofollow'}"><link rel="canonical" href="${escape(canonical)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta property="og:type" content="${article ? 'article' : 'website'}"><meta property="og:title" content="${escape(page.title)}"><meta property="og:description" content="${escape(page.description)}"><meta property="og:url" content="${escape(canonical)}"><meta property="og:site_name" content="Cellarium"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="${escape(page.title)}"><meta name="twitter:description" content="${escape(page.description)}">${css.map(c => `<link rel="stylesheet" href="${asset(c.path)}">`).join('')}${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>` : ''}</head><body><div id="root">${renderToString(<App path={page.path}/>)}</div><script type="module" src="${asset(js.path)}"></script></body></html>`;
  const dir = join(output, page.path);
  await mkdir(dir, { recursive: true }); await Bun.write(join(dir, 'index.html'), html);
}
await cp(join(root, 'public'), output, { recursive: true });
await cp(join(output, '404/index.html'), join(output, '404.html'));
await Bun.write(join(output, 'robots.txt'), configured ? `User-agent: *\nAllow: /\nSitemap: ${new URL('/sitemap.xml', site).href}\n` : 'User-agent: *\nDisallow: /\n');
await Bun.write(join(output, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.filter(p => p.path !== '/404/').map(p => `<url><loc>${escape(new URL(p.path, site).href)}</loc><lastmod>2026-12-02</lastmod></url>`).join('')}</urlset>`);
console.log(`Built ${pages.length} HTML pages. Canonical origin: ${site.origin}. ${configured ? 'Indexing enabled.' : 'Local preview: indexing disabled. Set PUBLIC_SITE_URL for production.'}`);
