import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

const here = new URL('../', import.meta.url);
const sources = (await readdir(here)).filter((name) => name.endsWith('.js'));
const tests = (await readdir(new URL('test/', here))).filter((name) => name.endsWith('.js'));
const read = (name, folder = here) => readFile(new URL(name, folder), 'utf8');

// Work is pushed or woken here, never looked for on a timer (GeekBackend AGENTS.md "Realtime progress (no polling)"): the outbox goes
// on each report, the queue on each job, and both at the start and when GeekAPI says it is up. A timer is allowed only as the
// deadline of one operation (a cut, words' start).
const DEADLINES = new Set(['slice.js', 'words.js']);

describe('the media server', () => {
  it('runs nothing on a repeating timer', async () => {
    for (const name of sources) assert.doesNotMatch(await read(name), /\bsetInterval\b/, name);
  });

  it('sets a timer only as one operation\'s deadline', async () => {
    for (const name of sources) {
      if (DEADLINES.has(name)) continue;
      assert.doesNotMatch(await read(name), /(?<!\.)\bsetTimeout\b/, name);
    }
  });

  it('never deletes a stored file by itself: only a person\'s DELETE, through GeekAPI, removes media', async () => {
    const deleters = [];
    for (const name of sources) if (/\bdeleteMedia\(/.test(await read(name))) deleters.push(name);
    assert.deepEqual(deleters.sort(), ['server.js', 'store.js'], 'deleteMedia is defined in store.js and called only by the DELETE route');
  });

  it('has no test that sleeps and then checks', async () => {
    for (const name of tests) {
      assert.doesNotMatch(await read(name, new URL('test/', here)), /setTimeout\(resolve/, name);
    }
  });
});
