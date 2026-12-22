import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Dialog } from './Dialog';
import {
  CHAT_MODELS, EMBEDDING_MODEL, endpoint, limits, localPage, planChat, planSearch, sendPlan,
  type DocumentText, type Plan, type Reply, type Target, type Task,
} from './models';
import { limits as notebookLimits, type Note } from './notebook';

type Connection = Target & { preset: string };
export type Settings = { chat: Connection; search: Connection };
export const defaultSettings: Settings = {
  chat: { port: '8000', preset: CHAT_MODELS[0].id, model: CHAT_MODELS[0].id },
  search: { port: '8000', preset: EMBEDDING_MODEL.id, model: EMBEDDING_MODEL.id },
};

type Props = {
  notes: Note[]; selectedText: string; settings: Settings; configure: (settings: Settings) => void;
  openNote: (id: string) => void; saveNote: (title: string, body: string, model: string) => void; close: () => void;
};

function Adapter({ search, config, update }: { search: boolean; config: Connection; update: (config: Connection) => void }) {
  const options = search ? [EMBEDDING_MODEL] : CHAT_MODELS;
  const preset = options.find(option => option.id === config.preset);
  return <>
    <div className="study-config">
      <div>
        <label htmlFor="study-preset">Model preset</label>
        <select id="study-preset" value={config.preset} onChange={event => {
          update({ ...config, model: event.target.value, preset: event.target.value });
        }}>
          {options.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
          <option value="">Other local {search ? 'embedding' : 'chat'} model</option>
        </select>
      </div>
      <div>
        <label htmlFor="study-port">Local port</label>
        <input id="study-port" type="text" inputMode="numeric" list="study-ports" autoComplete="off" value={config.port}
          onChange={event => update({ ...config, port: event.target.value })}/>
        <datalist id="study-ports">
          <option value="8000">Compatible server</option>
          <option value="1234">LM Studio</option>
          <option value="11434">Ollama</option>
        </datalist>
      </div>
    </div>
    <label htmlFor="study-model">Model ID on your server</label>
    <input id="study-model" autoComplete="off" maxLength={160} value={config.model} placeholder="Enter the served model ID"
      onChange={event => update({ ...config, model: event.target.value })}/>
    {preset && <div className="study-access">
      <a href={'https://huggingface.co/' + preset.id} target="_blank" rel="noreferrer">Request access <ArrowUpRight size={14}/></a>
      <a href="https://developers.google.com/health-ai-developer-foundations/terms" target="_blank" rel="noreferrer">HAI-DEF terms <ArrowUpRight size={14}/></a>
    </div>}
    <details className="study-setup">
      <summary>Local server setup</summary>
      <p>Use a separately installed OpenAI-compatible server on 127.0.0.1. The notebook only sends text. It never installs or starts a model.</p>
      <p>Choose an approved model and enter its served ID and port. Common ports include 1234 for LM Studio and 11434 for Ollama. Model support varies by server.</p>
      <p>The server must support {search ? 'batched text at /v1/embeddings' : 'messages at /v1/chat/completions'} and allow this browser origin. If file access is blocked, open the notebook through the local web app.</p>
      {config.preset === CHAT_MODELS[2].id && <p>The LiteRT-LM preset needs an external compatible server. Cellarium cannot open a .litertlm file directly.</p>}
      {search && preset && <p>The biomedical preset adds query and document prefixes. Use the other model setting if the server already adds these.</p>}
    </details>
  </>;
}

function SearchInputs({ notes, query, setQuery, selected, setSelected }: {
  notes: Note[]; query: string; setQuery: (value: string) => void;
  selected: DocumentText[]; setSelected: (notes: DocumentText[]) => void;
}) {
  return <>
    <label htmlFor="study-query">Question or search phrase</label>
    <input id="study-query" autoComplete="off" maxLength={limits.query} value={query} onChange={event => setQuery(event.target.value)}/>
    <fieldset className="study-documents">
      <legend>Include up to {limits.documents} notes</legend>
      <p>Each selected title and the first {limits.document.toLocaleString('en-US')} characters enter the preview. Edit the passages before sending.</p>
      <div className="study-choices">
        {notes.map(note => {
          const checked = selected.some(item => item.id === note.id);
          return <label key={note.id}>
            <input type="checkbox" checked={checked} disabled={!note.body.trim() || (!checked && selected.length >= limits.documents)}
              onChange={() => {
                if (checked) setSelected(selected.filter(doc => doc.id !== note.id));
                else setSelected([...selected, {
                  title: note.title, id: note.id, body: note.body.slice(0, limits.document).replace(/[\uD800-\uDBFF]$/, ''),
                }]);
              }}/>
            {note.title.trim() || 'Untitled note'}{!note.body.trim() && ' (empty)'}
          </label>;
        })}
      </div>
    </fieldset>
    {selected.map((doc, index) => <details className="study-passage" key={doc.id}>
      <summary>Edit passage {index + 1} · {doc.title || 'Untitled note'}</summary>
      <textarea rows={3} autoComplete="off" aria-label={'Passage ' + (index + 1)} value={doc.body} maxLength={limits.document}
        onChange={event => setSelected(selected.map(item => item === doc ? { ...doc, body: event.target.value } : item))}/>
    </details>)}
  </>;
}

function Answer({ reply, plan, notes, openNote, saveNote }: Pick<Props, 'notes' | 'openNote' | 'saveNote'> & { reply: Reply; plan: Plan }) {
  if ('matches' in reply) return <>
    <p>Cosine similarity ranks the chosen passages for this query. It does not measure scientific accuracy.</p>
    <ol className="study-matches">
      {reply.matches.map(match => <li key={match.id}>
        <button onClick={() => openNote(match.id)}>
          <span>{notes.find(note => note.id === match.id)?.title || 'Untitled note'}</span>
          <b>{match.similarity.toFixed(3)}</b>
        </button>
      </li>)}
    </ol>
  </>;
  const full = notes.length >= notebookLimits.notes;
  return <>
    <p>Unverified model draft. Check each claim against the original material before using it. Never rely on this output for patient care.</p>
    <pre className="study-draft">{reply.text}</pre>
    {full && <p>Copy the text manually. This project has reached its note limit.</p>}
    <button className="primary" disabled={full}
      onClick={() => saveNote(plan.task === 'quiz' ? 'Recall questions' : 'Study explanation', reply.text, plan.model)}>
      Save draft as a new note
    </button>
  </>;
}

function Review({ plan }: { plan: Plan }) {
  const body = JSON.parse(plan.json);
  const passages: string[] = plan.task === 'related' ? body.input : [body.messages[1].content];
  return <>
    <p>Requested model <code>{plan.model}</code><br/>POST to <code>{endpoint(plan)}</code></p>
    <div tabIndex={0} role="region" aria-label="Text being sent" className="study-preview">
      {passages.map((passage, index) => <p key={index}>{passage}</p>)}
    </div>
    <details className="study-payload">
      <summary>Full JSON request</summary>
      <pre tabIndex={0} aria-label="Exact JSON request">{plan.json}</pre>
    </details>
  </>;
}

export function ModelTools({ notes, selectedText, settings, configure, openNote, saveNote, close }: Props) {
  const [task, setTask] = useState<Task>('explain');
  const [passage, setPassage] = useState(selectedText);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<DocumentText[]>([]);
  const [plan, setPlan] = useState<Plan>();
  const [key, setKey] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<Reply>();
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const local = typeof window !== 'undefined' && localPage(window.location);
  const search = task === 'related';
  const configKey = search ? 'search' : 'chat';
  const config = settings[configKey];
  const tooLong = !search && passage.length > limits.excerpt;
  useEffect(() => () => { controller.current?.abort(); }, []);

  function review() {
    setError('');
    try {
      setPlan(task === 'related'
        ? planSearch(config, query, selected, config.preset === EMBEDDING_MODEL.id)
        : planChat(config, task, passage));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Check the model settings and selected text.');
    }
  }

  async function send() {
    if (!local || !plan || !confirmed || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setError('');
    setConfirmed(false);
    setPending(true);
    setKey('');
    const timeout = setTimeout(() => request.abort('timeout'), 90000);
    try {
      const result = await sendPlan(plan, key, request.signal);
      if (!request.signal.aborted) setReply(result);
    } catch (reason) {
      if (request.signal.aborted) {
        setError(request.signal.reason === 'timeout' ? 'No answer within 90 seconds.' : 'Stopped waiting for a response.');
      } else {
        setError(reason instanceof Error ? reason.message : 'Unable to read a reply.');
      }
    } finally {
      clearTimeout(timeout);
      controller.current = null;
      setPending(false);
    }
  }

  function edit() {
    setPlan(undefined);
    setReply(undefined);
    setError('');
    setKey('');
    setConfirmed(false);
  }

  return <Dialog wide close={close} title={reply ? (search ? 'Related notes' : 'Study draft') : plan ? 'Review this request' : 'Local study tools'}>
    <div className="study-tools">
      {!plan && <>
        <p>Use a separate local model. Review the text and server before sending.</p>
        {!local && <p className="study-danger">Open the Mac notebook or a local web preview to send requests. Public pages cannot contact your server.</p>}
        <label htmlFor="study-task">Task</label>
        <select id="study-task" value={task} onChange={event => { setTask(event.target.value as Task); setError(''); }}>
          <option value="explain">Explain a passage</option>
          <option value="quiz">Make a recall quiz</option>
          <option value="related">Find related notes</option>
        </select>
        {search
          ? <SearchInputs notes={notes} query={query} setQuery={setQuery} selected={selected} setSelected={setSelected}/>
          : <>
            <label htmlFor="study-passage">Passage to review</label>
            <textarea id="study-passage" autoComplete="off" rows={4} value={passage} placeholder="Paste de-identified study material"
              onChange={event => setPassage(event.target.value)}/>
            {tooLong && <p className="study-danger">Shorten the passage to {limits.excerpt} characters. Your original note stays intact.</p>}
          </>}
        <Adapter search={search} config={config} update={next => configure({ ...settings, [configKey]: next })}/>
      </>}
      {plan && !reply && <>
        <Review plan={plan}/>
        <p>Use a trusted local server. A server may log requests or forward them to a cloud provider. Never send patient details or private material.</p>
        {!pending && <>
          <label htmlFor="study-key">Local bearer key (optional)</label>
          <input type="password" id="study-key" autoComplete="off" value={key} maxLength={2048}
            onChange={event => { setKey(event.target.value); setConfirmed(false); }} placeholder="Used once, in the authorization header"/>
          <label className="study-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/>
            I reviewed this text and destination. The server runs locally and the text has no patient information.
          </label>
        </>}
      </>}
      {plan && reply && <>
        <p>Requested model <code>{plan.model}</code></p>
        <Answer reply={reply} plan={plan} notes={notes} openNote={openNote} saveNote={saveNote}/>
      </>}
      {error && <p role="alert" className="study-danger">{error}</p>}
      <div className="study-actions">
        {pending ? <>
          <span role="status">Waiting for the local server…</span>
          <button onClick={() => controller.current?.abort()}>Cancel request</button>
        </> : <>
          {!plan && <button className="primary" disabled={!local || tooLong} onClick={review}>Review request</button>}
          {plan && !reply && <button className="primary" disabled={!confirmed} onClick={send}>Send once to local server</button>}
          {plan && <button onClick={edit}>{reply ? 'New request' : 'Back to settings'}</button>}
          <button className="study-quiet" onClick={close}>Close</button>
        </>}
      </div>
    </div>
  </Dialog>;
}
