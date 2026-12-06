// The two routes publishing needs (plan, Step 6):
// - GET or HEAD /m/{token}: one file of one workspace, for an hour, to whoever holds the fetch token GeekAPI signed. Meta fetches a Reel
//   from here while it prepares it. A single byte range is served too, as a fetcher may ask for one. Nothing else is ever served.
// - POST /internal/push (GeekAPI's alone): sends one of the workspace's files to a YouTube upload GeekAPI opened, in one PUT, and
//   answers YouTube's id for the video. Only a resumable upload address on www.googleapis.com is accepted, so this server can be made
//   to send a file nowhere else. The upload address authorises the upload by itself; no Google token is ever on this server.

import { createReadStream } from 'node:fs';
import https from 'node:https';
import { mediaPath, recordFetch, scanWorkspace } from './store.js';
import { isUuid, TokenError, verifyFetchToken } from './token.js';

/** How long a push may go without a byte moving before it is stopped. */
export const PUSH_IDLE_MS = 2 * 60 * 1000;
const PUSH_ANSWER_LIMIT = 64 * 1024;

/** A resumable YouTube upload address GeekAPI opened: https, www.googleapis.com, the videos upload path, with its upload_id. */
export function isYouTubeUploadUrl(text) {
  if (typeof text !== 'string' || !URL.canParse(text)) return false;
  const url = new URL(text);
  return url.protocol === 'https:'
    && url.hostname === 'www.googleapis.com'
    && url.port === ''
    && url.username === ''
    && url.password === ''
    && url.pathname === '/upload/youtube/v3/videos'
    && url.searchParams.get('uploadType') === 'resumable'
    && (url.searchParams.get('upload_id') ?? '').length > 0;
}

/** One `bytes=start-end` range of a file of `size` bytes, or null for none; an unsatisfiable or multiple range is `{ invalid: true }`. */
export function readRange(header, size) {
  if (header === undefined) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return { invalid: true };
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    if (suffix === 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return { invalid: true };
  return { start, end };
}

/** deps: root, publicKey, nowSeconds, log, send, request (an https.request), isUploadUrl. */
export function createPublishRoutes({ root, publicKey, nowSeconds, log, send, request = https.request, isUploadUrl = isYouTubeUploadUrl }) {
  async function findFile(workspaceId, mediaId) {
    return (await scanWorkspace(root, workspaceId)).files.find((file) => file.mediaId === mediaId) ?? null;
  }

  const isoNow = () => new Date(nowSeconds() * 1000).toISOString();

  /** Writes a fetch's outcome onto the file's record. A failure to write it is logged; the fetch itself has already been answered. */
  async function note(workspaceId, mediaId, change) {
    try {
      if (!(await recordFetch(root, workspaceId, mediaId, change))) {
        log.error('A fetch was for a file no longer on the media server; nothing was recorded.', { workspaceId, mediaId });
      }
    } catch (error) {
      log.error('A fetch could not be written on the file\'s record.', { workspaceId, mediaId, error: error.message });
    }
  }

  /**
   * Streams bytes start to end of a file to the response. Answers finished when every byte was handed over, or the reason the answer
   * was cut off: the file could not be read, or the connection closed first.
   */
  function streamBytes(res, { file, start, end, mediaId }) {
    return new Promise((resolve) => {
      let finished = false;
      const stream = createReadStream(file, { start, end });
      stream.on('error', (error) => {
        log.error('A fetched file could not be read; the answer was cut off.', { mediaId, error: error.message });
        res.destroy(error);
        resolve({ finished: false, reason: `the file could not be read (${error.code ?? error.message})` });
      });
      res.on('finish', () => {
        finished = true;
      });
      res.on('close', () => {
        stream.destroy();
        resolve(finished ? { finished: true } : { finished: false, reason: 'the connection closed before every byte was sent' });
      });
      stream.pipe(res);
    });
  }

  /**
   * GET or HEAD /m/{token}. The token is never written to the log. A whole file that goes out sets the file's lastFetchedAt; a part of
   * one is logged only; a fetch cut off, or a link refused, is kept on the file's record with its reason (store.js, recordFetch).
   */
  async function fetchFile(req, res, token) {
    let allowed;
    try {
      allowed = verifyFetchToken(token, publicKey, nowSeconds());
    } catch (error) {
      if (!(error instanceof TokenError)) throw error;
      const named = error.claims;
      if (isUuid(named?.workspace_id) && isUuid(named?.media_id)) {
        await note(named.workspace_id, named.media_id, { failure: { at: isoNow(), kind: 'refused', reason: error.message } });
      }
      log.info('A fetch was refused.', { reason: error.message });
      return send(res, 401, { error: error.message, code: 'unauthorized' });
    }

    const { workspaceId, mediaId } = allowed;
    const file = await findFile(workspaceId, mediaId);
    if (!file) {
      log.error('A fetch named a file no longer on the media server.', { workspaceId, mediaId });
      return send(res, 404, { error: 'The file is no longer on the media server.', code: 'not_found' });
    }

    const range = readRange(req.headers.range, file.bytes);
    if (range?.invalid) {
      res.writeHead(416, { 'Content-Range': `bytes */${file.bytes}` });
      return res.end();
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? file.bytes - 1;
    const headers = {
      'Content-Type': file.contentType,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${file.bytes}` } : {}),
    };
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') return res.end();

    log.info('A file is being fetched.', { workspaceId, mediaId, range: Boolean(range) });
    const outcome = await streamBytes(res, { file: mediaPath(root, workspaceId, mediaId), start, end, mediaId });
    if (outcome.finished && !range) {
      await note(workspaceId, mediaId, { fetchedAt: isoNow() });
      log.info('A whole file was fetched.', { workspaceId, mediaId });
    } else if (outcome.finished) {
      log.info('A part of a file was fetched.', { workspaceId, mediaId, bytes: end - start + 1 });
    } else {
      await note(workspaceId, mediaId, { failure: { at: isoNow(), kind: 'cut_off', reason: outcome.reason } });
      log.error('A fetch was cut off; the file is kept, and the attempt is on its record.', { workspaceId, mediaId, reason: outcome.reason });
    }
  }

  /** The answer YouTube gave, read up to a limit: its status and its body as JSON, or null when it is not JSON. */
  function readAnswer(response) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size <= PUSH_ANSWER_LIMIT) chunks.push(chunk);
      });
      response.on('end', () => {
        let body = null;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          body = null;
        }
        resolve({ status: response.statusCode, body });
      });
      response.on('error', reject);
    });
  }

  /** Sends the file to the upload address in one PUT and answers YouTube's answer. Any failure to send is thrown with its reason. */
  function put(file, path, uploadUrl) {
    return new Promise((resolve, reject) => {
      const outgoing = request(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': file.contentType, 'Content-Length': file.bytes },
      });
      outgoing.setTimeout(PUSH_IDLE_MS, () => outgoing.destroy(new Error(`nothing moved for ${PUSH_IDLE_MS / 60_000} minutes`)));
      outgoing.on('error', reject);
      outgoing.on('response', (response) => readAnswer(response).then(resolve, reject));
      const stream = createReadStream(path);
      stream.on('error', (error) => outgoing.destroy(new Error(`the file could not be read (${error.code ?? error.message})`)));
      stream.pipe(outgoing);
    });
  }

  /** POST /internal/push: { workspaceId, mediaId, uploadUrl }. 200 { videoId, bytes }, or a refusal saying why. */
  async function push(res, body) {
    if (!body || typeof body !== 'object') return send(res, 400, { error: 'A JSON body is required.', code: 'invalid_request' });
    const { workspaceId, mediaId, uploadUrl } = body;
    if (!isUuid(workspaceId) || !isUuid(mediaId)) return send(res, 400, { error: 'workspaceId and mediaId are ids.', code: 'invalid_request' });
    if (!isUploadUrl(uploadUrl)) {
      return send(res, 400, { error: 'The upload address is not a resumable YouTube upload address.', code: 'invalid_request' });
    }

    const file = await findFile(workspaceId, mediaId);
    if (!file) return send(res, 404, { error: 'The workspace has no file with that id.', code: 'not_found' });
    if (!file.contentType.startsWith('video/')) return send(res, 400, { error: 'Only a video is sent to YouTube.', code: 'invalid_request' });

    log.info('A file is being sent to YouTube.', { workspaceId, mediaId, bytes: file.bytes });
    let answer;
    try {
      answer = await put(file, mediaPath(root, workspaceId, mediaId), uploadUrl);
    } catch (error) {
      log.error('A file could not be sent to YouTube.', { mediaId, error: error.message });
      return send(res, 502, { error: `The file could not be sent to YouTube: ${error.message}.`, code: 'push_failed' });
    }

    if ((answer.status === 200 || answer.status === 201) && typeof answer.body?.id === 'string' && answer.body.id.length > 0) {
      log.info('YouTube took the file.', { mediaId, videoId: answer.body.id });
      return send(res, 200, { videoId: answer.body.id, bytes: file.bytes });
    }
    const said = typeof answer.body?.error?.message === 'string' ? `: ${answer.body.error.message.slice(0, 300)}` : '';
    log.error('YouTube did not take the file.', { mediaId, status: answer.status });
    return send(res, 502, { error: `YouTube answered ${answer.status} and did not take the video${said}`, code: 'push_failed' });
  }

  return { fetchFile, push };
}
