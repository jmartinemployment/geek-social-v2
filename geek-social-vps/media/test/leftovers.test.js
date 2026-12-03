import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { removeLeftovers } from '../leftovers.js';
import { memoryLog } from '../log.js';
import { writeSidecar } from '../store.js';
import { tempRoot } from './helpers.js';

async function stored(root, workspaceId, { kind = 'source', createdAt = '2020-01-01T00:00:00.000Z' } = {}) {
  const mediaId = randomUUID();
  await mkdir(path.join(root, workspaceId), { recursive: true });
  await writeFile(path.join(root, workspaceId, mediaId), Buffer.alloc(4));
  await writeSidecar(root, { mediaId, workspaceId, kind, contentType: 'video/mp4', bytes: 4, name: 'a.mp4', createdAt });
  return mediaId;
}

const names = async (root, workspaceId) => (await readdir(path.join(root, workspaceId))).sort();

describe('what a stop left behind', () => {
  it('is removed at the start, and every stored file, however old, upload or clip, is kept', async () => {
    const root = await tempRoot();
    const workspace = randomUUID();
    const upload = await stored(root, workspace);
    const clip = await stored(root, workspace, { kind: 'derived' });
    for (const name of [`${randomUUID()}.part`, `${randomUUID()}.json.tmp`, randomUUID(), `${randomUUID()}.json`]) {
      await writeFile(path.join(root, workspace, name), '{}');
    }

    const outcome = await removeLeftovers({ root, log: memoryLog() });

    assert.deepEqual(outcome, { removed: 4, unreadable: 0 });
    assert.deepEqual(await names(root, workspace), [upload, `${upload}.json`, clip, `${clip}.json`].sort());
  });

  it('leaves a workspace whose folder does not read as it is, says so, and still cleans the others', async () => {
    const root = await tempRoot();
    const broken = randomUUID();
    const media = await stored(root, broken);
    await writeFile(path.join(root, broken, media), Buffer.alloc(9));
    const part = `${randomUUID()}.part`;
    await writeFile(path.join(root, broken, part), 'x');
    const fine = randomUUID();
    await mkdir(path.join(root, fine), { recursive: true });
    await writeFile(path.join(root, fine, `${randomUUID()}.part`), 'x');
    const log = memoryLog();

    const outcome = await removeLeftovers({ root, log });

    assert.deepEqual(outcome, { removed: 1, unreadable: 1 });
    assert.ok((await names(root, broken)).includes(part), 'nothing in a folder that does not read is touched');
    assert.deepEqual(await names(root, fine), []);
    assert.ok(log.lines.some((line) => line.level === 'error' && line.workspaceId === broken));
  });
});
