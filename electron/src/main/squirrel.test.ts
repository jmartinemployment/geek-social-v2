import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { test } from "node:test";
import { answerSquirrel, squirrelEventOf, type SquirrelParts } from "./squirrel.ts";

// The installer puts each version in its own folder beside Update.exe.
const EXEC = resolve("/", "Local", "GeekSocialV2", "app-0.1.0", "geek-social-v2.exe");

function setUp(exit: number | Error = 0, changes: Partial<SquirrelParts> = {}) {
  const did: string[] = [];
  const parts: SquirrelParts = {
    execPath: EXEC,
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
  assert.equal(squirrelEventOf(["app.exe", "--squirrel-firstrun"], "win32"), null);
  assert.equal(squirrelEventOf(["app.exe"], "win32"), null);
});

test("installing and updating make the shortcuts; uninstalling removes them", async () => {
  const update = resolve("/", "Local", "GeekSocialV2", "Update.exe");
  for (const event of ["install", "updated"] as const) {
    const { parts, did } = setUp();
    await answerSquirrel(event, parts);
    assert.deepEqual(did, [`${update} --createShortcut=geek-social-v2.exe detached`]);
  }
  const { parts, did } = setUp();
  await answerSquirrel("uninstall", parts);
  assert.deepEqual(did, [`${update} --removeShortcut=geek-social-v2.exe detached`]);
  const obsolete = setUp();
  await answerSquirrel("obsolete", obsolete.parts);
  assert.deepEqual(obsolete.did, []);
});

test("an installer step that fails says why", async () => {
  await assert.rejects(answerSquirrel("install", setUp(1).parts), /Update\.exe ended with code 1 while making the shortcuts/);
  await assert.rejects(answerSquirrel("install", setUp(Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" })).parts), /spawn ENOENT/);
  await assert.rejects(answerSquirrel("uninstall", setUp(2).parts), /Update\.exe ended with code 2 while removing the shortcuts/);
});
