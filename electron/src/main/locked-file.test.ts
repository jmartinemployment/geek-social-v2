import assert from "node:assert/strict";
import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { folder } from "../test/helpers.ts";
import { replaceFile } from "./json-file.ts";
import { CorruptFileError, LockedFile, StorageRefusedError, type SecureStorage } from "./locked-file.ts";

const shape = z.object({ token: z.string() });

function storage(changes: Partial<SecureStorage> = {}): SecureStorage {
  return {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (text) => Buffer.from(text).map((byte) => byte ^ 0x5a) as Buffer,
    decryptStringAsync: async (locked) => ({ result: Buffer.from(locked.map((byte) => byte ^ 0x5a)).toString(), shouldReEncrypt: false }),
    ...changes,
  };
}

const code = (name: string) => Object.assign(new Error(name), { code: name });

test("what is kept is locked, is the person's alone to read, and comes back", async (t) => {
  const path = join(await folder(t), "deep", "kept");
  const file = new LockedFile(path, storage(), shape);
  assert.equal(await file.read(), null);
  await file.write({ token: "secret-token" });
  assert.doesNotMatch(await readFile(path, "latin1"), /secret-token/);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.deepEqual(await file.read(), { token: "secret-token" });
  await file.remove();
  assert.equal(await file.read(), null);
});

for (const [what, refusing, cause] of [
  ["is missing", { isAsyncEncryptionAvailable: async () => false }, /not available/],
  ["cannot be asked", { isAsyncEncryptionAvailable: async () => Promise.reject(new Error("no")) }, /^no$/],
  ["says no", { encryptStringAsync: async () => Promise.reject(new Error("denied")), decryptStringAsync: async () => Promise.reject(new Error("denied")) }, /^denied$/],
] as const) {
  test(`a secure storage that ${what} is said in plain words, keeps its own reason, and nothing is written unlocked`, async (t) => {
    const path = join(await folder(t), "kept");
    const file = new LockedFile(path, storage(refusing), shape);
    const refused = await file.write({ token: "secret-token" }).then(
      () => assert.fail("it was written"),
      (err: unknown) => err,
    );
    assert.ok(refused instanceof StorageRefusedError);
    assert.match((refused.cause as Error).message, cause);
    await assert.rejects(readFile(path), { code: "ENOENT" });
    await writeFile(path, "locked before");
    await assert.rejects(file.read(), /On a Mac, if you pressed Deny, try again and choose Always Allow/);
    assert.equal(await readFile(path, "utf8"), "locked before");
  });
}

test("a file that opens but holds something else is corrupt, not a refusal", async (t) => {
  const path = join(await folder(t), "kept");
  const plain = storage();
  await writeFile(path, await plain.encryptStringAsync("not json"));
  await assert.rejects(new LockedFile(path, plain, shape).read(), CorruptFileError);
  await writeFile(path, await plain.encryptStringAsync(JSON.stringify({ other: 1 })));
  const err = await new LockedFile(path, plain, shape).read().then(
    () => assert.fail("it was read"),
    (thrown: unknown) => thrown,
  );
  assert.ok(err instanceof CorruptFileError);
  assert.ok(err.cause instanceof z.ZodError);
});

test("a key that has changed locks it again", async (t) => {
  const path = join(await folder(t), "kept");
  await new LockedFile(path, storage(), shape).write({ token: "one" });
  let locked = 0;
  const base = storage();
  const changed = storage({
    decryptStringAsync: async (bytes) => ({ ...(await base.decryptStringAsync(bytes)), shouldReEncrypt: true }),
    encryptStringAsync: async (text) => (locked++, base.encryptStringAsync(text)),
  });
  assert.deepEqual(await new LockedFile(path, changed, shape).read(), { token: "one" });
  assert.equal(locked, 1);
});

test("on Windows a rename another program holds up for a moment is tried again, and then it is done", async (t) => {
  const path = join(await folder(t), "kept");
  const failures = [code("EPERM"), code("EBUSY"), code("EACCES")];
  const paused: number[] = [];
  await replaceFile(path, "contents", {
    windows: true,
    pause: async (ms) => void paused.push(ms),
    rename: async (from, to) => {
      const failure = failures.shift();
      if (failure) throw failure;
      await rename(from, to);
    },
  });
  assert.equal(await readFile(path, "utf8"), "contents");
  assert.deepEqual(paused, [50, 100, 200]);
});

test("a rename that keeps failing says its own failure and leaves no half-written file", async (t) => {
  const root = await folder(t);
  const path = join(root, "kept");
  const tries: string[] = [];
  await assert.rejects(
    replaceFile(path, "contents", { windows: true, pause: async () => undefined, rename: async () => (tries.push("try"), Promise.reject(code("EPERM"))) }),
    { code: "EPERM" },
  );
  assert.equal(tries.length, 5);
  assert.deepEqual(await readdir(root), []);
  tries.length = 0;
  await assert.rejects(replaceFile(path, "contents", { windows: false, rename: async () => (tries.push("try"), Promise.reject(code("EPERM"))) }), { code: "EPERM" });
  assert.equal(tries.length, 1, "only Windows is given another try");
  await assert.rejects(replaceFile(path, "contents", { windows: true, rename: async () => (tries.push("try"), Promise.reject(code("ENOSPC"))) }), { code: "ENOSPC" });
  assert.equal(tries.length, 2, "a failure that does not pass is not tried again");
  assert.deepEqual(await readdir(root), []);
});
