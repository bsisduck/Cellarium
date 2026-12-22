import { describe, expect, test } from 'bun:test';
import { CHAT_MODELS, EMBEDDING_MODEL, endpoint, localPage, planChat, planSearch, rankMatches, sendPlan } from './models';

const chat = { port: '8000', model: CHAT_MODELS[0].id };
const search = { port: '11434', model: EMBEDDING_MODEL.id };
const notes = [
  { id: 'private-id', title: 'Units', body: 'Use the same reference.' },
  { id: 'other-id', title: '', body: 'Check the denominator.' },
];

describe('Opt-in study models', () => {
  test('allows loopback requests only from the offline or local app', () => {
    for (const url of ['http://127.0.0.1:8000/', 'http://localhost:3000/study/', 'file:///study.html']) {
      expect(localPage(new URL(url))).toBe(true);
    }
    for (const url of ['https://example.org/study/', 'http://localhost.example/', 'https://127.0.0.1.example/', 'ftp://localhost', 'file://example.org/study.html']) {
      expect(localPage(new URL(url))).toBe(false);
    }
    for (const port of ['80', '70000', '0', '1e4', ' 8000', '9000@evil.org', '8080/other', '8767?key=x', '9999#', '9000\n']) {
      expect(() => planChat({ ...chat, port }, 'quiz', 'Reference')).toThrow('port');
    }
    for (const model of ['', 'bad model', '../not-a-model']) expect(() => planChat({ ...chat, model }, 'quiz', 'A')).toThrow();
  });

  test('only selected passages enter the request, without local identifiers', () => {
    const plan = planSearch(search, 'Which reference?', notes, true);
    expect(endpoint(plan)).toBe('http://127.0.0.1:11434/v1/embeddings');
    expect(plan.json).not.toContain('private-id');
    expect(JSON.parse(plan.json).input).toEqual([
      'task: search result | query: Which reference?',
      'title: Units | text: Use the same reference.',
      'title: none | text: Check the denominator.',
    ]);
    expect(JSON.parse(planSearch(search, 'Q', notes, false).json).input[0]).toBe('Q');
    for (const { id } of CHAT_MODELS) {
      const request = planChat({ ...chat, model: id }, 'explain', 'Selected');
      expect(endpoint(request)).toBe('http://127.0.0.1:8000/v1/chat/completions');
      expect(JSON.parse(request.json).messages[1]).toEqual({ role: 'user', content: 'Selected' });
    }
  });

  test('rejects empty or oversized text and repeated notes without silently trimming', () => {
    expect(() => planChat(chat, 'explain', '   ')).toThrow();
    expect(() => planChat(chat, 'quiz', 'x'.repeat(6001))).toThrow();
    expect(() => planSearch(search, 'Q', [], true)).toThrow();
    expect(() => planSearch(search, 'Q', [notes[1], notes[1]], true)).toThrow();
    expect(() => planSearch(search, 'Q', [{ ...notes[1], body: 'x'.repeat(3001) }], true)).toThrow();
  });

  test('compares by cosine, respecting server indices and negative matches', () => {
    expect(rankMatches(['a', 'b'], [
      { index: 2, embedding: [3, 0] }, { index: 1, embedding: [-2, 0] }, { index: 0, embedding: [1, 0] },
    ])).toEqual([{ id: 'b', similarity: 1 }, { id: 'a', similarity: -1 }]);
  });

  test('rejects gaps, repeated indices and invalid or incompatible vectors', () => {
    const q = { index: 0, embedding: [1, 0] };
    for (const rows of [[], [q], [q, q], [q, { ...q, index: 2 }], [q, { ...q, index: 0.5 }], [q, {}]]) {
      expect(() => rankMatches(['a'], rows)).toThrow('vectors');
    }
    for (const vector of [[2], [0, 0], [1, '2'], [1, NaN], [1, Infinity], [1, 2, 3], null, 'base64']) {
      expect(() => rankMatches(['a'], [q, { index: 1, embedding: vector }])).toThrow('vectors');
    }
  });
});

// Unconditionally intercept the transport. Never probe a running local service.
async function withMock(response: Response, run: () => Promise<void>) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const realFetch = globalThis.fetch;
  try {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: new URL('file:///study.html') } });
    globalThis.fetch = (async (url, init) => {
      expect(String(url)).toStartWith('http://127.0.0.1:');
      expect(init?.credentials).toBe('omit');
      expect(init?.redirect).toBe('error');
      expect(init?.cache).toBe('no-store');
      expect(init?.referrerPolicy).toBe('no-referrer');
      expect(init?.method).toBe('POST');
      expect(String(init?.body)).not.toContain('temporary');
      return response;
    }) as typeof fetch;
    await run();
  } finally {
    globalThis.fetch = realFetch;
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('reads text and embeddings from mock local adapters without exposing server error bodies', async () => {
  const request = planChat(chat, 'quiz', 'Sample');
  const signal = new AbortController().signal;
  await withMock(Response.json({ choices: [{ message: { content: 'Check your sources.' } }] }), async () => {
    expect(await sendPlan(request, 'temporary', signal)).toEqual({ text: 'Check your sources.' });
  });
  const vectors = [[0, 1], [1, 0], [0, 2]].map((embedding, index) => ({ embedding, index }));
  await withMock(Response.json({ data: vectors }), async () => {
    const reply = await sendPlan(planSearch(search, 'Units', notes, true), '', signal);
    expect('matches' in reply && reply.matches[0]).toEqual({ id: notes[1].id, similarity: 1 });
  });
  for (const response of [
    new Response('private failure', { status: 500 }), new Response('private failure'),
    Response.json({ choices: [{ finish_reason: 'length', message: { content: 'private failure' } }] }),
    Response.json({ reply: 'private failure' }), new Response('x'.repeat(1_500_001)),
  ]) {
    await withMock(response, async () => {
      const error = await sendPlan(request, '', signal).catch(error => error);
      expect(error).toBeInstanceOf(Error);
      expect(error.message).not.toContain('private failure');
    });
  }
});
