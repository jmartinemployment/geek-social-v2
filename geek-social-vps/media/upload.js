// POST /upload: one file, streamed to disk, for the workspace and file the upload token names.
//
// Every check that can be made before a byte arrives is made first (the token, the type, the size, the disk, the quota), and only
// then is the client told to send (100 Continue), so a refused 10 GB upload is refused before it is sent. The file is written to
// {media_id}.part, opened with O_EXCL so a token cannot write a file twice, renamed into place only once every declared byte has
// arrived and been flushed, and described by its sidecar last. Anything short of that removes the part and says so.

import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { bytesInUse, mediaPath, partPath, scanWorkspace, sidecarPath, workspaceDir, writeSidecar } from './store.js';
import { TokenError, verifyUploadToken } from './token.js';

/** How long an upload may go without a byte before it is dropped. */
export const IDLE_MS = 120_000;

export class UploadRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Runs one workspace's checks and reservations one at a time, so two uploads cannot both pass a quota only one of them fits. */
function createWorkspaceLocks() {
  const tails = new Map();
  return async function withWorkspace(workspaceId, work) {
    const previous = tails.get(workspaceId) ?? Promise.resolve();
    let release;
    const mine = new Promise((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => mine);
    tails.set(workspaceId, tail);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (tails.get(workspaceId) === tail) tails.delete(workspaceId);
    }
  };
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function declaredLength(req) {
  if (req.headers['transfer-encoding'] !== undefined) {
    throw new UploadRefusal(411, 'length_required', 'Send the file with its Content-Length, not in chunks.');
  }
  const text = req.headers['content-length'];
  if (text === undefined || !/^\d{1,15}$/.test(text)) throw new UploadRefusal(411, 'length_required', 'Send the file with its Content-Length.');
  const length = Number(text);
  if (length === 0) throw new UploadRefusal(400, 'invalid_request', 'The file is empty.');
  return length;
}

/**
 * The upload route. deps: root, publicKey, minFreeBytes, statfs (fs.promises.statfs), nowSeconds, report (the outbox), log, and
 * inFlight (a Map of media id to { workspaceId, bytes } shared with the list route).
 */
export function createUploadHandler({ root, publicKey, minFreeBytes, statfs, nowSeconds, report, log, inFlight }) {
  const withWorkspace = createWorkspaceLocks();

  /** Every check before a byte is read; on success the file's declared size is reserved against the quota until the upload ends. */
  async function admit(req) {
    const authorization = req.headers.authorization ?? '';
    if (!authorization.startsWith('Bearer ')) throw new UploadRefusal(401, 'unauthorized', 'Send the upload token as a Bearer token.');
    let allowed;
    try {
      allowed = verifyUploadToken(authorization.slice('Bearer '.length).trim(), publicKey, nowSeconds());
    } catch (error) {
      if (error instanceof TokenError) throw new UploadRefusal(401, 'unauthorized', error.message);
      throw error;
    }

    const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (contentType !== allowed.contentType) {
      throw new UploadRefusal(415, 'invalid_request', `The token is for a ${allowed.contentType} file; this one says ${contentType || 'nothing'}.`);
    }

    const length = declaredLength(req);
    if (length > allowed.maxBytes) {
      throw new UploadRefusal(413, 'invalid_request', `The token allows ${allowed.maxBytes} bytes; this file is ${length}.`);
    }

    const disk = await statfs(root);
    if (disk.bavail * disk.bsize - length < minFreeBytes) {
      throw new UploadRefusal(507, 'disk_full', 'The media server is short of disk space; nothing was stored. Try again later.');
    }

    return withWorkspace(allowed.workspaceId, async () => {
      const { workspaceId, mediaId } = allowed;
      const used = inFlight.has(mediaId)
        || await exists(partPath(root, workspaceId, mediaId))
        || await exists(mediaPath(root, workspaceId, mediaId))
        || await exists(sidecarPath(root, workspaceId, mediaId));
      if (used) {
        throw new UploadRefusal(409, 'conflict', 'This token has already been used. Ask for a new one.');
      }

      const scan = await scanWorkspace(root, workspaceId);
      let reserved = 0;
      const ids = new Set();
      for (const [id, upload] of inFlight) {
        ids.add(id);
        if (upload.workspaceId === workspaceId) reserved += upload.bytes;
      }
      if (bytesInUse(scan, reserved, ids) + length > allowed.quotaBytes) {
        throw new UploadRefusal(409, 'quota', 'This file would take the workspace past its storage quota. Delete files you no longer need, then try again.');
      }

      inFlight.set(mediaId, { workspaceId, bytes: length });
      return { ...allowed, length };
    });
  }

  /** Streams the body to the part file. Resolves when every declared byte is on disk; raises on anything else. */
  async function receive(req, file, length) {
    let received = 0;
    const counter = new Transform({
      transform(chunk, _encoding, done) {
        received += chunk.length;
        done(received > length ? new UploadRefusal(400, 'invalid_request', 'More bytes arrived than the upload declared.') : null, chunk);
      },
    });
    req.setTimeout(IDLE_MS, () => req.destroy(new UploadRefusal(408, 'timeout', 'The upload stopped sending.')));
    // wx: O_EXCL, so a second upload of the same file fails to open rather than writing over the first. flush: fsync before close.
    await pipeline(req, counter, createWriteStream(file, { flags: 'wx', flush: true }));
    if (received !== length) {
      throw new UploadRefusal(400, 'invalid_request', `The upload ended after ${received} of ${length} bytes.`);
    }
  }

  return async function handleUpload(req, res, send) {
    let admitted;
    try {
      admitted = await admit(req);
    } catch (error) {
      if (!(error instanceof UploadRefusal)) throw error;
      // Nothing was asked of the client yet; close after answering, so a client that sends anyway is not read. A page in Chrome
      // cannot ask first (Expect: 100-continue) and sends the whole body: closing under it would show Chrome a network error
      // instead of this answer, so for the site's pages the rest is read and dropped, and the answer reaches them.
      if (!res.getHeader('Access-Control-Allow-Origin')) res.setHeader('Connection', 'close');
      return send(res, error.status, { error: error.message, code: error.code });
    }

    const { workspaceId, mediaId, length } = admitted;
    const part = partPath(root, workspaceId, mediaId);
    try {
      await mkdir(workspaceDir(root, workspaceId), { recursive: true });
      if ((req.headers.expect ?? '').toLowerCase() === '100-continue') res.writeContinue();
      await receive(req, part, length);
      await rename(part, mediaPath(root, workspaceId, mediaId));
      const sidecar = {
        mediaId,
        workspaceId,
        kind: 'source',
        contentType: admitted.contentType,
        bytes: length,
        name: admitted.name,
        createdAt: new Date(nowSeconds() * 1000).toISOString(),
      };
      try {
        await writeSidecar(root, sidecar);
      } catch (error) {
        await rm(mediaPath(root, workspaceId, mediaId), { force: true });
        throw error;
      }
    } catch (error) {
      await rm(part, { force: true });
      const refusal = error instanceof UploadRefusal ? error : null;
      log.error('An upload was not stored.', { workspaceId, mediaId, error: error.message, code: refusal?.code ?? 'failed' });
      if (!res.headersSent && !res.destroyed) {
        res.setHeader('Connection', 'close');
        return send(res, refusal?.status ?? 500, {
          error: refusal?.message ?? 'The media server could not store the file. Nothing was kept.',
          code: refusal?.code ?? 'failed',
        });
      }
      return undefined;
    } finally {
      inFlight.delete(mediaId);
    }

    log.info('An upload was stored.', { workspaceId, mediaId, bytes: length });
    send(res, 201, { mediaId, bytes: length });
    try {
      await report({ type: 'media_stored', workspaceId, mediaId });
    } catch (error) {
      log.error('A stored upload could not be put in the outbox; GeekAPI will not hear of it until Uploads is read.', { workspaceId, mediaId, error: error.message });
    }
    return undefined;
  };
}
