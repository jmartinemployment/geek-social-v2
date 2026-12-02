import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createJobs, readJobRequest } from '../jobs.js';
import { memoryLog } from '../log.js';
import { writeSidecar } from '../store.js';
import { WorkModeLost } from '../workmode.js';
import { tempRoot } from './helpers.js';

async function upload(root, tenantId) {
  const mediaId = randomUUID();
  await mkdir(path.join(root, tenantId), { recursive: true });
  await writeFile(path.join(root, tenantId, mediaId), Buffer.alloc(4));
  await writeSidecar(root, { mediaId, tenantId, kind: 'source', contentType: 'video/mp4', bytes: 4, name: 'talk.mp4', createdAt: '2026-12-02T00:00:00.000Z' });
  return mediaId;
}

/** The lock: free, or held by the indexer until `free()`; `lose()` ends it while held. Every acquire and release is kept. */
function lockFake({ busy = false } = {}) {
  const events = [];
  let free;
  const freed = new Promise((resolve) => {
    free = resolve;
  });
  let lose;
  return {
    events,
    free,
    lose: (reason) => lose(reason),
    async acquire({ onWaiting } = {}) {
      if (busy) {
        await onWaiting?.({ mode: 'crawl' });
        await freed;
      }
      events.push('acquired');
      return {
        lost: new Promise((resolve) => {
          lose = resolve;
        }),
        release: async () => {
          events.push('released');
        },
      };
    },
  };
}

function wordsFake({ fail, slow } = {}) {
  const calls = [];
  return {
    calls,
    async ensureStarted() {
      calls.push('start');
    },
    async stopIfStarted() {
      calls.push('stop');
    },
    async transcribe(file) {
      calls.push(`transcribe ${path.basename(file)}`);
      if (slow) await slow;
      if (fail) throw new Error(fail);
      return { segments: [{ startMs: 0, endMs: 900, text: 'Close faster.' }], durationMs: 900, language: 'en' };
    },
  };
}

function setup({ lock = lockFake(), words = wordsFake() } = {}) {
  return tempRoot().then((root) => {
    const reports = [];
    const jobs = createJobs({ root, workMode: lock, words, report: async (r) => reports.push(r), log: memoryLog() });
    return { root, jobs, reports, lock, words };
  });
}

const job = (tenantId, mediaId) => ({ kind: 'transcription', tenantId, workflowId: randomUUID(), stepLogId: randomUUID(), mediaId });

describe('the job queue', () => {
  it('transcribes an upload under the lock, reports started then completed with the segments, then stops words and lets go', async () => {
    const { root, jobs, reports, lock, words } = await setup();
    const tenant = randomUUID();
    const queued = job(tenant, await upload(root, tenant));

    assert.equal(await jobs.enqueue(queued), true);
    await jobs.kick();

    assert.deepEqual(reports.map((r) => r.state), ['started', 'completed']);
    const done = reports[1];
    assert.equal(done.type, 'transcription');
    assert.equal(done.workflowId, queued.workflowId);
    assert.equal(done.stepLogId, queued.stepLogId);
    assert.deepEqual(done.segments, [{ startMs: 0, endMs: 900, text: 'Close faster.' }]);
    assert.deepEqual(words.calls, ['start', `transcribe ${queued.mediaId}`, 'stop']);
    assert.deepEqual(lock.events, ['acquired', 'released']);
    assert.deepEqual(await jobs.pending(), []);
  });

  it('says the run is waiting while the RAG library indexes, and goes on once it is done', async () => {
    const lock = lockFake({ busy: true });
    const { root, jobs, reports } = await setup({ lock });
    const tenant = randomUUID();
    await jobs.enqueue(job(tenant, await upload(root, tenant)));

    const pass = jobs.kick();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(reports.map((r) => r.state), ['waiting_for_vps']);
    assert.equal(reports[0].holder, 'crawl');

    lock.free();
    await pass;
    assert.deepEqual(reports.map((r) => r.state), ['waiting_for_vps', 'started', 'completed']);
  });

  it('reports a job it could not do as failed with the reason, and still stops words and lets go', async () => {
    const { root, jobs, reports, lock, words } = await setup({ words: wordsFake({ fail: 'words could not transcribe the file (422): No audio track.' }) });
    const tenant = randomUUID();
    await jobs.enqueue(job(tenant, await upload(root, tenant)));
    await jobs.kick();

    assert.deepEqual(reports.map((r) => r.state), ['started', 'failed']);
    assert.match(reports[1].error, /No audio track/);
    assert.equal(words.calls.at(-1), 'stop');
    assert.deepEqual(lock.events, ['acquired', 'released']);
  });

  it('fails a job whose upload is gone, without starting words', async () => {
    const { jobs, reports, words } = await setup();
    await jobs.enqueue(job(randomUUID(), randomUUID()));
    await jobs.kick();

    assert.deepEqual(reports.map((r) => r.state), ['started', 'failed']);
    assert.match(reports[1].error, /no longer on the media server/);
    assert.ok(!words.calls.includes('start'));
  });

  it('queues the same workflow step once', async () => {
    const lock = lockFake({ busy: true });
    const { root, jobs } = await setup({ lock });
    const tenant = randomUUID();
    const queued = job(tenant, await upload(root, tenant));

    assert.equal(await jobs.enqueue(queued), true);
    assert.equal(await jobs.enqueue({ ...queued }), false);
    assert.equal((await jobs.pending()).length, 1);
    lock.free();
  });

  it('runs again, after a restart, a job that was queued before it', async () => {
    const root = await tempRoot();
    const tenant = randomUUID();
    const queued = job(tenant, await upload(root, tenant));
    const before = createJobs({ root, workMode: lockFake({ busy: true }), words: wordsFake(), report: async () => {}, log: memoryLog() });
    await before.enqueue(queued);

    const reports = [];
    const after = createJobs({ root, workMode: lockFake(), words: wordsFake(), report: async (r) => reports.push(r), log: memoryLog() });
    await after.kick();

    assert.deepEqual(reports.map((r) => r.state), ['started', 'completed']);
  });

  it('fails the job in hand when the lock is lost, and runs the rest only once the lock is taken again', async () => {
    let finish;
    const slow = new Promise((resolve) => {
      finish = resolve;
    });
    const lock = lockFake();
    const { root, jobs, reports } = await setup({ lock, words: wordsFake({ slow }) });
    const tenant = randomUUID();
    const first = job(tenant, await upload(root, tenant));
    const second = job(tenant, await upload(root, tenant));
    // Queued before any pass, so only the lost lock can bring the second job round again.
    const before = createJobs({ root, workMode: lockFake({ busy: true }), words: wordsFake(), report: async () => {}, log: memoryLog() });
    await before.enqueue(first);
    await new Promise((resolve) => setTimeout(resolve, 2));
    await before.enqueue(second);

    const pass = jobs.kick();
    await new Promise((resolve) => setTimeout(resolve, 50));
    lock.lose(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    finish();
    await pass;

    assert.deepEqual(reports.map((r) => r.state), ['started', 'failed', 'started', 'completed']);
    assert.match(reports[1].error, /lock was lost/);
    assert.deepEqual(lock.events, ['acquired', 'released', 'acquired', 'released']);
    assert.deepEqual(await jobs.pending(), []);
  });
});

describe('a slice job', () => {
  it('cuts the clips under the lock and reports them completed in order', async () => {
    const root = await tempRoot();
    const reports = [];
    const asked = [];
    const slicer = { slice: async (job) => { asked.push(job.cuts); return ['a', 'b']; } };
    const lock = lockFake();
    const jobs = createJobs({ root, workMode: lock, words: wordsFake(), slicer, report: async (r) => reports.push(r), log: memoryLog() });
    const queued = { ...job(randomUUID(), randomUUID()), kind: 'slice', cuts: [{ startMs: 0, endMs: 5 }, { startMs: 5, endMs: 9 }] };

    await jobs.enqueue(queued);
    await jobs.kick();

    assert.deepEqual(asked, [queued.cuts]);
    assert.deepEqual(reports.map((r) => [r.type, r.state]), [['slice', 'started'], ['slice', 'completed']]);
    assert.deepEqual(reports[1].derivedMediaIds, ['a', 'b']);
    assert.deepEqual(lock.events, ['acquired', 'released']);
  });

  it('stops the cut in hand when the lock is lost', async () => {
    const root = await tempRoot();
    const reports = [];
    let stopped;
    const slicer = {
      slice: (_job, signal) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          stopped = true;
          reject(signal.reason);
        });
      }),
    };
    const lock = lockFake();
    const jobs = createJobs({ root, workMode: lock, words: wordsFake(), slicer, report: async (r) => reports.push(r), log: memoryLog() });
    await jobs.enqueue({ ...job(randomUUID(), randomUUID()), kind: 'slice', cuts: [{ startMs: 0, endMs: 5 }] });

    const pass = jobs.kick();
    await new Promise((resolve) => setTimeout(resolve, 50));
    lock.lose(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
    await pass;

    assert.equal(stopped, true);
    assert.deepEqual(reports.map((r) => r.state), ['started', 'failed']);
  });
});

describe('a job request', () => {
  it('names a tenant, a run, its step log and the upload, each by id', () => {
    const ids = { tenantId: randomUUID(), workflowId: randomUUID(), stepLogId: randomUUID(), mediaId: randomUUID() };
    assert.deepEqual(readJobRequest('transcription', ids).job, { kind: 'transcription', ...ids });
    assert.match(readJobRequest('transcription', { ...ids, mediaId: '../x' }).problem, /mediaId/);
    assert.match(readJobRequest('transcription', null).problem, /required/);
    assert.deepEqual(readJobRequest('slice', { ...ids, cuts: [{ startMs: 0, endMs: 9 }] }).job.cuts, [{ startMs: 0, endMs: 9 }]);
    assert.match(readJobRequest('slice', { ...ids, cuts: [] }).problem, /cuts/);
  });
});
