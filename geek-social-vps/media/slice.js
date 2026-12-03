// Cutting a run's Shorts from one of the workspace's uploads. Each cut is re-encoded vertical, 1080 by 1920, H.264 and AAC, as Shorts
// and Reels take them, by FFmpeg on one thread, and kept beside the upload as a clip: a derived file with its sidecar. The clips of a
// job are all made or none is kept: a cut that fails removes the clips the job had already made, and the job fails with FFmpeg's
// reason. Which segments a Short runs over, and whether it is short enough, is GeekAPI's to judge; the limits here only refuse a job
// no run could send.

import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { rename, rm, stat } from 'node:fs/promises';
import { mediaPath, partPath, scanWorkspace, sidecarPath, writeSidecar } from './store.js';

export const MAX_CUTS = 10;
export const MAX_CUT_MS = 5 * 60 * 1000;
/** How long one cut may take before FFmpeg is stopped and the job fails. */
export const CUT_TIMEOUT_MS = 20 * 60 * 1000;
/** The disk a clip is allowed to need, on top of the free space every write leaves. */
export const CLIP_ROOM_BYTES = 1_000_000_000;

/** The cuts as GeekAPI sends them, each { startMs, endMs } in the video, or the reason they are not cuts. */
export function readCuts(cuts) {
  if (!Array.isArray(cuts) || cuts.length === 0 || cuts.length > MAX_CUTS) return { problem: `A job names 1 to ${MAX_CUTS} cuts.` };
  for (const [i, cut] of cuts.entries()) {
    const valid = cut && Number.isSafeInteger(cut.startMs) && cut.startMs >= 0
      && Number.isSafeInteger(cut.endMs) && cut.endMs > cut.startMs && cut.endMs - cut.startMs <= MAX_CUT_MS;
    if (!valid) return { problem: `Cut ${i + 1} is not a stretch of the video of up to ${MAX_CUT_MS / 60_000} minutes.` };
  }
  return { cuts: cuts.map((cut) => ({ startMs: cut.startMs, endMs: cut.endMs })) };
}

const seconds = (ms) => (ms / 1000).toFixed(3);

/** FFmpeg's arguments for one vertical clip of `source`, from `startMs` to `endMs`, written to `output` (never over a file). */
export function ffmpegArgs(source, startMs, endMs, output) {
  return [
    '-hide_banner', '-nostdin', '-loglevel', 'error', '-n', '-filter_threads', '1',
    '-ss', seconds(startMs), '-i', source, '-t', seconds(endMs - startMs),
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-threads', '1',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-movflags', '+faststart', '-f', 'mp4', output,
  ];
}

export const ffmpegCommand = (args) => ({ command: 'ffmpeg', args });

/**
 * A clip's name: the upload's, with which Short it is, before its extension, so the name still ends in what it is (".mp4": a clip
 * is always an mp4, whatever the upload was), within the 255 characters a name may have.
 */
export function clipName(sourceName, index) {
  const dot = sourceName.lastIndexOf('.');
  const stem = dot > 0 ? sourceName.slice(0, dot) : sourceName;
  const suffix = ` (clip ${index + 1}).mp4`;
  return `${stem.slice(0, 255 - suffix.length)}${suffix}`;
}

/**
 * deps: root, minFreeBytes, statfs, log, command (FFmpeg's arguments to a process to run), spawnImpl, timeoutMs, nowIso.
 */
export function createSlicer({ root, minFreeBytes, statfs, log, command = ffmpegCommand, spawnImpl = spawn, timeoutMs = CUT_TIMEOUT_MS, nowIso = () => new Date().toISOString() }) {
  async function cut(source, { startMs, endMs }, output, signal) {
    signal?.throwIfAborted();
    const { command: program, args } = command(ffmpegArgs(source, startMs, endMs, output));
    const child = spawnImpl(program, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (chunk) => {
      if (said.length < 4000) said += chunk;
    });
    const stop = () => child.kill('SIGKILL');
    const timer = setTimeout(stop, timeoutMs);
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const [code, killed] = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (exitCode, bySignal) => resolve([exitCode, bySignal]));
      });
      if (signal?.aborted) throw signal.reason ?? new Error('The cut was stopped.');
      if (code !== 0) {
        const why = killed ? `it was stopped after ${timeoutMs / 60_000} minutes` : `it exited ${code}`;
        throw new Error(`FFmpeg could not cut ${seconds(startMs)}s to ${seconds(endMs)}s: ${why}${said.trim() ? `: ${said.trim().slice(-500)}` : ''}`);
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  }

  async function discard(workspaceId, mediaId) {
    for (const file of [sidecarPath(root, workspaceId, mediaId), mediaPath(root, workspaceId, mediaId), partPath(root, workspaceId, mediaId)]) {
      await rm(file, { force: true }).catch((error) => log.error('A clip of a failed cut could not be removed; it is removed at the next start.', { file, error: error.message }));
    }
  }

  return {
    /** Cuts the job's clips in order and answers their ids, in the same order. */
    async slice(job, signal) {
      const source = (await scanWorkspace(root, job.workspaceId)).files.find((file) => file.mediaId === job.mediaId);
      if (!source || source.kind !== 'source') throw new Error('The upload to cut is no longer on the media server.');

      const made = [];
      try {
        for (const [index, span] of job.cuts.entries()) {
          const disk = await statfs(root);
          if (disk.bavail * disk.bsize - CLIP_ROOM_BYTES < minFreeBytes) throw new Error('The media server is too short of disk space to cut the clips.');

          const mediaId = randomUUID();
          made.push(mediaId);
          const part = partPath(root, job.workspaceId, mediaId);
          await cut(mediaPath(root, job.workspaceId, job.mediaId), span, part, signal);
          const { size } = await stat(part);
          if (size === 0) throw new Error(`FFmpeg wrote an empty clip for Short ${index + 1}.`);
          await rename(part, mediaPath(root, job.workspaceId, mediaId));
          await writeSidecar(root, {
            mediaId,
            workspaceId: job.workspaceId,
            kind: 'derived',
            contentType: 'video/mp4',
            bytes: size,
            name: clipName(source.name, index),
            createdAt: nowIso(),
            sourceMediaId: job.mediaId,
            runId: job.runId,
            startMs: span.startMs,
            endMs: span.endMs,
          });
        }
        log.info('The clips were cut.', { runId: job.runId, clips: made.length });
        return made;
      } catch (error) {
        for (const mediaId of made) await discard(job.workspaceId, mediaId);
        throw error;
      }
    },
  };
}
