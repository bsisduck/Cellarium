import { join, resolve, sep } from 'node:path';
const root = resolve(import.meta.dir, 'dist');
const port = Number(process.env.PORT || 3000);
const server = Bun.serve({ hostname: process.env.HOST || '127.0.0.1', port, async fetch(request) {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  let pathname: string;
  try { pathname = decodeURIComponent(url.pathname); } catch { return new Response('Bad path', { status: 400 }); }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.startsWith('//') || pathname.split('/').includes('..')) return new Response('Bad path', { status: 400 });
  if (!pathname.includes('.') && !pathname.endsWith('/')) return Response.redirect(new URL(pathname + '/', url), 308);
  let path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  if (path !== root && !path.startsWith(root + sep)) return new Response('Forbidden', { status: 403 });
  let status = 200;
  if (!await Bun.file(path).exists()) { path = join(root, '404.html'); status = 404; }
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  };
  const file = Bun.file(path);
  headers['Content-Type'] = file.type || 'application/octet-stream';
  headers['Content-Length'] = String(file.size);
  return new Response(request.method === 'HEAD' ? null : file, { status, headers });
} });
console.log(`Cellarium: ${server.url}`);
