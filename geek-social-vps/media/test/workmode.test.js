import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { memoryLog } from '../log.js';
import { createWorkMode, flockCommand, WorkModeLost } from '../workmode.js';
import { tempRoot } from './helpers.js';

// macOS has no flock(1), so the tests hold the lock with Python's fcntl.flock, which is the same flock(2) the RAG indexer takes and
// flock(1) takes on the VPS. The production command is checked for its shape below.
const HOLD = `
import fcntl, os, sys
fd = os.open(sys.argv[1], os.O_RDWR | os.O_CREAT, 0o660)
try:
    fcntl.flock(fd, fcntl.LOCK_EX | (0 if sys.argv[2] == "1" else fcntl.LOCK_NB))
except BlockingIOError:
    sys.exit(1)
print("held", flush=True)
sys.stdin.read()
`;
const python = (lockFile, wait) => ({ command: 'python3', args: ['-c', HOLD, lockFile, wait ? '1' : '0'] });

/** Another process (the RAG indexer, say) holding the lock until it is ended. */
async function otherHolder(dir) {
  const child = spawn('python3', ['-c', HOLD, path.join(dir, 'mode.lock'), '1'], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  await writeFile(path.join(dir, 'mode.json'), JSON.stringify({ mode: 'crawl', holder: 'geek-crawler-rag:test:1', since: '2026-12-02T00:00:00Z' }));
  return child;
}

describe('the work-mode lock', () => {
  it('is taken at once when free, says so in mode.json, and is free again once released', async () => {
    const dir = await tempRoot();
    const mode = createWorkMode({ dir, holder: 'media-test', log: memoryLog(), command: python });

    const lock = await mode.acquire();
    const written = JSON.parse(await readFile(path.join(dir, 'mode.json'), 'utf8'));
    assert.equal(written.mode, 'media');
    assert.equal(written.holder, 'media-test');
    await lock.release();

    const again = await mode.acquire();
    await again.release();
  });

  it('waits while the RAG indexer holds it, says who holds it, and is taken once the indexer lets go', async () => {
    const dir = await tempRoot();
    const indexer = await otherHolder(dir);
    const heard = [];
    const mode = createWorkMode({ dir, log: memoryLog(), command: python });

    let told;
    const waiting = new Promise((resolve) => {
      told = resolve;
    });
    let taken = false;
    const acquiring = mode.acquire({ onWaiting: async (holder) => { heard.push(holder); told(); } });
    void acquiring.then(() => {
      taken = true;
    });
    // The attempt that does not wait found the lock taken, which is what makes it say so; the indexer still holds it.
    await waiting;
    assert.equal(taken, false);
    assert.deepEqual(heard.map((h) => h.mode), ['crawl']);

    indexer.stdin.end();
    const lock = await acquiring;
    await lock.release();
  });

  it('is free again when its holder dies without letting go: the kernel releases it', async () => {
    const dir = await tempRoot();
    const indexer = await otherHolder(dir);
    const mode = createWorkMode({ dir, log: memoryLog(), command: python });
    const acquiring = mode.acquire();

    indexer.kill('SIGKILL');

    const lock = await acquiring;
    await lock.release();
  });

  it('says it was lost when the process holding it for the media server ends', async () => {
    const dir = await tempRoot();
    const children = [];
    const log = memoryLog();
    const mode = createWorkMode({
      dir,
      log,
      command: python,
      spawnImpl: (...args) => {
        const child = spawn(...args);
        children.push(child);
        return child;
      },
    });

    const lock = await mode.acquire();
    children.at(-1).kill('SIGKILL');

    assert.ok((await lock.lost) instanceof WorkModeLost);
    assert.ok(log.lines.some((line) => line.level === 'error'));
    await lock.release();
  });

  it('is taken on the VPS with flock(1), waiting in the kernel, and held until its stdin closes', () => {
    assert.deepEqual(flockCommand('/var/run/vps-workmode/mode.lock', false).args.slice(0, 3), ['-n', '-x', '/var/run/vps-workmode/mode.lock']);
    const waiting = flockCommand('/var/run/vps-workmode/mode.lock', true);
    assert.equal(waiting.command, 'flock');
    assert.deepEqual(waiting.args, ['-x', '/var/run/vps-workmode/mode.lock', '-c', 'echo held; exec cat >/dev/null']);
  });
});
