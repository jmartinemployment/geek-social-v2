// The VPS's work-mode lock, shared with the RAG library's indexer (Geek-Crawler-Rag's workmode.py): an exclusive flock(2) on
// {dir}/mode.lock. Whoever holds it does heavy work; the other waits. Transcription and cutting never run beside an index job.
//
// Node has no flock, so a child process holds it: `flock -x mode.lock -c '…'` takes the lock, says "held", and keeps it until its
// stdin closes. Waiting is the kernel's (a blocking flock), never polling. When this server releases, the child's stdin is closed;
// when this server dies, the kernel closes it too, the child ends, and the kernel releases the lock: it can never be left stale.
// mode.json says who holds it; it is informational, the flock is the truth.

import { spawn } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const HELD = 'held';

/** The command that holds the lock on Linux (util-linux or busybox flock). Tests pass another that does the same with flock(2). */
export function flockCommand(lockFile, wait) {
  return { command: 'flock', args: [...(wait ? [] : ['-n']), '-x', lockFile, '-c', `echo ${HELD}; exec cat >/dev/null`] };
}

/** The lock was lost while held: the holding process ended without being asked to. */
export class WorkModeLost extends Error {}

/**
 * deps: dir, holder (who this server is, for mode.json), log, command (lockFile, wait) => { command, args }, spawnImpl.
 * acquire({ onWaiting }) resolves to a held lock: { release(), lost } where lost is a promise that settles if the lock is lost.
 */
export function createWorkMode({ dir, holder = `geek-social-media:${os.hostname()}:${process.pid}`, log, command = flockCommand, spawnImpl = spawn }) {
  const lockFile = path.join(dir, 'mode.lock');
  const modeFile = path.join(dir, 'mode.json');

  /** One attempt: resolves to the holding child once it says it holds the lock, or to null when `wait` is false and it is taken. */
  function attempt(wait) {
    return new Promise((resolve, reject) => {
      const { command: file, args } = command(lockFile, wait);
      const child = spawnImpl(file, args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      let settled = false;
      child.stdout.on('data', (chunk) => {
        out += chunk;
        if (!settled && out.includes(HELD)) {
          settled = true;
          resolve(child);
        }
      });
      child.stderr.on('data', (chunk) => {
        err += chunk;
      });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        reject(new Error(`The work-mode lock could not be taken: ${error.message}`));
      });
      child.on('exit', (code, signal) => {
        if (settled) return;
        settled = true;
        if (!wait && code === 1) return resolve(null);
        reject(new Error(`The work-mode lock could not be taken: flock ended (${signal ?? code})${err ? `: ${err.trim()}` : ''}.`));
      });
    });
  }

  async function whoHolds() {
    try {
      const mode = JSON.parse(await readFile(modeFile, 'utf8'));
      return { mode: mode.mode, holder: mode.holder, since: mode.since };
    } catch (error) {
      return { mode: null, holder: null, since: null, unreadable: error.code ?? error.name };
    }
  }

  async function writeMode() {
    const temporary = `${modeFile}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify({ mode: 'media', holder, since: new Date().toISOString() }), { mode: 0o660 });
    await rename(temporary, modeFile);
  }

  return {
    lockFile,

    async acquire({ onWaiting } = {}) {
      let child = await attempt(false);
      if (!child) {
        const current = await whoHolds();
        log.info('Waiting for the work-mode lock.', current);
        if (onWaiting) await onWaiting(current);
        child = await attempt(true);
      }

      let released = false;
      let markLost;
      const lost = new Promise((resolve) => {
        markLost = resolve;
      });
      const exited = new Promise((resolve) => child.on('exit', resolve));
      child.on('exit', (code, signal) => {
        if (released) return;
        log.error('The work-mode lock was lost: its holder ended without being released.', { code, signal });
        markLost(new WorkModeLost('The work-mode lock was lost while the media server held it.'));
      });

      try {
        await writeMode();
      } catch (error) {
        released = true;
        child.stdin.end();
        await exited;
        throw new Error(`The work-mode lock was taken but mode.json could not be written: ${error.message}`);
      }
      log.info('Holding the work-mode lock.', { mode: 'media' });

      return {
        lost,
        async release() {
          if (released) return;
          released = true;
          child.stdin.end();
          await exited;
          log.info('Released the work-mode lock.');
        },
      };
    },
  };
}
