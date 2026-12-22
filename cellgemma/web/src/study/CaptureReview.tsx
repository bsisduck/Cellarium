import { useMemo, useState } from 'react';
import { Dialog } from './Dialog';
import { limits, previewCapture, type Project } from './notebook';
import type { Capture } from './Study';

export function CaptureReview({ capture, projects, active, autosave, accept, cancel }: {
  capture: Capture;
  projects: Project[];
  active: Project;
  autosave: boolean;
  accept: (project: Project, note: ReturnType<typeof previewCapture>) => void;
  cancel: () => void;
}) {
  const [projectId, setProjectId] = useState('');
  const [closed, setClosed] = useState(false);
  const draft = useMemo(() => {
    try { return previewCapture(capture.result, capture.gene); }
    catch { return null; }
  }, [capture.result, capture.gene]);
  const destination = projects.find(project => project.id === projectId) ?? active;
  const full = destination.notes.length >= limits.notes;

  function close() {
    setClosed(true);
    cancel();
  }

  if (closed) return null;
  if (!draft) return <Dialog title="Unable to save this result" close={close}>
    <p role="alert">The run or gene could not be verified. Select a gene from a valid result in the workspace.</p>
    <div className="study-actions"><button onClick={close}>Close</button></div>
  </Dialog>;
  return <Dialog title="Save to Study?" close={close}>
    <label htmlFor="study-destination">Destination project</label>
    <select id="study-destination" value={destination.id} onChange={event => setProjectId(event.target.value)}>
      {projects.map(project => <option key={project.id} value={project.id}>
        {project.name}{project.notes.length >= limits.notes ? ' (full)' : ''}
      </option>)}
    </select>
    {full && <p className="study-danger" role="alert">This project is full. Choose another project or make room in Study.</p>}
    <section className="study-capture" aria-label="New note preview">
      <h3>{draft.title}</h3>
      {draft.snapshot.truncated && <p className="study-danger">Partial output. Generation stopped early.</p>}
      {draft.snapshot.rows[0].expression < 0 && <p className="study-danger">This decoder estimate is below zero.</p>}
      <p>{draft.body}</p>
      <p>{draft.sources}</p>
    </section>
    <p>Only this note and its single-gene snapshot will be added. {autosave
      ? 'Browser saving is on. The note will be stored unencrypted in this browser.'
      : 'The note stays in this tab until you export or enable browser saving.'}</p>
    <div className="study-actions">
      <button onClick={close}>Cancel</button>
      <button className="primary" disabled={full} onClick={() => {
        if (full || closed) return;
        accept(destination, draft);
        close();
      }}>Save note</button>
    </div>
  </Dialog>;
}
