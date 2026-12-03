import { mkdir, readFile, rename as renameFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** The bytes of a file, or null when there is none. */
export async function readIfThere(path: string): Promise<Buffer | null> {
  try {
    return await readFile(path);
  } catch (err) {
    if (codeOf(err) === "ENOENT") return null;
    throw err;
  }
}

export interface ReplaceOptions {
  rename?: (from: string, to: string) => Promise<void>;
  /** Whether this is Windows, where another program holding the file open makes a rename fail for a moment. */
  windows?: boolean;
  pause?: (ms: number) => Promise<void>;
}

/** The codes Windows gives a rename while a virus scanner or the search indexer has the file open. They pass. */
const PASSING = new Set(["EPERM", "EACCES", "EBUSY"]);
const PAUSES_MS = [50, 100, 200, 400];

/** Writes a file whole or not at all: a crash part way leaves the one that was there. */
export async function replaceFile(path: string, contents: string | Buffer, options: ReplaceOptions = {}): Promise<void> {
  const rename = options.rename ?? renameFile;
  const windows = options.windows ?? process.platform === "win32";
  const pause = options.pause ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  await mkdir(dirname(path), { recursive: true });
  const next = `${path}.next`;
  await writeFile(next, contents, { mode: 0o600, flush: true });
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(next, path);
      return;
    } catch (err) {
      if (windows && PASSING.has(codeOf(err)) && attempt < PAUSES_MS.length) {
        await pause(PAUSES_MS[attempt]);
        continue;
      }
      // The half that was written is not left beside the file; the rename's own failure is what is said.
      await rm(next, { force: true });
      throw err;
    }
  }
}

export const removeFile = (path: string) => rm(path, { force: true });

/** The system's own code for a failure, such as ENOENT. */
export function codeOf(err: unknown): string {
  const code = err && typeof err === "object" ? (err as { code?: unknown }).code : null;
  return typeof code === "string" ? code : "unknown";
}
