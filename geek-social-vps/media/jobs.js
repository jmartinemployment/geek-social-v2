// The media server's heavy work, one job at a time, in arrival order, under the work-mode lock: a video's transcription, and the
// cutting of a run's Shorts. The queue is files on disk ({root}/.queue), so a restart picks it back up; a job that was running when
// the server stopped runs again from its start.
//
// For each job GeekAPI hears, through the outbox: waiting_for_vps (the RAG library is indexing, so the lock is not free), started,
// then completed with the result or failed with the reason. When the queue is empty, words is stopped and the lock released.

import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readCuts } from './slice.js';
import { mediaPath, scanTenant } from './store.js';
import { isUuid } from './token.js';

export const KINDS = { transcription: 'transcription', slice: 'slice' };

const jobFile = (kind, workflowId, stepLogId) => `-${kind}-${workflowId}-${stepLogId}.json`;

/** A job as GeekAPI sends it, or the reason it is not one. */
export function readJobRequest(kind, body) {
  if (!body || typeof body !== 'object') return { problem: 'A job is required.' };
  for (const field of ['tenantId', 'workflowId', 'stepLogId', 'mediaId']) {
    if (!isUuid(body[field])) return { problem: `${field} is not an id.` };
  }
  const job = { kind, tenantId: body.tenantId, workflowId: body.workflowId, stepLogId: body.stepLogId, mediaId: body.mediaId };
  if (kind !== KINDS.slice) return { job };
  const { cuts, problem } = readCuts(body.cuts);
  return problem ? { problem } : { job: { ...job, cuts } };
}

/**
 * deps: root, workMode, words, slicer, report (the outbox), log, nowMs.
 */
export function createJobs({ root, workMode, words, slicer, report, log, nowMs = () => Date.now() }) {
  const queueDir = path.join(root, '.queue');
  let running = null;
  let again = false;

  async function pending() {
    await mkdir(queueDir, { recursive: true });
    return (await readdir(queueDir)).filter((name) => name.endsWith('.json')).sort();
  }

  async function tell(job, state, extra = {}) {
    await report({ type: job.kind, tenantId: job.tenantId, workflowId: job.workflowId, stepLogId: job.stepLogId, state, ...extra });
  }

  async function perform(job, signal) {
    if (job.kind === KINDS.slice) {
      const started = nowMs();
      const derivedMediaIds = await slicer.slice(job, signal);
      return { derivedMediaIds, durationMs: nowMs() - started };
    }
    if (job.kind !== KINDS.transcription) throw new Error(`The media server has no job called ${job.kind}.`);
    const source = (await scanTenant(root, job.tenantId)).files.find((file) => file.mediaId === job.mediaId);
    if (!source || source.kind !== 'source') throw new Error('The upload to transcribe is no longer on the media server.');
    await words.ensureStarted();
    const started = nowMs();
    const transcript = await words.transcribe(mediaPath(root, job.tenantId, job.mediaId));
    return { segments: transcript.segments, language: transcript.language, mediaDurationMs: transcript.durationMs, durationMs: nowMs() - started };
  }

  /** One pass, under the lock. Answers whether the lock was lost during it, so the caller passes again for the jobs left. */
  async function runQueue() {
    const names = await pending();
    if (names.length === 0) return false;

    const lock = await workMode.acquire({
      onWaiting: async (holder) => {
        for (const name of await pending()) {
          const job = JSON.parse(await readFile(path.join(queueDir, name), 'utf8'));
          await tell(job, 'waiting_for_vps', { holder: holder.mode ?? null });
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
        const job = JSON.parse(await readFile(file, 'utf8'));
        await tell(job, 'started');
        current = new AbortController();
        try {
          const result = await Promise.race([perform(job, current.signal), whenLost]);
          await tell(job, 'completed', result);
          log.info('A job finished.', { kind: job.kind, workflowId: job.workflowId, durationMs: result.durationMs });
        } catch (error) {
          await tell(job, 'failed', { error: error.message });
          log.error('A job failed.', { kind: job.kind, workflowId: job.workflowId, error: error.message });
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

  /** One pass over the queue at a time; a job queued during a pass is run by that pass or by one right after it. */
  function kick() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        // A lost lock fails only the job in hand; the jobs left wait for the lock again in the next pass.
        if (await runQueue()) again = true;
      } while (again);
    })()
      .catch((error) => log.error('The job queue stopped on a fault; its jobs stay queued for the next pass.', { error: error.message }))
      .finally(() => {
        running = null;
      });
    return running;
  }

  return {
    /** Queues a job once: the same workflow and step log queued again is the same job. Answers whether it was new. */
    async enqueue(job) {
      const suffix = jobFile(job.kind, job.workflowId, job.stepLogId);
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
