import { join } from 'node:path';
const repo = join(import.meta.dir, '../../..');
const python = join(repo, '.venv/bin/python');
if (!await Bun.file(python).exists()) throw new Error('Create .venv and install cellgemma/requirements.txt first. See README.md.');
if (!await Bun.file(join(import.meta.dir, '../dist/index.html')).exists()) {
  const build = Bun.spawn(['bun', 'run', 'build'], { cwd: join(import.meta.dir, '..'), stdout: 'inherit', stderr: 'inherit' });
  if (await build.exited !== 0) process.exit(1);
}
const engine = Bun.spawn([python, '-m', 'cellgemma.engine.server'], { cwd: repo, stdout: 'inherit', stderr: 'inherit', env: process.env });
const web = Bun.spawn(['bun', 'run', 'server.ts'], { cwd: join(import.meta.dir, '..'), stdout: 'inherit', stderr: 'inherit' });
let stopping = false;
function stop() { if (stopping) return; stopping = true; engine.kill(); web.kill(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
const code = await Promise.race([engine.exited, web.exited]); stop(); await Promise.all([engine.exited, web.exited]); process.exit(code);
