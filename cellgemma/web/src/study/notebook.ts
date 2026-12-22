import { makeDemo } from '../lib/demo';
import { datasetFor, symbolPattern } from '../lib/experiment';
import { MODEL_UNITS, parseResultJSON, validateResult } from '../lib/results';
import type { Result, Row } from '../lib/types';

export const STORAGE_KEY = 'cellarium.study.v1';
export const STORAGE_CONFLICT = 'The browser copy changed in another tab. Export your edits before reloading.';
export const MAX_PROJECT_BYTES = 96_000_000;
export const limits = { projects: 24, notes: 60, name: 240, title: 150, body: 16000, sources: 2000, rows: 5 } as const;

export type Reading = Pick<Row, 'gene' | 'control' | 'baseline' | 'expression'>;
export type Snapshot = Pick<Result, 'mode' | 'kind' | 'dataset' | 'truncated' | 'units'> & {
  count: number;
  rows: Reading[];
  selection?: 'single';
};
export type Note = { id: string; title: string; body: string; sources: string; snapshot?: Snapshot };
export type Project = { id: string; name: string; notes: Note[] };

let serial = 0;
// Session IDs are for UI selection only. Exports never contain them.
function id() { return 'item-' + (++serial); }
export function blankNote(): Note { return { id: id(), title: '', body: '', sources: '' }; }
export function newProject(name: string): Project {
  return { id: id(), name: checkedText(name.trim(), limits.name, true), notes: [blankNote()] };
}

export function startProject(): Project {
  return {
    id: 'example', name: 'Example study',
    notes: [
      {
        id: 'references', title: 'Two ways to read a change',
        body: 'Which reference should I use?\n\nIn this fictional result, GENE_A starts at 3.0. The expected baseline is 3.2 and the example prediction is 5.1.\n\nThe total change from control is +2.1. The residual is smaller at +1.9 because the baseline already includes a shift of +0.2.\n\nWould the signs still agree if the prediction fell between the two references?',
        sources: 'Cellarium sample data, example compound A. Fictional values in arbitrary units.',
        snapshot: compact(makeDemo()),
      },
      {
        id: 'checks', title: 'Before comparing runs',
        body: 'Check the control, decoder, units and gene set before comparing two outputs.\n\nWhich other settings changed? Is either result partial? Can I tell which numbers came from measurements?',
        sources: '',
      },
      {
        id: 'evidence', title: 'Reading a paper',
        body: 'Question\nWhat is the paper trying to establish?\n\nEvidence\nWhich observations would support the claim?\n\nLimits\nWhat remains uncertain? What would count as independent validation?',
        sources: '',
      },
    ],
  };
}

export function findNotes(project: Project, query: string) {
  const keyword = query.trim().toLowerCase();
  return project.notes.filter(note => !keyword || [
    note.title || 'Untitled note', note.body, note.sources, ...(note.snapshot?.rows.map(r => r.gene) ?? []),
  ].some(text => text.toLowerCase().includes(keyword)));
}

export function unusedName(name: string, projects: Project[]) {
  const existing = new Set(projects.map(p => p.name.toLowerCase()));
  let candidate = name;
  for (let n = 2; existing.has(candidate.toLowerCase()); n++) {
    const suffix = ' (' + n + ')';
    candidate = name.slice(0, limits.name - suffix.length) + suffix;
  }
  return candidate;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkedText(value: unknown, length: number, required = false) {
  if (typeof value !== 'string' || value.length > length || (required && !value.trim())) {
    throw new Error('A project field is missing, invalid or too long.');
  }
  return value;
}

function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(Math.fround(value));
}

function checkedSnapshot(value: unknown): Snapshot {
  const invalid = 'This project contains an invalid result snapshot.';
  if (!record(value)) throw new Error(invalid);
  const { mode, kind, dataset, truncated, units, count, rows, selection } = value;
  if ((mode !== 'demo' && mode !== 'model') || (kind !== 'drug' && kind !== 'knockdown') ||
      (dataset !== 'synthetic' && dataset !== 'tahoe' && dataset !== 'k562') ||
      dataset !== (mode === 'demo' ? 'synthetic' : datasetFor(kind)) ||
      typeof units !== 'string' || units !== (mode === 'demo' ? 'arbitrary units' : MODEL_UNITS) ||
      typeof truncated !== 'boolean' || !numeric(count) || !Number.isInteger(count) ||
      count < (mode === 'demo' ? 1 : 10) || count > 30000 ||
      (selection !== undefined && selection !== 'single') ||
      !Array.isArray(rows) || rows.length !== (selection === 'single' ? 1 : Math.min(limits.rows, count))) throw new Error(invalid);
  const genes = new Set<string>();
  const readings = rows.map(row => {
    if (!record(row)) throw new Error(invalid);
    const { gene, control, baseline, expression } = row;
    if (typeof gene !== 'string' || !symbolPattern.test(gene) || genes.has(gene) ||
        !numeric(control) || control < 0 || control > 100 || !numeric(baseline) || baseline < 0 ||
        !numeric(expression)) throw new Error(invalid);
    genes.add(gene);
    return { gene, control, baseline, expression };
  });
  return { mode, kind, dataset, truncated, units, count, rows: readings, selection };
}

// Keep a reading aid, not a second dataset. Never carry the full input, raw model
// text, file path, control fingerprint or undocumented fields into the notebook.
function compact(result: Result): Snapshot {
  const { mode, kind, dataset, truncated, units, rows } = result;
  return checkedSnapshot({
    mode, kind, dataset, truncated, units, count: rows.length,
    rows: [...rows].sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, limits.rows),
  });
}

export function attachResult(text: string) { return compact(parseResultJSON(text)); }

export function decimal(value: number) {
  return Math.abs(value) >= 1e5 || (value !== 0 && Math.abs(value) < 0.0005)
    ? value.toExponential(2)
    : value.toFixed(3);
}

export function signed(value: number) { return (value > 0 ? '+' : '') + decimal(value); }

export function snapshotLabel(snapshot: Snapshot) {
  return snapshot.mode === 'demo' ? 'Synthetic example' : 'Unverified model output';
}

// Generate the entire preview from validated fields. Never interpolate free text
// from the source run, including its provenance, treatment or model path.
export function previewCapture(value: unknown, gene: string) {
  const { mode, kind, dataset, truncated, units, rows } = validateResult(value);
  const selected = rows.find(row => row.gene === gene);
  if (!selected) throw new Error('The selected gene is missing from this result.');
  const snapshot = checkedSnapshot({
    mode, kind, dataset, truncated, units, count: rows.length, rows: [selected], selection: 'single',
  });
  const { control, baseline, expression } = snapshot.rows[0];
  const title = selected.gene + ' · ' + snapshotLabel(snapshot) + (truncated ? ' (partial)' : '');
  const body = [
    'Control ' + decimal(control),
    'Mean baseline ' + decimal(baseline),
    'Prediction ' + decimal(expression),
    '',
    'Residual ' + signed(expression - baseline) + ' (prediction − baseline)',
    'Total change ' + signed(expression - control) + ' (prediction − control)',
  ].join('\n');
  const source = mode === 'demo'
    ? 'Fictional ' + kind + ' example in arbitrary units.'
    : dataset.toUpperCase() + ' ' + kind + ' output in normalized log1p units.';
  const sources = 'Cellarium workspace. ' + source + ' Selected 1 of ' + rows.length + ' genes.';
  return { title, body, sources, snapshot };
}

function readProject(input: unknown): Project {
  if (!record(input) || !Array.isArray(input.notes) || input.notes.length < 1 || input.notes.length > limits.notes) {
    throw new Error('A project must contain 1 to 60 notes.');
  }
  const name = checkedText(input.name, limits.name, true).trim();
  const notes = input.notes.map((note): Note => {
    if (!record(note)) throw new Error('This project contains an invalid note.');
    return {
      id: id(), title: checkedText(note.title, limits.title), body: checkedText(note.body, limits.body),
      sources: checkedText(note.sources, limits.sources),
      snapshot: note.snapshot === undefined ? undefined : checkedSnapshot(note.snapshot),
    };
  });
  return { id: id(), name, notes };
}

function projectData(project: Project) {
  return {
    name: project.name,
    notes: project.notes.map(({ title, body, sources, snapshot }) => ({ title, body, sources, snapshot })),
  };
}

export function exportProject(project: Project) {
  return JSON.stringify({ format: 'cellarium.study', version: 1, project: projectData(project) }, null, 2);
}

function parse(text: string): unknown {
  try { return JSON.parse(text); }
  catch { throw new Error('Choose a valid JSON project file.'); }
}

function importMacProject(input: Record<string, unknown>): Project {
  const { title, runs, notes } = input;
  if (typeof title !== 'string' || title.length > 240 || !title.trim() || Array.from(title).length > 120 ||
      typeof notes !== 'string' || notes.length > 200000 || Array.from(notes).length > 100000 ||
      !Array.isArray(runs) || runs.length > 8) throw new Error('Choose a valid version 1 Mac project.');
  // Split long native notes at scalar boundaries without dropping text.
  const parts = [''];
  for (const char of notes) {
    if (parts[parts.length - 1].length + char.length > limits.body) parts.push('');
    parts[parts.length - 1] += char;
  }
  const entries = parts.map((body, i) => ({
    ...blankNote(), body, title: parts.length > 1 ? 'Project notes (' + (i + 1) + '/' + parts.length + ')' : 'Project notes',
  }));
  for (const [i, run] of runs.entries()) {
    const result = validateResult(run);
    if (result.mode !== 'model') throw new Error('A native project can only include model runs.');
    entries.push({
      ...blankNote(), title: result.dataset.toUpperCase() + ' snapshot ' + (i + 1), snapshot: compact(result),
      sources: 'Imported from a Mac project. Keep the original file for full rows and provenance.',
    });
  }
  return { id: id(), name: title.trim(), notes: entries };
}

export function importProject(text: string): Project {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_PROJECT_BYTES) throw new Error('The project exceeds 96 MB.');
  const input = parse(text);
  if (record(input) && input.format === 'cellarium-project' && input.version === 1) return importMacProject(input);
  if (bytes > 8_000_000) throw new Error('Study projects must be under 8 MB.');
  if (!record(input) || input.format !== 'cellarium.study' || input.version !== 1) {
    throw new Error('Choose a Study or Mac project export. Use Attach result for a single run.');
  }
  return readProject(input.project);
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function openLibrary(storage: Store): { raw: string; projects: Project[] } | null {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  const data = parse(raw);
  if (!record(data) || data.version !== 1 || !Array.isArray(data.projects) ||
      !data.projects.length || data.projects.length > limits.projects) {
    throw new Error('This browser copy is unreadable.');
  }
  return { raw, projects: data.projects.map(readProject) };
}

// Detect stale tabs before writes or deletion. A quota error must leave the
// existing browser snapshot and the in-memory session available for recovery.
export function updateLibrary(storage: Store, previous: string | null, projects: Project[] | null) {
  if (storage.getItem(STORAGE_KEY) !== previous) {
    throw new Error(STORAGE_CONFLICT);
  }
  if (!projects) {
    storage.removeItem(STORAGE_KEY);
    return null;
  }
  const raw = JSON.stringify({ version: 1, projects: projects.map(projectData) });
  storage.setItem(STORAGE_KEY, raw);
  return raw;
}
