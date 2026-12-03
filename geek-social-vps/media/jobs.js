// The media server's heavy work, one job at a time, in arrival order, under the work-mode lock: a video's transcription, and the
// cutting of a run's Shorts. The queue is files on disk ({root}/.queue), so a restart picks it back up; a job that was running when
// the server stopped runs again from its start.
//
// For each job GeekAPI hears, through the outbox: waiting_for_vps (the RAG library is indexing, so the lock is not free), started,
// then completed with the result or failed with the reason. When the queue is empty, words is stopped and the lock released.
//
// The queue runs when a job is queued and when the server starts, never on a timer. A fault that stops a pass (the lock cannot be
// taken, the disk cannot be read) fails every job still queued, each reported to GeekAPI with the reason, so no run waits on a job
// nothing will run. A job file that does not read is set aside in .queue/unreadable and said.

import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readCuts } from './slice.js';
import { mediaPath, scanWorkspace } from './store.js';
import { isUuid } from './token.js';

export const KINDS = { transcription: 'transcription', slice: 'slice' };

const jobFile = (kind, runId, stepLogId) => `-${kind}-${runId}-${stepLogId}.json`;

/** A job as GeekAPI sends it, or the reason it is not one. */
export function readJobRequest(kind, body) {
  if (!body || typeof body !== 'object') return { problem: 'A job is required.' };
  for (const field of ['workspaceId', 'runId', 'stepLogId', 'mediaId']) {
    if (!isUuid(body[field])) return { problem: `${field} is not an id.` };
  }
  const job = { kind, workspaceId: body.workspaceId, runId: body.runId, stepLogId: body.stepLogId, mediaId: body.mediaId };
  if (kind !== KINDS.slice) return { job };
  const { cuts, problem } = readCuts(body.cuts);
  return problem ? { problem } : { job: { ...job, cuts } };
}

/**
 * deps: root, workMode, words, slicer, report (the outbox), log, nowMs.
 */
export function createJobs({ root, workMode, words, slicer, report, log, nowMs = () => Date.now() }) {
  const queueDir = path.join(root, '.queue');
  const unreadableDir = path.join(queueDir, 'unreadable');
  let running = null;
  let again = false;

  async function pending() {
    await mkdir(queueDir, { recursive: true });
    return (await readdir(queueDir)).filter((name) => name.endsWith('.json')).sort();
  }

  /** A queued job, or null when its file does not read: that file is set aside, said, and never run. */
  async function readQueued(name) {
    const file = path.join(queueDir, name);
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      await mkdir(unreadableDir, { recursive: true });
      await rename(file, path.join(unreadableDir, name));
      log.error('A queued job does not read; it is kept in .queue/unreadable and not run. GeekAPI cannot be told which run it was.', { file: name, error: error.message });
      return null;
    }
  }

  async function tell(job, state, extra = {}) {
    await report({ type: job.kind, workspaceId: job.workspaceId, runId: job.runId, stepLogId: job.stepLogId, state, ...extra });
  }

  async function perform(job, signal) {
    // A lock lost before the work begins starts none of it.
    signal.throwIfAborted();
    if (job.kind === KINDS.slice) {
      const started = nowMs();
      const derivedMediaIds = await slicer.slice(job, signal);
      return { derivedMediaIds, durationMs: nowMs() - started };
    }
    if (job.kind !== KINDS.transcription) throw new Error(`The media server has no job called ${job.kind}.`);
    const source = (await scanWorkspace(root, job.workspaceId)).files.find((file) => file.mediaId === job.mediaId);
    if (!source || source.kind !== 'source') throw new Error('The upload to transcribe is no longer on the media server.');
    await words.ensureStarted();
    const started = nowMs();
    const transcript = await words.transcribe(mediaPath(root, job.workspaceId, job.mediaId));
    return { segments: transcript.segments, language: transcript.language, mediaDurationMs: transcript.durationMs, durationMs: nowMs() - started };
  }

  /** One pass, under the lock. Answers whether the lock was lost during it, so the caller passes again for the jobs left. */
  async function runQueue() {
    const names = await pending();
    if (names.length === 0) return false;

    const lock = await workMode.acquire({
      onWaiting: async (holder) => {
        for (const name of await pending()) {
          const job = await readQueued(name);
          if (job) await tell(job, 'waiting_for_vps', { holder: holder.mode ?? null });
        }
      },
    });

    let lost = false;
    let current = null;
    // One rejection for the whole pass, handled here, so a lock lost between jobs never surfaces as an unhandled rejection. A lost
    // lock also stops the job in hand (an FFmpeg cut is killed), so nothing heavy runs on without it.
    const whenLost = lock.lost.then((reason) => {
      lost = true;
      current?.abort(reason);
      throw reason;
    });
    whenLost.catch(() => {});
    try {
      for (;;) {
        const [name] = await pending();
        // A lost lock ends the pass: the jobs left stay queued, and the next pass waits for the lock again.
        if (!name || lost) break;
        const file = path.join(queueDir, name);
        const job = await readQueued(name);
        if (!job) continue;
        // The job's controller exists before GeekAPI is told it started, so a lock lost from then on stops it.
        current = new AbortController();
        await tell(job, 'started');
        try {
          const result = await Promise.race([perform(job, current.signal), whenLost]);
          await tell(job, 'completed', result);
          log.info('A job finished.', { kind: job.kind, runId: job.runId, durationMs: result.durationMs });
        } catch (error) {
          await tell(job, 'failed', { error: error.message });
          log.error('A job failed.', { kind: job.kind, runId: job.runId, error: error.message });
        }
        await rm(file, { force: true });
      }
    } finally {
      try {
        await words.stopIfStarted();
      } finally {
        await lock.release();
      }
    }
    return lost;
  }

  /** Every job still queued fails with the fault that stopped the pass, and leaves the queue once GeekAPI's outbox holds that. */
  async function failQueued(fault) {
    for (const name of await pending()) {
      const job = await readQueued(name);
      if (!job) continue;
      await tell(job, 'failed', { error: `The media server stopped before it could run the job: ${fault.message}` });
      await rm(path.join(queueDir, name), { force: true });
      log.error('A queued job failed with the fault that stopped the queue.', { kind: job.kind, runId: job.runId, error: fault.message });
    }
  }

  /**
   * One pass over the queue at a time; a job queued during a pass is run by that pass or by one right after it, including one queued
   * as the pass ends.
   */
  function kick() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        try {
          // A lost lock fails only the job in hand; the jobs left wait for the lock again in the next pass.
          if (await runQueue()) again = true;
        } catch (fault) {
          log.error('The job queue stopped on a fault; the jobs still queued fail with it.', { error: fault.message });
          try {
            await failQueued(fault);
          } catch (error) {
            log.error('The jobs still queued could not be failed; they stay queued and run when the next job is queued or the server starts.', { error: error.message });
          }
        }
      } while (again);
    })().finally(() => {
      running = null;
      if (again) void kick();
    });
    return running;
  }

  return {
    /** Queues a job once: the same run and step log queued again is the same job. Answers whether it was new. */
    async enqueue(job) {
      const suffix = jobFile(job.kind, job.runId, job.stepLogId);
      if ((await pending()).some((name) => name.endsWith(suffix))) return false;
      const name = `${String(nowMs()).padStart(15, '0')}${suffix}`;
      const temporary = path.join(queueDir, `${randomUUID()}.tmp`);
      await writeFile(temporary, JSON.stringify(job), { flush: true });
      await rename(temporary, path.join(queueDir, name));
      void kick();
      return true;
    },

    kick,
    pending,
  };
}
