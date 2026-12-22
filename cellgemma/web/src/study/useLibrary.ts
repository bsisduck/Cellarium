import { useEffect, useReducer, useRef, useState } from 'react';
import { openLibrary, startProject, STORAGE_CONFLICT, STORAGE_KEY, updateLibrary, type Project } from './notebook';

const STORAGE_ERROR = 'This browser could not save the notebook. Export each project to keep your edits.';

type Backups = { unsaved: string[]; pending?: string };
type BackupEvent =
  | { type: 'edit'; existing: string[]; changed?: string }
  | { type: 'reset'; unsaved: string[] }
  | { type: 'offer' | 'confirm'; id: string }
  | { type: 'dismiss' };

// Triggering a browser download does not prove a file was written. A confirmation
// is valid only for the offered project, until the notebook changes again.
export function trackBackups(state: Backups, event: BackupEvent): Backups {
  const { unsaved } = state;
  switch (event.type) {
    case 'edit': return { unsaved: event.existing.filter(id => id === event.changed || unsaved.includes(id)) };
    case 'reset': return { unsaved: event.unsaved };
    case 'offer': return unsaved.includes(event.id) ? { unsaved, pending: event.id } : { unsaved };
    case 'confirm': return state.pending === event.id ? { unsaved: unsaved.filter(id => id !== event.id) } : state;
    case 'dismiss': return { unsaved };
  }
}

export function useLibrary() {
  const [projects, setProjects] = useState<Project[]>(() => [startProject()]);
  const [autosave, setAutosave] = useState(false);
  const [problem, setProblem] = useState('');
  const [{ unsaved, pending }, backup] = useReducer(trackBackups, { unsaved: [] });
  const previous = useRef<string | null>(null);

  useEffect(() => {
    try {
      const library = openLibrary(localStorage);
      if (library) {
        setProjects(library.projects);
        previous.current = library.raw;
        setAutosave(true);
      }
    } catch {
      try {
        previous.current = localStorage.getItem(STORAGE_KEY);
        setProblem('The browser copy is unreadable. It has been left in place.');
      } catch {
        setProblem('Browser storage is unavailable. Use project exports to keep your notes.');
      }
    }
  }, []);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if ((event.key === STORAGE_KEY || event.key === null) && previous.current !== event.newValue) {
        if (autosave) backup({ type: 'reset', unsaved: projects.map(p => p.id) });
        setAutosave(false);
        setProblem(STORAGE_CONFLICT);
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [projects, autosave]);

  useEffect(() => {
    if (!unsaved.length) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved.length]);

  function save(next: Project[] | null) {
    try {
      previous.current = updateLibrary(localStorage, previous.current, next);
      setAutosave(next !== null);
      setProblem('');
      backup({ type: 'reset', unsaved: next ? [] : projects.map(project => project.id) });
      return true;
    } catch (error) {
      setAutosave(false);
      setProblem(error instanceof Error && error.message === STORAGE_CONFLICT ? STORAGE_CONFLICT :
        next ? STORAGE_ERROR : 'This browser could not remove the saved copy. Review site storage in your browser.');
      return false;
    }
  }

  function replace(next: Project[], changed?: string) {
    setProjects(next);
    if (autosave && save(next)) return;
    backup({ type: 'edit', existing: next.map(p => p.id), changed });
  }

  return {
    projects, replace, autosave, problem,
    hasCopy: previous.current !== null,
    conflicting: problem === STORAGE_CONFLICT,
    enable: () => save(projects),
    forget: () => save(null),
    pending,
    offerConfirmation: (id: string) => backup({ type: 'offer', id }),
    confirmExport: (id: string) => backup({ type: 'confirm', id }),
    dismissConfirmation: () => backup({ type: 'dismiss' }),
  };
}
