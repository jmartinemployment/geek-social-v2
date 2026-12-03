import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

/** A folder of the test's own, gone when it ends. */
export async function folder(t: TestContext): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), "geek-social-v2-uploader-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

/** Something kept in memory where the app keeps it locked. `fail` breaks reading and writing; `removeFail` breaks removing. */
export function memory<T>(value: T | null = null) {
  const kept = { value, writes: [] as T[], fail: null as Error | null, writeFail: null as Error | null, removeFail: null as Error | null };
  const step = () => {
    if (kept.fail) throw kept.fail;
  };
  return {
    kept,
    file: {
      read: async () => (step(), kept.value),
      write: async (next: T) => {
        step();
        if (kept.writeFail) throw kept.writeFail;
        kept.writes.push(next);
        kept.value = next;
      },
      remove: async () => {
        if (kept.removeFail) throw kept.removeFail;
        kept.value = null;
      },
    },
  };
}
