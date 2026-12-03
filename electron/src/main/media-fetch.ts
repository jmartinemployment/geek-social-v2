import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import type { ClientRequest, IncomingMessage } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { MediaType } from "../shared/desktop.ts";
import { exactBytes, sizeWords, waitWords } from "../shared/words.ts";
import { codeOf } from "./errors.ts";
import { isMediaFetch } from "./settings.ts";

/** How long the media server may go without sending a byte before the fetch is stopped. */
export const FETCH_IDLE_MS = 2 * 60_000;
const LARGEST_REFUSAL = 64 * 1024;

export type OpenGet = (url: URL, options: RequestOptions, answered: (response: IncomingMessage) => void) => ClientRequest;

export interface FetchOrder {
  /** The media server's signed `/m/{token}` address for one file. */
  fetchUrl: string;
  /** A file of the app's own in the computer's temporary folder. It must not exist yet. */
  to: string;
  /** The type GeekAPI says the file is. The media server must say the same. */
  contentType: MediaType;
  /** The most the file may be. A larger one is not fetched. */
  maxBytes: number;
  signal: AbortSignal;
  open?: OpenGet;
  idleMs?: number;
}

/** "fetched" is said only when every byte the media server said it would send has been written to `to`, and no more. */
export type FetchResult = { kind: "fetched"; bytes: number; sha256: string } | { kind: "failed"; why: string } | { kind: "cancelled"; why: string };

const refusal = z.object({ error: z.string().min(1).max(1000), code: z.string().min(1).max(100) });

/** Nothing came for too long. */
class StoppedAnsweringError extends Error {}
/** The media server sent more than it said it would. */
class TooLongError extends Error {}

/**
 * Fetches one staged file from the media server, and from nowhere else, into a file of the app's own on this computer. Only a 200
 * for the type GeekAPI named, with a Content-Length within the kind's limit, is read; the file is "fetched" only when exactly that
 * many bytes came and were written. Redirects are not followed and nothing is tried again.
 */
export function fetchMedia(order: FetchOrder): Promise<FetchResult> {
  if (!isMediaFetch(order.fetchUrl)) return Promise.resolve({ kind: "failed", why: "The file's address is not the media server's, so nothing was fetched." });
  if (order.signal.aborted) return Promise.resolve({ kind: "cancelled", why: "The save was cancelled before anything was fetched." });
  const open = order.open ?? httpsRequest;
  const idleMs = order.idleMs ?? FETCH_IDLE_MS;

  return new Promise<FetchResult>((resolve) => {
    let settled = false;
    let received = 0;
    let expected: number | null = null;
    let writing: Promise<void> | null = null;

    const finish = (result: FetchResult) => {
      if (settled) return;
      settled = true;
      order.signal.removeEventListener("abort", cancel);
      request.destroy();
      // The file being written is closed before the answer is given, so whoever asked can remove it at once.
      if (writing) writing.then(() => resolve(result), () => resolve(result));
      else resolve(result);
    };
    const fail = (why: string) => finish({ kind: "failed", why });
    const cancel = () => finish({ kind: "cancelled", why: `The save was cancelled after ${sizeWords(received)} had been fetched, so nothing was saved.` });

    const request = open(new URL(order.fetchUrl), { method: "GET", headers: { Accept: order.contentType } }, (response) => {
      const status = response.statusCode ?? 0;
      if (status !== 200) {
        readRefusal(response).then(
          (sentence) => fail(sentence ? `The media server refused the fetch (HTTP ${status}): ${sentence}` : `The media server refused the fetch (HTTP ${status}).`),
          () => fail(`The media server refused the fetch (HTTP ${status}).`),
        );
        return;
      }
      const type = response.headers["content-type"];
      if (type !== order.contentType) return fail(`The media server says the file is ${type ?? "of no type"}, not ${order.contentType}, so it was not saved.`);
      const length = response.headers["content-length"];
      expected = length !== undefined && /^\d+$/.test(length) ? Number(length) : null;
      if (expected === null || !Number.isSafeInteger(expected)) return fail("The media server did not say how big the file is, so it was not saved.");
      if (expected === 0) return fail("The media server's file is empty, so it was not saved.");
      if (expected > order.maxBytes) return fail(`The file is ${sizeWords(expected)}; one of its kind is at most ${sizeWords(order.maxBytes)}, so it was not saved.`);
      const whole = expected;
      const hash = createHash("sha256");
      const count = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          received += chunk.length;
          if (received > whole) return done(new TooLongError(`The media server sent more than the ${exactBytes(whole)} it said, so the file was not saved.`));
          hash.update(chunk);
          done(null, chunk);
        },
      });
      // `wx`: the file is the app's own and new; flush: its bytes are on the disk before it is said to be fetched.
      writing = pipeline(response, count, createWriteStream(order.to, { flags: "wx", flush: true }));
      writing.then(
        () => {
          if (received !== whole) return fail(`The media server sent ${exactBytes(received)} of the ${exactBytes(whole)} it said, so the file was not saved.`);
          finish({ kind: "fetched", bytes: received, sha256: hash.digest("hex") });
        },
        (err: unknown) => fail(whyStopped(err, received, whole, idleMs)),
      );
    });
    request.setTimeout(idleMs, () => request.destroy(new StoppedAnsweringError()));
    request.on("error", (err) => fail(whyStopped(err, received, expected, idleMs)));
    order.signal.addEventListener("abort", cancel, { once: true });
    request.end();
  });
}

function whyStopped(err: unknown, received: number, expected: number | null, idleMs: number): string {
  if (err instanceof TooLongError) return err.message;
  if (err instanceof StoppedAnsweringError) return `The media server stopped sending for ${waitWords(idleMs)}, so the fetch was stopped and nothing was saved.`;
  const code = codeOf(err);
  if (expected === null) return `The media server could not be reached (${code}), so nothing was saved.`;
  return `The fetch stopped after ${sizeWords(received)} of ${sizeWords(expected)} (${code}), so nothing was saved.`;
}

/** The media server's sentence in a refusal, or null when its body is not one. Anything else in it is never shown. */
async function readRefusal(response: IncomingMessage): Promise<string | null> {
  let text = "";
  response.setEncoding("utf8");
  for await (const part of response) {
    text += part as string;
    if (text.length > LARGEST_REFUSAL) {
      response.destroy();
      return null;
    }
  }
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    // A body that is not JSON is no sentence of the media server's; the status alone is said.
    return null;
  }
  const parsed = refusal.safeParse(body);
  return parsed.success ? parsed.data.error : null;
}
