import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { memoryLog } from '../log.js';
import { createWords, readTranscript } from '../words.js';

/** Docker, through the proxy, and words: each route answered as the test says; every request kept. */
function docker({ start = 204, health = 'starting', events = [], stop = 204, transcribe } = {}) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const route = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
    requests.push(route);
    if (route.endsWith('/start')) return new Response(null, { status: start });
    if (route.endsWith('/stop')) return new Response(null, { status: stop });
    if (route.endsWith('/json')) return Response.json({ State: { Running: true, Health: { Status: health } } });
    if (route === 'GET /events') {
      const encoder = new TextEncoder();
      return new Response(new ReadableStream({
        async start(controller) {
          for (const action of events) {
            await new Promise((resolve) => setTimeout(resolve, 10));
            controller.enqueue(encoder.encode(`${JSON.stringify({ Type: 'container', Action: action })}\n`));
          }
        },
      }));
    }
    if (route === 'POST /transcribe') return transcribe();
    throw new Error(`No such route in this test: ${route}`);
  };
  return { requests, fetchImpl };
}

const words = (fake, extra = {}) =>
  createWords({ proxyUrl: 'http://proxy:2375', container: 'geek-social-words', wordsUrl: 'http://words:8091', log: memoryLog(), fetchImpl: fake.fetchImpl, ...extra });

describe('words', () => {
  it('is started and ready when Docker reports it healthy', async () => {
    const fake = docker({ events: ['start', 'health_status: starting', 'health_status: healthy'] });
    await words(fake).ensureStarted();
    assert.ok(fake.requests.includes('POST /containers/geek-social-words/start'));
  });

  it('is ready at once when it is already healthy', async () => {
    const fake = docker({ start: 304, health: 'healthy' });
    await words(fake).ensureStarted();
  });

  it('is a failure when Docker reports it unhealthy, or it is not healthy in time', async () => {
    await assert.rejects(words(docker({ events: ['health_status: unhealthy'] })).ensureStarted(), /unhealthy/);
    await assert.rejects(words(docker({ events: [] }), { readyTimeoutMs: 50 }).ensureStarted(), /not healthy within/);
  });

  it('is stopped only when this server started it, and a refused stop is said', async () => {
    const idle = docker();
    await words(idle).stopIfStarted();
    assert.ok(!idle.requests.some((r) => r.endsWith('/stop')));

    const refused = docker({ health: 'healthy', stop: 500 });
    const started = words(refused);
    await started.ensureStarted();
    await assert.rejects(started.stopIfStarted(), /500/);
  });

  it('answers a transcription as segments, and words\' own refusal as a failure with its reason', async () => {
    const ok = words(docker({ transcribe: () => Response.json({ durationMs: 4000, language: 'en', segments: [{ startMs: 0, endMs: 1500, text: ' Hello. ' }] }) }));
    assert.deepEqual(await ok.transcribe('/srv/x'), { segments: [{ startMs: 0, endMs: 1500, text: 'Hello.' }], durationMs: 4000, language: 'en' });

    const refused = words(docker({ transcribe: () => Response.json({ error: 'No audio track.' }, { status: 422 }) }));
    await assert.rejects(refused.transcribe('/srv/x'), /422.*No audio track/);
  });
});

describe('a transcript', () => {
  it('is refused when it is not one', () => {
    assert.throws(() => readTranscript({ segments: [] }), /duration/);
    assert.throws(() => readTranscript({ durationMs: 1, segments: [{ startMs: 5, endMs: 5, text: 'a' }] }), /segment \(0\)/);
    assert.throws(() => readTranscript({ durationMs: 1, segments: [{ startMs: 5, endMs: 9, text: 'a' }, { startMs: 1, endMs: 3, text: 'b' }] }), /segment \(1\)/);
    assert.throws(() => readTranscript({ durationMs: 1, segments: [{ startMs: 0, endMs: 9, text: '  ' }] }), /segment \(0\)/);
    const long = Array.from({ length: 1001 }, (_, i) => ({ startMs: i * 10, endMs: i * 10 + 5, text: 'x'.repeat(2000) }));
    assert.throws(() => readTranscript({ durationMs: 1, segments: long }), /at most 2000000/);
  });
});
