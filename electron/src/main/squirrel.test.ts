import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { test } from "node:test";
import { answerSquirrel, squirrelEventOf, type SquirrelParts } from "./squirrel.ts";

// The installer puts each version in its own folder beside Update.exe.
const EXEC = resolve("/", "Local", "GeekSocialV2Uploader", "app-0.1.0", "geek-social-v2-uploader.exe");

function setUp(exit: number | Error = 0, changes: Partial<SquirrelParts> = {}) {
  const did: string[] = [];
  const parts: SquirrelParts = {
    execPath: EXEC,
    registerLink: () => (did.push("register"), true),
    unregisterLink: () => (did.push("unregister"), true),
    spawn: (command, args, options) => {
      did.push(`${command} ${args.join(" ")} ${options.detached ? "detached" : ""}`.trim());
      const child = new EventEmitter();
      setImmediate(() => (exit instanceof Error ? child.emit("error", exit) : child.emit("close", exit)));
      return child as never;
    },
    ...changes,
  };
  return { parts, did };
}

test("only a Windows start with the installer's own argument is an installer event", () => {
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-install", "0.1.0"], "win32"), "install");
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-updated", "0.1.1"], "win32"), "updated");
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-uninstall"], "win32"), "uninstall");
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-obsolete"], "win32"), "obsolete");
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-install"], "darwin"), null);
  assert.equal(squirrelEventOf(["app.exe", "geek-social-v2-uploader://open"], "win32"), null);
  assert.equal(squirrelEventOf(["app.exe"], "win32"), null);
});

test("installing and updating make the shortcuts and register the link; uninstalling removes both", async () => {
  const update = resolve("/", "Local", "GeekSocialV2Uploader", "Update.exe");
  for (const event of ["install", "updated"] as const) {
    const { parts, did } = setUp();
    await answerSquirrel(event, parts);
    assert.deepEqual(did, ["register", `${update} --createShortcut=geek-social-v2-uploader.exe detached`]);
  }
  const { parts, did } = setUp();
  await answerSquirrel("uninstall", parts);
  assert.deepEqual(did, ["unregister", `${update} --removeShortcut=geek-social-v2-uploader.exe detached`]);
  const obsolete = setUp();
  await answerSquirrel("obsolete", obsolete.parts);
  assert.deepEqual(obsolete.did, []);
});

test("an installer step that fails says why", async () => {
  await assert.rejects(answerSquirrel("install", setUp(1).parts), /Update\.exe ended with code 1 while making the shortcuts/);
  await assert.rejects(answerSquirrel("install", setUp(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" })).parts), /spawn ENOENT/);
  const refused = setUp(0, { registerLink: () => false });
  await assert.rejects(answerSquirrel("install", refused.parts), /^Error: Windows did not let the uploader register its geek-social-v2-uploader:\/\/ link\.$/);
  assert.equal(refused.did.length, 1, "the shortcuts are still made");
  const both = setUp(2, { unregisterLink: () => false });
  await assert.rejects(answerSquirrel("uninstall", both.parts), /remove its geek-social-v2-uploader:\/\/ link\. The installer's Update\.exe ended with code 2 while removing the shortcuts\./);
});
