import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { codeOf } from "./json-file.ts";

/** The window's own address. Its files are the app's, and no page from anywhere else is ever loaded. */
export const SCREEN_SCHEME = "geek-social-v2-window";
export const SCREEN_ORIGIN = `${SCREEN_SCHEME}://app`;

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

const NOT_THERE = new Set(["ENOENT", "ENOTDIR", "EISDIR"]);

const POLICY = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join("; ");

/** Whether an address is the window's own. Node gives a scheme of our own no origin, so its parts are compared. */
export const isOurs = (url: URL) => `${url.protocol}//${url.host}` === SCREEN_ORIGIN;

/** Answers the window with one of the app's own files. */
export async function answerScreen(request: Request, folder: string): Promise<Response> {
  const url = new URL(request.url);
  const type = TYPES[extname(url.pathname)];
  if (request.method !== "GET" || !isOurs(url) || !type) return new Response(null, { status: 404 });
  let path: string;
  try {
    path = normalize(join(folder, decodeURIComponent(url.pathname)));
  } catch {
    // An address that does not decode names no file of the app's.
    return new Response(null, { status: 404 });
  }
  if (!path.startsWith(folder + sep)) return new Response(null, { status: 404 });
  let contents: Buffer;
  try {
    contents = await readFile(path);
  } catch (err) {
    // A file the app does not have is a 404, as a web server says it. Any other failure to read one of its own files fails the
    // request, so the window does not open blank as if nothing were wrong.
    if (NOT_THERE.has(codeOf(err))) return new Response(null, { status: 404 });
    throw err;
  }
  return new Response(new Uint8Array(contents), {
    headers: { "Content-Security-Policy": POLICY, "Content-Type": type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });
}
