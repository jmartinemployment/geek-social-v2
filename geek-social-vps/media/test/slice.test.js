import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { memoryLog } from '../log.js';
import { clipName, createSlicer, ffmpegArgs, readCuts } from '../slice.js';
import { scanWorkspace, writeSidecar } from '../store.js';
import { tempRoot } from './helpers.js';

const fake = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-ffmpeg.js');
const plenty = async () => ({ bavail: 1_000_000_000, bsize: 4096 });

async function upload(root, workspaceId, kind = 'source') {
  const mediaId = randomUUID();
  await mkdir(path.join(root, workspaceId), { recursive: true });
  await writeFile(path.join(root, workspaceId, mediaId), Buffer.alloc(4));
  await writeSidecar(root, { mediaId, workspaceId, kind, contentType: 'video/mp4', bytes: 4, name: 'Talk.mp4', createdAt: '2026-12-02T00:00:00.000Z' });
  return mediaId;
}

/** FFmpeg stood in for: the calls given by `fails` (0-based) fail; every call's arguments are kept. */
function ffmpeg({ fails = [] } = {}) {
  const calls = [];
  return {
    calls,
    command: (args) => {
      calls.push(args);
      return { command: process.execPath, args: [fake, fails.includes(calls.length - 1) ? 'fail' : 'ok', ...args] };
    },
  };
}

async function setup({ fails, statfs = plenty } = {}) {
  const root = await tempRoot();
  const workspaceId = randomUUID();
  const mediaId = await upload(root, workspaceId);
  const runner = ffmpeg({ fails });
  const log = memoryLog();
  const slicer = createSlicer({ root, minFreeBytes: 0, statfs, log, command: runner.command, nowIso: () => '2026-12-02T12:00:00.000Z' });
  const job = { kind: 'slice', workspaceId, runId: randomUUID(), stepLogId: randomUUID(), mediaId, cuts: [{ startMs: 0, endMs: 7500 }, { startMs: 11000, endMs: 40000 }] };
  return { root, workspaceId, mediaId, runner, slicer, job, log };
}

describe('cutting the Shorts', () => {
  it('makes one vertical clip per cut, in order, each kept as a clip of the upload with its sidecar', async () => {
    const { root, workspaceId, mediaId, runner, slicer, job } = await setup();

    const ids = await slicer.slice(job);

    assert.equal(ids.length, 2);
    const scan = await scanWorkspace(root, workspaceId);
    const clips = ids.map((id) => scan.files.find((file) => file.mediaId === id));
    assert.deepEqual(clips.map((c) => c.kind), ['derived', 'derived']);
    assert.deepEqual(clips.map((c) => c.name), ['Talk (clip 1).mp4', 'Talk (clip 2).mp4']);
    assert.deepEqual(clips.map((c) => [c.startMs, c.endMs, c.sourceMediaId]), [[0, 7500, mediaId], [11000, 40000, mediaId]]);
    assert.deepEqual(scan.parts, []);
    assert.equal(runner.calls[1][runner.calls[1].indexOf('-ss') + 1], '11.000');
    assert.equal(runner.calls[1][runner.calls[1].indexOf('-t') + 1], '29.000');
    const written = JSON.parse(await readFile(path.join(root, workspaceId, ids[0]), 'utf8'));
    assert.equal(written.at(-1).endsWith('.part'), true);
  });

  it('keeps no clip of a job a cut of which fails, and fails with FFmpeg\'s reason', async () => {
    const { root, workspaceId, slicer, job } = await setup({ fails: [1] });

    await assert.rejects(slicer.slice(job), /exited 1: Invalid data found when processing input/);

    const left = (await readdir(path.join(root, workspaceId))).filter((name) => !name.startsWith(job.mediaId));
    assert.deepEqual(left, []);
  });

  it('cuts nothing when the disk is short, or the upload is gone or is itself a clip', async () => {
    const short = await setup({ statfs: async () => ({ bavail: 1, bsize: 4096 }) });
    await assert.rejects(short.slicer.slice(short.job), /short of disk space/);
    assert.equal(short.runner.calls.length, 0);

    const gone = await setup();
    await assert.rejects(gone.slicer.slice({ ...gone.job, mediaId: randomUUID() }), /no longer on the media server/);
    const clip = await upload(gone.root, gone.workspaceId, 'derived');
    await assert.rejects(gone.slicer.slice({ ...gone.job, mediaId: clip }), /no longer on the media server/);
    assert.equal(gone.runner.calls.length, 0);
  });

  it('stops FFmpeg when told to, and keeps nothing of the job', async () => {
    const { root, workspaceId, runner, slicer, job } = await setup();
    const stop = new AbortController();
    stop.abort(new Error('The work-mode lock was lost.'));

    await assert.rejects(slicer.slice(job, stop.signal), /lock was lost/);
    assert.equal(runner.calls.length, 0);
    assert.deepEqual((await readdir(path.join(root, workspaceId))).filter((name) => !name.startsWith(job.mediaId)), []);
  });

  it('runs FFmpeg on one thread, vertical at 1080 by 1920, never over a file', () => {
    const args = ffmpegArgs('/srv/in', 1500, 61_000, '/srv/out.part');
    assert.ok(args.includes('-n'));
    assert.deepEqual(args.slice(args.indexOf('-threads'), args.indexOf('-threads') + 2), ['-threads', '1']);
    assert.match(args[args.indexOf('-vf') + 1], /scale=1080:1920.*crop=1080:1920/);
    assert.deepEqual([args[args.indexOf('-ss') + 1], args[args.indexOf('-t') + 1]], ['1.500', '59.500']);
  });
});

describe('a cut', () => {
  it('is a stretch of the video, at most ten to a job and five minutes each', () => {
    assert.deepEqual(readCuts([{ startMs: 0, endMs: 1 }]).cuts, [{ startMs: 0, endMs: 1 }]);
    assert.match(readCuts([]).problem, /1 to 10/);
    assert.match(readCuts(Array.from({ length: 11 }, () => ({ startMs: 0, endMs: 1 }))).problem, /1 to 10/);
    assert.match(readCuts([{ startMs: 5, endMs: 5 }]).problem, /Cut 1/);
    assert.match(readCuts([{ startMs: 0, endMs: 300_001 }]).problem, /Cut 1/);
    assert.match(readCuts([{ startMs: 0, endMs: 1 }, { startMs: -1, endMs: 1 }]).problem, /Cut 2/);
  });

  it('names its clip after the upload, within 255 characters', () => {
    assert.equal(clipName('x'.repeat(300), 2).length, 255);
    assert.ok(clipName('x'.repeat(300), 2).endsWith(' (clip 3).mp4'));
    assert.equal(clipName('Talk – take 2.mov', 0), 'Talk – take 2 (clip 1).mp4');
    assert.equal(clipName('no-extension', 1), 'no-extension (clip 2).mp4');
    assert.equal(clipName('.hidden', 0), '.hidden (clip 1).mp4');
  });
});
