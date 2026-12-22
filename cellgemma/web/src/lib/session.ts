import { makeDemo } from './demo';
import type { Result } from './types';

export type Run = { id: number; result: Result; source: 'example' | 'import' | 'local' };
export type Session = { runs: Run[]; active: number; next: number };

export function initialSession(): Session {
  return { runs: [{ id: 1, result: makeDemo(), source: 'example' }], active: 1, next: 2 };
}

export function addRun(session: Session, result: Result, source: Run['source']): Session {
  if (source === 'example') {
    const existing = session.runs.find(run => run.source === 'example' && run.result.perturbation === result.perturbation);
    if (existing) return { ...session, active: existing.id };
  }
  const run = { id: session.next, result, source };
  const all = [run, ...session.runs];
  // Retain every built-in example independently of the eight run slots.
  // Importing older files must never silently evict the last local prediction.
  const stored = all.filter(r => r.source !== 'example');
  const lastLocal = stored.find(r => r.source === 'local');
  const discard = stored.length > 8 ? stored.reverse().find(r => r !== lastLocal) : null;
  return { runs: all.filter(r => r !== discard), active: run.id, next: run.id + 1 };
}

export function runName(result: Result) {
  if (result.mode === 'demo') return result.perturbation;
  const name = result.perturbation.split(/\r?\n/, 1)[0].replace(/^Drug name:\s*/i, '').trim();
  return name || (result.kind === 'drug' ? 'Drug response' : 'Gene knockdown');
}
