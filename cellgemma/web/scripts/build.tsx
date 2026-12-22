import { renderToString } from 'react-dom/server';
import { mkdir, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import App from '../src/App';
import { pages, themeSetup } from '../src/lib/pages';
import { articles } from '../src/lib/articles';

const root = join(import.meta.dir, '..');
const output = join(root, 'dist');
const configured = process.env.PUBLIC_SITE_URL;
const site = new URL(configured || 'http://127.0.0.1:3000');
if (configured && (site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash || site.username || site.password)) {
  throw new Error('PUBLIC_SITE_URL must be a public HTTPS origin without a path or credentials.');
}
const publicFields = ['PUBLIC_MAC_DOWNLOAD_URL', 'PUBLIC_MAC_SHA256', 'PUBLIC_MAC_NOTARIZED'];
const define = Object.fromEntries(publicFields.map(key => ['process.env.' + key, JSON.stringify(process.env[key] || '')]));
const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');
const hash = (script: string) => "'sha256-" + createHash('sha256').update(script).digest('base64') + "'";
const policy = (scripts: string[], offline = false) => [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
  "script-src " + (offline ? '' : "'self' ") + scripts.map(hash).join(' '),
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src http://127.0.0.1:*",
].join('; ');
const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">';
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const built = await Bun.build({
  entrypoints: [join(root, 'src/main.tsx')],
  outdir: join(output, 'assets'),
  target: 'browser',
  minify: true,
  splitting: false,
  naming: '[name]-[hash].[ext]',
  define: { 'process.env.NODE_ENV': JSON.stringify('production'), ...define },
});
if (!built.success) throw new AggregateError(built.logs, 'Browser build failed');
const js = built.outputs.find(a => a.kind === 'entry-point' && a.path.endsWith('.js'))!;
const css = built.outputs.filter(a => a.path.endsWith('.css'));
const asset = (path: string) => '/assets/' + path.split('/').pop();
const images: Record<string, string> = {};
for (const name of ['mac-chart', 'mac-compare', 'study']) {
  const path = join(root, '../../docs/images', name + '.webp');
  if (!await Bun.file(path).exists()) throw new Error('Missing reviewed screenshot for ' + name);
  const bytes = await Bun.file(path).bytes();
  images[name] = 'data:image/webp;base64,' + Buffer.from(bytes).toString('base64');
  await Bun.write(join(output, 'images', name + '.webp'), bytes);
}
for (const page of pages) {
  const canonical = new URL(page.path, site).href;
  const article = articles.find(a => page.path === '/field-notes/' + a.slug + '/');
  const schema = article
    ? { '@context': 'https://schema.org', '@type': 'TechArticle', headline: article.title, description: article.description,
        author: { '@type': 'Organization', name: 'Cellarium' }, mainEntityOfPage: canonical }
    : page.path === '/about/' ? { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Cellarium',
        applicationCategory: 'ScienceApplication', operatingSystem: 'macOS on Apple silicon', description: page.description, url: canonical } : null;
  const scripts = [themeSetup, ...(schema ? [json(schema)] : [])];
  const html = `<!doctype html><html lang="en"><head>${head}
<meta http-equiv="Content-Security-Policy" content="${escape(policy(scripts))}">
<script>${themeSetup}</script>
<title>${escape(page.title)}</title>
<meta name="description" content="${escape(page.description)}">
<meta name="robots" content="${configured && page.path !== '/404/' ? 'index,follow' : 'noindex,nofollow'}">
<link rel="canonical" href="${escape(canonical)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="${article ? 'article' : 'website'}">
<meta property="og:title" content="${escape(page.title)}">
<meta property="og:description" content="${escape(page.description)}">
<meta property="og:url" content="${escape(canonical)}">
<meta property="og:site_name" content="Cellarium">
<meta property="og:image" content="${escape(new URL('/images/mac-chart.webp', site).href)}">
<meta name="twitter:card" content="summary_large_image">
${css.map(c => '<link rel="stylesheet" href="' + asset(c.path) + '">').join('')}
${schema ? '<script type="application/ld+json">' + json(schema) + '</script>' : ''}
</head><body><div id="root">${renderToString(<App path={page.path}/>)}</div>
<script type="module" src="${asset(js.path)}"></script></body></html>`;
  const dir = join(output, page.path);
  await mkdir(dir, { recursive: true });
  await Bun.write(join(dir, 'index.html'), html);
}
await cp(join(root, 'public'), output, { recursive: true });
const notices = await Promise.all(['react', 'react-dom', 'scheduler', 'lucide-react'].map(async name =>
  name + '\n' + await Bun.file(join(root, 'node_modules', name, 'LICENSE')).text()));
await Bun.write(join(output, 'third-party-licenses.txt'), notices.join('\n\n'));
await cp(join(output, '404/index.html'), join(output, '404.html'));
await Bun.write(join(output, 'robots.txt'), configured
  ? 'User-agent: *\nAllow: /\nSitemap: ' + new URL('/sitemap.xml', site).href + '\n'
  : 'User-agent: *\nDisallow: /\n');
const urls = pages.filter(p => p.path !== '/404/').map(p => '<url><loc>' + escape(new URL(p.path, site).href) + '</loc></url>');
await Bun.write(join(output, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.join('') + '</urlset>');

// The Mac app opens one self-contained notebook. No web server or separate
// file permissions are needed, and no endpoint is probed on load.
const boot = themeSetup + ';globalThis.cellariumImages=' + json(images) + ';';
const code = (await js.text()).replace(/<\/script/gi, '<\\/script');
const styles = (await Promise.all(css.map(c => c.text()))).join('\n').replace(/<\/style/gi, '<\\/style');
const standalone = `<!doctype html><html lang="en"><head>${head}
<meta http-equiv="Content-Security-Policy" content="${escape(policy([boot, code], true))}">
<meta name="robots" content="noindex,nofollow">
<title>Study notebook | Cellarium</title>
<link rel="icon" href="data:,">
<script>${boot}</script>
<style>${styles}</style></head>
<body><div id="root"></div><script type="module">${code}</script>
<template id="third-party-licenses">${escape(notices.join('\n\n'))}</template></body></html>`;
await Bun.write(join(output, 'study.html'), standalone);
await Bun.write(join(output, 'preview.html'), standalone.replace('<title>Study notebook | Cellarium', '<title>About Cellarium'));
console.log('Built', pages.length, 'pages and the offline notebook.', configured ? 'Indexing enabled.' : 'Local preview with indexing disabled.');
