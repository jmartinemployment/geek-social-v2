import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createJobs, readJobRequest } from '../jobs.js';
import { memoryLog } from '../log.js';
import { writeSidecar } from '../store.js';
import { WorkModeLost } from '../workmode.js';
import { tempRoot } from './helpers.js';

async function upload(root, workspaceId) {
  const mediaId = randomUUID();
  await mkdir(path.join(root, workspaceId), { recursive: true });
  await writeFile(path.join(root, workspaceId, mediaId), Buffer.alloc(4));
  await writeSidecar(root, { mediaId, workspaceId, kind: 'source', contentType: 'video/mp4', bytes: 4, name: 'talk.mp4', createdAt: '2026-12-02T00:00:00.000Z' });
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

/** What GeekAPI is told, in order; reached(n) settles once n reports have been made. */
function recorder() {
  const reports = [];
  const waiting = [];
  return {
    reports,
    async report(r) {
      reports.push(r);
      for (const waiter of waiting.splice(0)) {
        if (reports.length >= waiter.n) waiter.resolve();
        else waiting.push(waiter);
      }
    },
    reached: (n) => (reports.length >= n ? Promise.resolve() : new Promise((resolve) => waiting.push({ n, resolve }))),
  };
}

/** A clock that moves one millisecond each time it is read, so jobs queued one after another keep their order. */
function ticking(start = 1_000) {
  let now = start;
  return () => now++;
}

function setup({ lock = lockFake(), words = wordsFake(), log = memoryLog() } = {}) {
  return tempRoot().then((root) => {
    const told = recorder();
    const jobs = createJobs({ root, workMode: lock, words, report: told.report, log, nowMs: ticking() });
    return { root, jobs, reports: told.reports, reached: told.reached, lock, words, log };
  });
}

const job = (workspaceId, mediaId) => ({ kind: 'transcription', workspaceId, runId: randomUUID(), stepLogId: randomUUID(), mediaId });

describe('the job queue', () => {
  it('transcribes an upload under the lock, reports started then completed with the segments, then stops words and lets go', async () => {
    const { root, jobs, reports, lock, words } = await setup();
    const workspace = randomUUID();
    const queued = job(workspace, await upload(root, workspace));

    assert.equal(await jobs.enqueue(queued), true);
    await jobs.kick();

    assert.deepEqual(reports.map((r) => r.state), ['started', 'completed']);
    const done = reports[1];
    assert.equal(done.type, 'transcription');
    assert.equal(done.runId, queued.runId);
    assert.equal(done.stepLogId, queued.stepLogId);
    assert.deepEqual(done.segments, [{ startMs: 0, endMs: 900, text: 'Close faster.' }]);
    assert.deepEqual(words.calls, ['start', `transcribe ${queued.mediaId}`, 'stop']);
    assert.deepEqual(lock.events, ['acquired', 'released']);
    assert.deepEqual(await jobs.pending(), []);
  });

  it('says the run is waiting while the RAG library indexes, and goes on once it is done', async () => {
    const lock = lockFake({ busy: true });
    const { root, jobs, reports, reached } = await setup({ lock });
    const workspace = randomUUID();
    await jobs.enqueue(job(workspace, await upload(root, workspace)));

    const pass = jobs.kick();
    await reached(1);
    assert.deepEqual(reports.map((r) => r.state), ['waiting_for_vps']);
    assert.equal(reports[0].holder, 'crawl');

    lock.free();
    await pass;
    assert.deepEqual(reports.map((r) => r.state), ['waiting_for_vps', 'started', 'completed']);
  });

  it('reports a job it could not do as failed with the reason, and still stops words and lets go', async () => {
    const { root, jobs, reports, lock, words } = await setup({ words: wordsFake({ fail: 'words could not transcribe the file (422): No audio track.' }) });
    const workspace = randomUUID();
    await jobs.enqueue(job(workspace, await upload(root, workspace)));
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

  it('queues the same run step once', async () => {
    const lock = lockFake({ busy: true });
    const { root, jobs } = await setup({ lock });
    const workspace = randomUUID();
    const queued = job(workspace, await upload(root, workspace));

    assert.equal(await jobs.enqueue(queued), true);
    assert.equal(await jobs.enqueue({ ...queued }), false);
    assert.equal((await jobs.pending()).length, 1);
    lock.free();
  });

  it('runs again, after a restart, a job that was queued before it', async () => {
    const root = await tempRoot();
    const workspace = randomUUID();
    const queued = job(workspace, await upload(root, workspace));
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
    const { root, jobs, reports, reached } = await setup({ lock, words: wordsFake({ slow }) });
    const workspace = randomUUID();
    const first = job(workspace, await upload(root, workspace));
    const second = job(workspace, await upload(root, workspace));
    // Queued before any pass, so only the lost lock can bring the second job round again.
    const before = createJobs({ root, workMode: lockFake({ busy: true }), words: wordsFake(), report: async () => {}, log: memoryLog(), nowMs: ticking() });
    await before.enqueue(first);
    await before.enqueue(second);

    const pass = jobs.kick();
    await reached(1);
    lock.lose(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
    await reached(3);
    finish();
    await pass;

    assert.deepEqual(reports.map((r) => r.state), ['started', 'failed', 'started', 'completed']);
    assert.match(reports[1].error, /lock was lost/);
    assert.deepEqual(lock.events, ['acquired', 'released', 'acquired', 'released']);
    assert.deepEqual(await jobs.pending(), []);
  });
});

describe('a fault in the queue', () => {
  it('fails every job still queued with the reason when the lock cannot be taken, so no run waits on it', async () => {
    const root = await tempRoot();
    const workspace = randomUUID();
    const first = job(workspace, await upload(root, workspace));
    const second = job(workspace, await upload(root, workspace));
    const before = createJobs({ root, workMode: lockFake({ busy: true }), words: wordsFake(), report: async () => {}, log: memoryLog(), nowMs: ticking() });
    await before.enqueue(first);
    await before.enqueue(second);

    const told = recorder();
    const log = memoryLog();
    const broken = { acquire: async () => { throw new Error('The work-mode lock could not be taken: flock ended (1).'); } };
    const jobs = createJobs({ root, workMode: broken, words: wordsFake(), report: told.report, log });
    await jobs.kick();

    assert.deepEqual(told.reports.map((r) => [r.runId, r.state]), [[first.runId, 'failed'], [second.runId, 'failed']]);
    for (const report of told.reports) assert.match(report.error, /stopped before it could run the job: The work-mode lock could not be taken/);
    assert.deepEqual(await jobs.pending(), []);
    assert.ok(log.lines.some((line) => line.level === 'error' && /stopped on a fault/.test(line.message)));
  });

  it('sets a job file that does not read aside, says so, and runs the jobs after it', async () => {
    const { root, jobs, reports, log } = await setup();
    await mkdir(path.join(root, '.queue'), { recursive: true });
    await writeFile(path.join(root, '.queue', '000000000000001-transcription-broken.json'), '{not json');
    const workspace = randomUUID();
    const good = job(workspace, await upload(root, workspace));

    await jobs.enqueue(good);
    await jobs.kick();

    assert.deepEqual(reports.map((r) => [r.runId, r.state]), [[good.runId, 'started'], [good.runId, 'completed']]);
    assert.deepEqual(await readdir(path.join(root, '.queue', 'unreadable')), ['000000000000001-transcription-broken.json']);
    assert.ok(log.lines.some((line) => line.level === 'error' && /does not read/.test(line.message)));
  });

  it('runs a job queued while a pass is running, in that pass or the next', async () => {
    let finish;
    const slow = new Promise((resolve) => {
      finish = resolve;
    });
    const { root, jobs, reports, reached } = await setup({ words: wordsFake({ slow }) });
    const workspace = randomUUID();
    const first = job(workspace, await upload(root, workspace));
    const second = job(workspace, await upload(root, workspace));

    await jobs.enqueue(first);
    await reached(1);
    await jobs.enqueue(second);
    finish();
    await jobs.kick();

    assert.deepEqual(reports.map((r) => [r.runId, r.state]), [
      [first.runId, 'started'], [first.runId, 'completed'], [second.runId, 'started'], [second.runId, 'completed'],
    ]);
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
    const told = recorder();
    let stopped;
    let begun;
    const cutting = new Promise((resolve) => {
      begun = resolve;
    });
    const slicer = {
      slice: (_job, signal) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          stopped = true;
          reject(signal.reason);
        });
        begun();
      }),
    };
    const lock = lockFake();
    const jobs = createJobs({ root, workMode: lock, words: wordsFake(), slicer, report: told.report, log: memoryLog() });
    await jobs.enqueue({ ...job(randomUUID(), randomUUID()), kind: 'slice', cuts: [{ startMs: 0, endMs: 5 }] });

    const pass = jobs.kick();
    await cutting;
    lock.lose(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
    await pass;

    assert.equal(stopped, true);
    assert.deepEqual(told.reports.map((r) => r.state), ['started', 'failed']);
  });

  it('starts no cut when the lock is lost as the job starts', async () => {
    const root = await tempRoot();
    const told = recorder();
    let cut = false;
    const slicer = { slice: async () => { cut = true; return []; } };
    const lock = lockFake();
    const jobs = createJobs({ root, workMode: lock, words: wordsFake(), slicer, report: told.report, log: memoryLog() });
    await jobs.enqueue({ ...job(randomUUID(), randomUUID()), kind: 'slice', cuts: [{ startMs: 0, endMs: 5 }] });

    const pass = jobs.kick();
    await told.reached(1);
    lock.lose(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
    await pass;

    assert.equal(cut, false);
    assert.deepEqual(told.reports.map((r) => r.state), ['started', 'failed']);
    assert.match(told.reports[1].error, /lock was lost/);
  });
});

describe('a job request', () => {
  it('names a workspace, a run, its step log and the upload, each by id', () => {
    const ids = { workspaceId: randomUUID(), runId: randomUUID(), stepLogId: randomUUID(), mediaId: randomUUID() };
    assert.deepEqual(readJobRequest('transcription', ids).job, { kind: 'transcription', ...ids });
    assert.match(readJobRequest('transcription', { ...ids, mediaId: '../x' }).problem, /mediaId/);
    assert.match(readJobRequest('transcription', null).problem, /required/);
    assert.deepEqual(readJobRequest('slice', { ...ids, cuts: [{ startMs: 0, endMs: 9 }] }).job.cuts, [{ startMs: 0, endMs: 9 }]);
    assert.match(readJobRequest('slice', { ...ids, cuts: [] }).problem, /cuts/);
  });
});
