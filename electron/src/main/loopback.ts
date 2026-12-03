import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { CALLBACK_PATH } from "./settings.ts";

export interface Loopback {
  /** The address the browser is sent back to: this computer only, on a port the system chose. */
  redirectUri: string;
  /** The address the browser came back with, once. Rejects when nothing came in time, the sign-in was given up, or the listener failed. */
  answer: Promise<URL>;
  close: () => void;
}

/** Nothing came back from the browser in time. */
export class NoAnswerError extends Error {
  constructor() {
    super("Nothing came back from your browser in five minutes.");
    this.name = "NoAnswerError";
  }
}

/** The sign-in was given up. */
export class GivenUpError extends Error {
  constructor() {
    super("The sign-in was stopped.");
    this.name = "GivenUpError";
  }
}

/** What listened for the browser's answer stopped working before the answer came. */
export class ListenerFailedError extends Error {
  constructor(cause: unknown) {
    super("This computer stopped listening for your browser's answer.", { cause });
    this.name = "ListenerFailedError";
  }
}

/** Waits on 127.0.0.1 for the one answer that carries this sign-in's own state. Anything else is turned away and waited past. */
export async function listenForAnswer(state: string, waitMs: number): Promise<Loopback> {
  const answered = Promise.withResolvers<URL>();
  // The sign-in may be given up before anything waits for the answer.
  answered.promise.catch(() => undefined);
  let redirectUri = "";
  const server = createServer((request, response) => {
    const own = new URL(redirectUri);
    // The request's target is read for its path and query only. The answer is built on the redirect URI itself, so an
    // absolute target naming another host can never become the address the code is exchanged with.
    const target = new URL(request.url ?? "/", own.origin);
    const ours = request.method === "GET" && request.headers.host === own.host && target.origin === own.origin && target.pathname === CALLBACK_PATH;
    if (!ours) return page(response, 404, "Nothing is here.");
    if (target.searchParams.get("state") !== state) return page(response, 400, "This is not the answer to the sign-in the uploader started.");
    page(response, 200, "The uploader has your answer. You can close this page and go back to the app.");
    stop(server, timer);
    const answer = new URL(redirectUri);
    answer.search = target.search;
    answered.resolve(answer);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host: "127.0.0.1", port: 0, exclusive: true }, () => {
      server.off("error", reject);
      resolve();
    });
  });
  // A failure after listening would otherwise be an uncaught error in the main process. It ends this sign-in, and says so.
  server.on("error", (err) => {
    stop(server, timer);
    answered.reject(new ListenerFailedError(err));
  });
  redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`;
  const timer = setTimeout(() => {
    stop(server, timer);
    answered.reject(new NoAnswerError());
  }, waitMs);
  return {
    redirectUri,
    answer: answered.promise,
    close: () => {
      stop(server, timer);
      answered.reject(new GivenUpError());
    },
  };
}

function stop(server: Server, timer: NodeJS.Timeout): void {
  clearTimeout(timer);
  server.close();
}

function page(response: ServerResponse, status: number, words: string): void {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    Connection: "close",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Geek-Social-v2 Uploader</title></head><body><p>${words}</p></body></html>`);
}
