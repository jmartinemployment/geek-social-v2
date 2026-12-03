import type { ClientRequest, IncomingMessage } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { exactBytes, sizeWords, waitWords } from "../shared/words.ts";
import { codeOf } from "./json-file.ts";
import { MEDIA_UPLOAD, isMediaUpload } from "./settings.ts";

/** How long the media server may take to say "go ahead" after the headers, before anything is sent. */
export const CONTINUE_WAIT_MS = 60_000;
/** How long the connection may go without a byte either way before the upload is stopped. The media server drops one at two minutes. */
export const IDLE_MS = 2 * 60_000;
const LARGEST_ANSWER = 64 * 1024;

export type OpenRequest = (url: URL, options: RequestOptions, answered: (response: IncomingMessage) => void) => ClientRequest;

/** The file being sent: its size and type as they were when it was chosen, and its bytes from the start. */
export interface SendSource {
  size: number;
  type: string;
  read: () => Readable;
}

export type SendProgress = { phase: "waiting" } | { phase: "sending"; percent: number } | { phase: "confirming" };

export type SendResult = { kind: "stored"; mediaId: string; bytes: number } | { kind: "failed"; why: string } | { kind: "cancelled"; why: string };

export interface SendOrder {
  uploadUrl: string;
  /** The upload token GeekAPI signed for this one file. It goes to the media server and nowhere else. */
  token: string;
  /** The id GeekAPI issued with the token. The media server's answer must name it. */
  mediaId: string;
  source: SendSource;
  progress: (now: SendProgress) => void;
  signal: AbortSignal;
  open?: OpenRequest;
  waits?: { continueMs: number; idleMs: number };
}

const stored = z.object({ mediaId: z.string(), bytes: z.number().int() });
const refusal = z.object({ error: z.string().min(1).max(1000), code: z.string().min(1).max(100) });

/** The file's bytes did not come out as they were when it was chosen. */
class FileChangedError extends Error {}
/** Nothing came either way for too long. */
class StoppedAnsweringError extends Error {}

/**
 * Sends one file to the media server in one streamed POST, and says whether it was stored. Only the headers go first: the body
 * waits until the server answers 100 Continue, which it does only after checking the token, the type, the size, the quota and its
 * disk, so a refused file is refused before a byte of it is sent. "stored" is answered only for a 201 that names the id GeekAPI
 * issued and counts exactly the bytes sent, which are exactly the file's size. Everything else is a failure, with its reason,
 * including a connection that drops and a file that changes part way. Nothing is tried again and nothing is resumed.
 */
export function sendFile(order: SendOrder): Promise<SendResult> {
  if (!isMediaUpload(order.uploadUrl)) {
    return Promise.resolve({ kind: "failed", why: "The upload address is not the media server's, so nothing was sent." });
  }
  if (order.signal.aborted) return Promise.resolve({ kind: "cancelled", why: "The upload was cancelled before anything was sent." });
  const open = order.open ?? httpsRequest;
  const { continueMs, idleMs } = order.waits ?? { continueMs: CONTINUE_WAIT_MS, idleMs: IDLE_MS };
  const { size, type } = order.source;
  const report = onlyChanges(order.progress);

  return new Promise<SendResult>((resolve) => {
    let settled = false;
    let sent = 0;
    let answering = false;
    let stream: Readable | null = null;

    const finish = (result: SendResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(continueTimer);
      order.signal.removeEventListener("abort", cancel);
      stream?.destroy();
      request.destroy();
      resolve(result);
    };
    const fail = (why: string) => finish({ kind: "failed", why });
    const cancel = () =>
      finish({
        kind: "cancelled",
        why:
          sent === size
            ? "The upload was cancelled after the whole file had been sent, before the media server answered. It may have been stored: check Uploads before sending it again."
            : `The upload was cancelled after ${sizeWords(sent)} of ${sizeWords(size)}, so the file was not stored.`,
      });

    const request = open(
      new URL(MEDIA_UPLOAD),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${order.token}`,
          "Content-Type": type,
          "Content-Length": String(size),
          Expect: "100-continue",
        },
      },
      (response) => {
        answering = true;
        readAnswer(response).then(
          (answer) => finish(judge(answer, order.mediaId, sent, size)),
          () => fail("The connection dropped before the media server finished answering, so the upload is not counted as stored. Check Uploads before sending it again."),
        );
      },
    );
    request.setTimeout(idleMs, () => request.destroy(new StoppedAnsweringError()));
    request.on("error", (err) => {
      // Once the server has begun to answer, its answer decides; a connection closing under it is that answer's failure.
      if (answering) return;
      fail(whyStopped(err, sent, size, idleMs));
    });
    request.on("continue", () => {
      clearTimeout(continueTimer);
      if (settled) return;
      report({ phase: "sending", percent: 0 });
      try {
        stream = order.source.read();
      } catch (err) {
        return fail(readWords(err));
      }
      const count = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          sent += chunk.length;
          if (sent > size) return done(new FileChangedError(`The file grew while it was being sent: it is now more than its ${exactBytes(size)}, so it was not uploaded. Choose it again.`));
          report({ phase: "sending", percent: Math.floor((sent / size) * 100) });
          done(null, chunk);
        },
        flush(done) {
          done(sent === size ? null : new FileChangedError(`The file ended after ${exactBytes(sent)} of its ${exactBytes(size)}: it changed while it was being sent, so it was not uploaded.`));
        },
      });
      // These are heard before the pipeline's own handlers, so the file's reason is said and not the connection's.
      stream.once("error", (err) => fail(readWords(err)));
      count.once("error", (err) => fail(err.message));
      pipeline(stream, count, request).then(
        () => {
          if (!settled) report({ phase: "confirming" });
        },
        (err: Error) => {
          // Usually the handler that heard it first has said this already, and this does nothing. Once the server has begun
          // to answer, its answer decides.
          if (!answering) fail(whyStopped(err, sent, size, idleMs));
        },
      );
    });
    const continueTimer = setTimeout(() => fail(`The media server did not say to go ahead within ${waitWords(continueMs)}, so nothing was sent.`), continueMs);
    order.signal.addEventListener("abort", cancel, { once: true });
    report({ phase: "waiting" });
    // The headers go now, alone. The body waits for "continue".
    request.flushHeaders();
  });
}

interface Answer {
  status: number;
  body: string;
}

function judge(answer: Answer, mediaId: string, sent: number, size: number): SendResult {
  if (answer.status === 201) {
    const parsed = stored.safeParse(parseJson(answer.body));
    if (!parsed.success) return { kind: "failed", why: "The media server answered 201 but its answer could not be read, so the upload is not counted as stored. Check Uploads before sending it again." };
    if (parsed.data.mediaId !== mediaId) return { kind: "failed", why: "The media server stored a file under another id than the one GeekAPI issued, so the upload is not counted as stored." };
    if (parsed.data.bytes !== sent || sent !== size) {
      return { kind: "failed", why: `The media server counted ${exactBytes(parsed.data.bytes)}, but ${exactBytes(sent)} of the file's ${exactBytes(size)} were sent, so the upload is not counted as stored.` };
    }
    return { kind: "stored", mediaId, bytes: sent };
  }
  const parsed = refusal.safeParse(parseJson(answer.body));
  // The server's sentence is written for people. Anything else in its body is never shown.
  return { kind: "failed", why: parsed.success ? `The media server refused it (HTTP ${answer.status}): ${parsed.data.error}` : `The media server refused it (HTTP ${answer.status}).` };
}

function whyStopped(err: Error, sent: number, size: number, idleMs: number): string {
  if (err instanceof FileChangedError) return err.message;
  if (err instanceof StoppedAnsweringError) return `The media server stopped answering for ${waitWords(idleMs)}, so the upload was stopped after ${sizeWords(sent)} of ${sizeWords(size)}.`;
  const code = codeOf(err);
  if (sent === 0) return `The media server could not be reached (${code}), so nothing was sent.`;
  if (sent < size) return `The connection to the media server dropped after ${sizeWords(sent)} of ${sizeWords(size)} (${code}), so the file was not stored.`;
  return `The connection dropped after the whole file was sent, before the media server answered (${code}). It may have been stored: check Uploads before sending it again.`;
}

function readWords(err: unknown): string {
  if (err instanceof FileChangedError) return err.message;
  return `The file could not be read (${codeOf(err)}), so it was not uploaded.`;
}

/** Calls `progress` only when what it would say is different from the last time. */
function onlyChanges(progress: (now: SendProgress) => void): (now: SendProgress) => void {
  let last = "";
  return (now) => {
    const key = JSON.stringify(now);
    if (key === last) return;
    last = key;
    progress(now);
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // A body that is not JSON is no answer the uploader reads; the status alone is said.
    return null;
  }
}

async function readAnswer(response: IncomingMessage): Promise<Answer> {
  let text = "";
  response.setEncoding("utf8");
  for await (const part of response) {
    text += part as string;
    if (text.length > LARGEST_ANSWER) {
      // Longer than any answer the media server gives: only its status is used.
      response.destroy();
      return { status: response.statusCode ?? 0, body: "" };
    }
  }
  return { status: response.statusCode ?? 0, body: text };
}
