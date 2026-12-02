// The disk is the record: /srv/geek-social-media/{tenant_id}/{media_id}, with {media_id}.json beside it (the sidecar). An upload in
// progress is {media_id}.part; a sidecar being written is {media_id}.json.tmp. The tenant is part of every path, and every id that
// reaches a path is checked to be a UUID first, so no request can name a file outside its tenant's folder.

import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isUuid } from './token.js';

export const KINDS = new Set(['source', 'derived']);

function assertIds(tenantId, mediaId) {
  if (!isUuid(tenantId)) throw new Error(`"${tenantId}" is not a tenant id.`);
  if (mediaId !== undefined && !isUuid(mediaId)) throw new Error(`"${mediaId}" is not a media id.`);
}

export function tenantDir(root, tenantId) {
  assertIds(tenantId);
  return path.join(root, tenantId);
}

export function mediaPath(root, tenantId, mediaId) {
  assertIds(tenantId, mediaId);
  return path.join(root, tenantId, mediaId);
}

export const sidecarPath = (root, tenantId, mediaId) => `${mediaPath(root, tenantId, mediaId)}.json`;
export const partPath = (root, tenantId, mediaId) => `${mediaPath(root, tenantId, mediaId)}.part`;

/** The tenant folders under the root. Anything else there (the outbox, lost+found) is not a tenant. */
export async function listTenants(root) {
  const entries = await readdir(root, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory() && isUuid(entry.name)).map((entry) => entry.name);
}

/** Writes a sidecar whole or not at all: to {media_id}.json.tmp, then renamed over {media_id}.json. */
export async function writeSidecar(root, sidecar) {
  const target = sidecarPath(root, sidecar.tenantId, sidecar.mediaId);
  const temporary = `${target}.tmp`;
  await writeFile(temporary, JSON.stringify(sidecar), { flush: true });
  await rename(temporary, target);
}

function readSidecarText(text, file, tenantId, mediaId) {
  let sidecar;
  try {
    sidecar = JSON.parse(text);
  } catch {
    throw new Error(`The sidecar ${file} is not JSON.`);
  }
  const valid = sidecar
    && sidecar.tenantId === tenantId
    && sidecar.mediaId === mediaId
    && KINDS.has(sidecar.kind)
    && typeof sidecar.contentType === 'string'
    && Number.isSafeInteger(sidecar.bytes) && sidecar.bytes >= 0
    && typeof sidecar.name === 'string'
    && !Number.isNaN(Date.parse(sidecar.createdAt));
  if (!valid) throw new Error(`The sidecar ${file} does not describe the file beside it.`);
  return sidecar;
}

/**
 * Everything in one tenant's folder, sorted by what it is:
 * - files: a stored file with its sidecar (the sidecar's size checked against the file's own);
 * - parts: uploads in progress or abandoned, and sidecars half written;
 * - orphans: a file with no sidecar, or a sidecar with no file, left by a stop between the two writes;
 * - otherBytes: anything else in the folder, which still takes the tenant's disk.
 * A sidecar that does not read, or does not match its file, is raised: the folder is not what this server wrote.
 */
export async function scanTenant(root, tenantId) {
  const dir = tenantDir(root, tenantId);
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return { files: [], parts: [], orphans: [], otherBytes: 0 };
    throw error;
  }

  const data = new Map();
  const sidecars = new Set();
  const parts = [];
  let otherBytes = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name);
    const [id, ...rest] = entry.name.split('.');
    const suffix = rest.join('.');
    if (!isUuid(id)) {
      otherBytes += (await stat(file)).size;
    } else if (suffix === '') {
      const info = await stat(file);
      data.set(id, { size: info.size, mtimeMs: info.mtimeMs });
    } else if (suffix === 'json') {
      sidecars.add(id);
    } else if (suffix === 'part' || suffix === 'json.tmp') {
      const info = await stat(file);
      parts.push({ mediaId: id, file, bytes: info.size, mtimeMs: info.mtimeMs, upload: suffix === 'part' });
    } else {
      otherBytes += (await stat(file)).size;
    }
  }

  const files = [];
  const orphans = [];
  for (const [mediaId, info] of data) {
    if (!sidecars.has(mediaId)) {
      orphans.push({ mediaId, file: path.join(dir, mediaId), bytes: info.size, mtimeMs: info.mtimeMs });
      continue;
    }
    const file = sidecarPath(root, tenantId, mediaId);
    const sidecar = readSidecarText(await readFile(file, 'utf8'), file, tenantId, mediaId);
    if (sidecar.bytes !== info.size) throw new Error(`The sidecar ${file} says ${sidecar.bytes} bytes; the file is ${info.size}.`);
    files.push(sidecar);
  }
  for (const mediaId of sidecars) {
    if (data.has(mediaId)) continue;
    const file = sidecarPath(root, tenantId, mediaId);
    orphans.push({ mediaId, file, bytes: 0, mtimeMs: (await stat(file)).mtimeMs });
  }
  return { files, parts, orphans, otherBytes };
}

/**
 * The bytes a tenant's folder holds against its quota: every stored file, every orphan, everything else in the folder, and every
 * abandoned part. A part still being uploaded is counted by what it declared instead (inFlight), not by what has arrived so far.
 */
export function bytesInUse(scan, inFlightBytes, inFlightIds) {
  const stored = scan.files.reduce((sum, file) => sum + file.bytes, 0);
  const orphaned = scan.orphans.reduce((sum, orphan) => sum + orphan.bytes, 0);
  const abandoned = scan.parts.filter((part) => !inFlightIds.has(part.mediaId)).reduce((sum, part) => sum + part.bytes, 0);
  return stored + orphaned + abandoned + scan.otherBytes + inFlightBytes;
}

/** Deletes a stored file: the sidecar first, so a stop between the two leaves an orphan the sweep removes, never a listed file with no data. */
export async function deleteMedia(root, tenantId, mediaId) {
  const sidecar = sidecarPath(root, tenantId, mediaId);
  const file = mediaPath(root, tenantId, mediaId);
  const existed = await Promise.all([sidecar, file].map((target) => stat(target).then(() => true, (error) => {
    if (error.code === 'ENOENT') return false;
    throw error;
  })));
  if (!existed.some(Boolean)) return false;
  await rm(sidecar, { force: true });
  await rm(file, { force: true });
  return true;
}
