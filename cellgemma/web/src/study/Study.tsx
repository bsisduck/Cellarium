import { useRef, useState } from 'react';
import { BookOpen, Download, FolderPlus, GraduationCap, HardDrive, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { download } from '../lib/demo';
import { MAX_RESULT_BYTES } from '../lib/results';
import type { Result } from '../lib/types';
import { CaptureReview } from './CaptureReview';
import { Dialog } from './Dialog';
import { defaultSettings, ModelTools } from './ModelTools';
import { ResultNote } from './ResultNote';
import { useLibrary } from './useLibrary';
import {
  attachResult, blankNote, exportProject, findNotes, importProject, limits, MAX_PROJECT_BYTES, newProject,
  snapshotLabel, unusedName, type Note, type Project, type Snapshot,
} from './notebook';
import './study.css';

export type Capture = { result: Result; gene: string };

type Modal =
  | { type: 'create' | 'rename' | 'deleteProject' | 'deleteNote' | 'storage' | 'removeSnapshot' }
  | { type: 'import'; incoming: Project }
  | { type: 'models'; selectedText: string }
  | { type: 'attach'; snapshot: Snapshot };

function StoragePanel({ library, close }: { library: ReturnType<typeof useLibrary>; close: () => void }) {
  return <Dialog title="Notebook storage" close={close}>
    {library.problem && <p className="study-danger" role="alert">{library.problem}</p>}
    {library.autosave
      ? <p>This browser saves every project and edit on this device. Removing the saved copy keeps the open notes in this tab until you close it.</p>
      : <p>This tab holds your working copy. Download a project before closing or reloading the page to keep your notes.</p>}
    <p>Browser saving keeps all projects, sources and snapshots in unencrypted local storage. Anyone using this browser profile may see them.</p>
    <p>Clearing site data, moving the app or using private browsing can remove access. Keep separate backups and leave patient information out.</p>
    <div className="study-actions">
      {library.hasCopy && <button className="study-danger" disabled={library.conflicting}
        onClick={() => { if (library.forget()) close(); }}>Remove browser copy</button>}
      {!library.hasCopy && <button className="primary" disabled={library.conflicting}
        onClick={() => { if (library.enable()) close(); }}>Save all projects here</button>}
      <button onClick={close}>Close</button>
    </div>
  </Dialog>;
}

function ProjectPanel({ existing, submit, remove, close }: {
  existing?: Project; submit: (name: string) => void; remove: () => void; close: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  return <Dialog title={existing ? 'Edit project' : 'New project'} close={close}>
    <form onSubmit={event => { event.preventDefault(); if (name.trim()) submit(name.trim()); }}>
      <label htmlFor="study-project-name">Project name</label>
      <input id="study-project-name" autoFocus autoComplete="off" maxLength={limits.name} value={name}
        onChange={event => setName(event.target.value)} placeholder="e.g. Journal club"/>
      <div className="study-actions">
        <button type="submit" className="primary" disabled={!name.trim()}>{existing ? 'Rename' : 'Create project'}</button>
        {existing && <button type="button" className="study-danger" onClick={remove}>Delete project</button>}
      </div>
    </form>
  </Dialog>;
}

function Confirm({ title, text, action, confirm, close, danger = false }: {
  title: string; text: string; action: string; confirm: () => void; close: () => void; danger?: boolean;
}) {
  return <Dialog title={title} close={close}>
    <p>{text}</p>
    <div className="study-actions">
      <button onClick={close}>Cancel</button>
      <button className={danger ? 'study-danger' : 'primary'} onClick={() => { confirm(); close(); }}>{action}</button>
    </div>
  </Dialog>;
}

export function Study({ capture, clearCapture }: { capture?: Capture; clearCapture?: () => void } = {}) {
  const library = useLibrary();
  const { projects, replace } = library;
  const [projectId, setProjectId] = useState('');
  const [noteId, setNoteId] = useState('');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<Modal | null>(null);
  const [settings, configure] = useState(defaultSettings);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  const resultInput = useRef<HTMLInputElement>(null);
  const project = projects.find(p => p.id === projectId) ?? projects[0];
  const note = project.notes.find(n => n.id === noteId) ?? project.notes[0];
  const visible = findNotes(project, query);
  const words = note.body.trim() ? note.body.trim().split(/\s+/).length : 0;
  const canAdd = projects.length < limits.projects;
  const close = () => setModal(null);
  const chooseProject = (id: string) => {
    library.dismissConfirmation();
    setProjectId(id); setNoteId(''); setQuery(''); setError('');
  };
  const changeProject = (next: Project) => replace(projects.map(p => p === project ? next : p), project.id);
  const edit = (patch: Partial<Note>) => changeProject({
    ...project, notes: project.notes.map(n => n === note ? { ...n, ...patch } : n),
  });

  function add(next: Project) {
    replace([{ ...next, name: unusedName(next.name, projects) }, ...projects], next.id);
    chooseProject(next.id);
  }

  function addNote() {
    const next = blankNote();
    changeProject({ ...project, notes: [next, ...project.notes] });
    setQuery('');
    setNoteId(next.id);
    requestAnimationFrame(() => titleField.current?.focus());
  }

  function saveCapture(destination: Project, draft: Omit<Note, 'id'>) {
    const next = { ...blankNote(), ...draft };
    replace(projects.map(p => p === destination ? { ...p, notes: [next, ...p.notes] } : p), destination.id);
    chooseProject(destination.id);
    setNoteId(next.id);
    requestAnimationFrame(() => noteField.current?.focus());
  }

  function study() {
    const field = noteField.current!;
    const selectedText = field.selectionStart !== field.selectionEnd
      ? field.value.slice(field.selectionStart, field.selectionEnd) : field.value;
    setModal({ type: 'models', selectedText });
  }

  function saveDraft(title: string, text: string, model: string) {
    const next = {
      ...blankNote(), title,
      body: 'Unverified model draft for study only.\n\n' + text,
      sources: 'Requested model ' + model + '. Check against “' + (note.title.trim() || 'Untitled note') + '” and original sources.',
    };
    changeProject({ ...project, notes: [next, ...project.notes] });
    setQuery('');
    setNoteId(next.id);
    close();
  }

  function deleteNote() {
    const rest = project.notes.filter(n => n !== note);
    changeProject({ ...project, notes: rest.length ? rest : [blankNote()] });
    setNoteId('');
    setQuery('');
  }

  function deleteProject() {
    const rest = projects.filter(p => p !== project);
    replace(rest.length ? rest : [newProject('My project')]);
    chooseProject('');
  }

  async function loadFile(file: File | undefined, type: 'import' | 'attach') {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      if (file.size > (type === 'attach' ? MAX_RESULT_BYTES : MAX_PROJECT_BYTES)) {
        throw new Error(type === 'attach' ? 'Result files must be under 16 MB.' : 'Project files must be under 96 MB.');
      }
      const text = await file.text();
      setModal(type === 'import' ? { type, incoming: importProject(text) } : { type, snapshot: attachResult(text) });
    } catch (reason) {
      setError(reason instanceof Error && !(reason instanceof DOMException) ? reason.message : 'Unable to open the selected file.');
    } finally { setBusy(false); }
  }

  const keep = library.autosave ? ' This browser saves the new data automatically.' : '';
  return <section className="study" aria-label="Study notebook" spellCheck={false} autoCorrect="off">
    <header className="study-heading">
      <div>
        <h1>Study notebook</h1>
        <p>For learning and research. Keep patient information out.</p>
      </div>
      <div className="study-actions">
        <button className="study-quiet" onClick={() => setModal({ type: 'storage' })} aria-haspopup="dialog">
          <HardDrive size={16}/>{library.autosave ? 'Saved in browser' : 'This tab only'}
        </button>
        <button disabled={busy || !canAdd} onClick={() => projectInput.current?.click()}><Upload size={15}/>Import project</button>
        <button className="primary" ref={exportButton} onClick={() => {
          setError('');
          try {
            download('cellarium-study.json', exportProject(project), 'application/json');
            library.offerConfirmation(project.id);
          } catch {
            library.dismissConfirmation();
            setError('The export could not start. Keep this tab open and check your browser’s download settings.');
          }
        }}><Download size={15}/>Export project</button>
      </div>
    </header>
    {library.pending === project.id && <div className="study-export">
      <p role="status">Confirm only after you find the latest JSON copy of “{project.name}” on your device.</p>
      <div className="study-actions">
        <button onClick={() => {
          library.confirmExport(project.id);
          exportButton.current?.focus();
        }}>I saved a copy</button>
        <button className="study-quiet" onClick={() => {
          library.dismissConfirmation();
          exportButton.current?.focus();
        }}>Keep editing</button>
      </div>
    </div>}
    <input type="file" accept=".json,application/json" hidden ref={projectInput} aria-label="Study or Mac project JSON"
      onChange={event => { void loadFile(event.target.files?.[0], 'import'); event.target.value = ''; }}/>
    <input type="file" accept=".json,application/json" hidden ref={resultInput} aria-label="Result JSON"
      onChange={event => { void loadFile(event.target.files?.[0], 'attach'); event.target.value = ''; }}/>
    {library.problem && <p role="alert" className="study-alert">{library.problem}</p>}
    {busy && <p role="status">Reading the selected file…</p>}
    {error && <p role="alert" className="study-alert">{error} <button onClick={() => setError('')}>Dismiss</button></p>}
    <div className="study-layout" inert={busy}>
      <nav className="study-index" aria-label="Projects and notes">
        <div className="study-between">
          <label htmlFor="study-project">Project</label>
          <button className="study-quiet" disabled={!canAdd} onClick={() => setModal({ type: 'create' })}>
            <FolderPlus size={16}/>New project
          </button>
        </div>
        <div className="study-between">
          <select id="study-project" value={project.id} onChange={event => chooseProject(event.target.value)}>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="study-icon" title="Edit project" aria-label="Edit project" onClick={() => setModal({ type: 'rename' })}>
            <Pencil size={15}/>
          </button>
        </div>
        {!canAdd && <p>Export and remove a project to make room.</p>}
        <div className="study-search">
          <Search size={16}/>
          <input type="search" aria-label="Search notes and sources" autoComplete="off" value={query} placeholder="Search notes and sources"
            onChange={event => setQuery(event.target.value)}/>
        </div>
        <div className="study-between">
          <h2>Notes <small>{visible.length}</small></h2>
          <button className="study-quiet" onClick={addNote} disabled={project.notes.length >= limits.notes}><Plus size={16}/>New note</button>
        </div>
        {project.notes.length >= limits.notes && <p>This project has reached 60 notes.</p>}
        {visible.length > 0 && <select className="study-jump" aria-label="Open note"
          value={visible.includes(note) ? note.id : ''} onChange={event => setNoteId(event.target.value)}>
          <option value="" disabled>Choose a note</option>
          {visible.map(n => <option key={n.id} value={n.id}>{n.title.trim() || 'Untitled note'}</option>)}
        </select>}
        <div className="study-notes">
          {visible.map(n => <button key={n.id} aria-current={n === note ? 'true' : undefined}
            className="study-note" onClick={() => setNoteId(n.id)}>
            <strong>{n.title.trim() || 'Untitled note'}</strong>
            <span>{n.body.trim() || (n.snapshot ? snapshotLabel(n.snapshot) : 'Blank note')}</span>
          </button>)}
        </div>
        {!visible.length && <p>No matching notes. <button className="study-quiet" onClick={() => setQuery('')}>Clear search</button></p>}
      </nav>
      <section className="study-editor" aria-label="Note editor" key={note.id}>
        <div className="study-between">
          <span>{words} {words === 1 ? 'word' : 'words'}</span>
          <div className="study-actions">
            <button className="study-quiet" onClick={study} aria-haspopup="dialog"><GraduationCap size={17}/>Study tools</button>
            <button className="study-icon" aria-label="Delete note" title="Delete note" onClick={() => setModal({ type: 'deleteNote' })}>
              <Trash2 size={16}/>
            </button>
          </div>
        </div>
        <textarea aria-label="Note title" className="study-title" rows={1} autoComplete="off" ref={titleField} value={note.title}
          maxLength={limits.title} placeholder="Untitled note" onChange={event => edit({ title: event.target.value.replace(/[\n\r]+/g, ' ') })}
          onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); noteField.current?.focus(); } }}/>
        <textarea aria-label="Note text" autoComplete="off" ref={noteField} className="study-body" value={note.body} maxLength={limits.body}
          placeholder="Write an observation, a question or a summary…" onChange={event => edit({ body: event.target.value })}/>
        {note.body.length > limits.body - 500 && <small>{limits.body - note.body.length} characters remaining</small>}
        <label htmlFor="study-sources"><BookOpen size={16}/>Sources</label>
        <textarea id="study-sources" autoComplete="off" rows={2} placeholder="Paper title, DOI, page or source details" maxLength={limits.sources}
          value={note.sources} onChange={event => edit({ sources: event.target.value })}/>
      </section>
      <ResultNote key={note.id + '-result'} snapshot={note.snapshot} attach={() => resultInput.current?.click()}
        detach={() => setModal({ type: 'removeSnapshot' })}/>
    </div>
    {capture && <CaptureReview capture={capture} projects={projects} active={project} autosave={library.autosave}
      accept={saveCapture} cancel={() => clearCapture?.()}/>}
    {modal?.type === 'storage' && <StoragePanel library={library} close={close}/>}
    {modal?.type === 'models' && <ModelTools notes={project.notes} selectedText={modal.selectedText} settings={settings}
      configure={configure} openNote={id => { setNoteId(id); setQuery(''); close(); }} saveNote={saveDraft} close={close}/>}
    {(modal?.type === 'create' || modal?.type === 'rename') &&
      <ProjectPanel close={close} existing={modal.type === 'rename' ? project : undefined}
        remove={() => setModal({ type: 'deleteProject' })} submit={name => {
          if (modal.type === 'create') add(newProject(name));
          else changeProject({ ...project, name: unusedName(name, projects.filter(p => p !== project)) });
          close();
        }}/>}
    {modal?.type === 'deleteProject' && <Confirm close={close} danger title="Delete this project?"
      text={'This removes “' + project.name + '” and all its notes and snapshots. Download a copy first to keep them.'}
      action="Delete project" confirm={deleteProject}/>}
    {modal?.type === 'deleteNote' && <Confirm close={close} danger title="Delete this note?"
      text={'This removes “' + (note.title || 'Untitled note') + '” and its attachments from this project.'}
      action="Delete note" confirm={deleteNote}/>}
    {modal?.type === 'removeSnapshot' && <Confirm close={close} danger title="Remove this snapshot?"
      text="Your note and original result file will stay intact." action="Remove snapshot" confirm={() => edit({ snapshot: undefined })}/>}
    {modal?.type === 'import' && <Confirm close={close} title="Import as a new project?"
      text={'“' + unusedName(modal.incoming.name, projects) + '” contains ' + modal.incoming.notes.length +
        (modal.incoming.notes.length === 1 ? ' note. ' : ' notes. ') +
        'Each run keeps up to five genes. Keep the original file for full results.' + keep}
      action="Import project" confirm={() => add(modal.incoming)}/>}
    {modal?.type === 'attach' && <Confirm close={close} title={note.snapshot ? 'Replace this snapshot?' : 'Attach to this note?'}
      text={snapshotLabel(modal.snapshot) + (modal.snapshot.truncated ? ' with partial output. ' : '. ') +
        'This keeps ' + modal.snapshot.rows.length + ' of ' + modal.snapshot.count + ' genes ranked by absolute total change.' + keep}
      action="Attach snapshot" confirm={() => edit({ snapshot: modal.snapshot })}/>}
  </section>;
}
