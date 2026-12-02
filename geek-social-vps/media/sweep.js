// The daily sweep. It decides everything first and deletes only once every decision is made, so a GeekAPI that cannot answer stops
// the whole sweep before a single file is deleted. A stored file is deleted only on GeekAPI's own word that nothing uses it:
// - an upload (source) is kept 14 days after it arrived, so a second run with another angle can use it, then deleted if unused;
// - a clip (derived) is deleted 24 hours after GeekAPI first said nothing uses it; its sidecar records since when;
// - a part (an upload that stopped, a sidecar half written) is deleted 24 hours after it was last written, unless it is uploading now;
// - an orphan (a file without its sidecar, or a sidecar without its file) is deleted 24 hours after it was last written.
// Parts and orphans are never anything a run or a post can use: a run names only a stored file, which has both halves.

import { rm } from 'node:fs/promises';
import { deleteMedia, listTenants, scanTenant, writeSidecar } from './store.js';

export const SOURCE_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
export const UNUSED_CLIP_KEEP_MS = 24 * 60 * 60 * 1000;
export const STALE_PART_MS = 24 * 60 * 60 * 1000;

/** When an upload is deleted if nothing uses it then: 14 days after it arrived. A clip has no fixed day. */
export function deletesAt(sidecar) {
  return sidecar.kind === 'source' ? new Date(Date.parse(sidecar.createdAt) + SOURCE_KEEP_MS).toISOString() : null;
}

/**
 * One sweep at nowMs. Answers what it deleted and what it kept, or, when GeekAPI could not answer, that it stopped and deleted nothing.
 * deps: root, geekapi ({ isReferenced }), inFlight, log.
 */
export async function sweep({ root, geekapi, inFlight, log }, nowMs) {
  const deletions = [];
  const kept = [];

  try {
    for (const tenantId of await listTenants(root)) {
      const scan = await scanTenant(root, tenantId);

      for (const part of scan.parts) {
        if (!inFlight.has(part.mediaId) && nowMs - part.mtimeMs >= STALE_PART_MS) deletions.push({ tenantId, mediaId: part.mediaId, file: part.file, why: 'stale part' });
      }
      for (const orphan of scan.orphans) {
        if (nowMs - orphan.mtimeMs >= STALE_PART_MS) deletions.push({ tenantId, mediaId: orphan.mediaId, file: orphan.file, why: 'orphan' });
      }

      for (const file of scan.files) {
        if (inFlight.has(file.mediaId)) continue;
        if (file.kind === 'source') {
          if (nowMs - Date.parse(file.createdAt) < SOURCE_KEEP_MS) continue;
          if (await geekapi.isReferenced(tenantId, file.mediaId)) {
            kept.push({ tenantId, mediaId: file.mediaId, why: 'in use' });
          } else {
            deletions.push({ tenantId, mediaId: file.mediaId, why: 'upload older than 14 days, unused' });
          }
          continue;
        }

        if (await geekapi.isReferenced(tenantId, file.mediaId)) {
          if (file.unusedSince !== undefined) {
            const { unusedSince: _cleared, ...used } = file;
            await writeSidecar(root, used);
          }
          kept.push({ tenantId, mediaId: file.mediaId, why: 'in use' });
        } else if (file.unusedSince === undefined) {
          await writeSidecar(root, { ...file, unusedSince: new Date(nowMs).toISOString() });
          kept.push({ tenantId, mediaId: file.mediaId, why: 'unused from now' });
        } else if (nowMs - Date.parse(file.unusedSince) >= UNUSED_CLIP_KEEP_MS) {
          deletions.push({ tenantId, mediaId: file.mediaId, why: 'clip unused for 24 hours' });
        } else {
          kept.push({ tenantId, mediaId: file.mediaId, why: 'unused, not yet for 24 hours' });
        }
      }
    }
  } catch (error) {
    log.error('The sweep stopped before deleting anything.', { error: error.message });
    return { stopped: error.message, deleted: [], kept };
  }

  const deleted = [];
  for (const deletion of deletions) {
    if (deletion.file) {
      await rm(deletion.file, { force: true });
    } else {
      await deleteMedia(root, deletion.tenantId, deletion.mediaId);
    }
    deleted.push(deletion);
    log.info('The sweep deleted a file.', { tenantId: deletion.tenantId, mediaId: deletion.mediaId, why: deletion.why });
  }
  return { stopped: null, deleted, kept };
}
