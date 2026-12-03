// What a stop leaves behind, removed at the start. Media is never deleted here: a stored file (an upload or a clip, each with its
// sidecar) stays until the person deletes it. What goes is only what was never stored:
// - an upload's part, and a sidecar half written: incomplete by definition;
// - a file without its sidecar, or a sidecar without its file: a store that stopped between its two writes. An upload in that state
//   was never confirmed to the person (they were told it failed, and the original is still theirs); a clip in that state belongs to
//   a cut whose job runs again from its start.
// Nothing is uploading or cutting when the server starts, so none of these can be in use.

import { rm } from 'node:fs/promises';
import { listWorkspaces, scanWorkspace } from './store.js';

/** Removes what a stop left behind in every workspace. A workspace whose folder does not read is said and left as it is. */
export async function removeLeftovers({ root, log }) {
  let removed = 0;
  let unreadable = 0;
  for (const workspaceId of await listWorkspaces(root)) {
    let scan;
    try {
      scan = await scanWorkspace(root, workspaceId);
    } catch (error) {
      unreadable += 1;
      log.error('A workspace\'s folder could not be read at the start; nothing in it was touched.', { workspaceId, error: error.message });
      continue;
    }
    for (const leftover of [...scan.parts, ...scan.orphans]) {
      await rm(leftover.file, { force: true });
      removed += 1;
      log.info('Removed what a stop left behind.', { workspaceId, mediaId: leftover.mediaId, file: leftover.file });
    }
  }
  return { removed, unreadable };
}
