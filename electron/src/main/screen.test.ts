import assert from "node:assert/strict";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../test/helpers.ts";
import { answerScreen } from "./screen.ts";

test("the window gets the app's own files under a strict policy, and nothing else", async (t) => {
  const root = await folder(t);
  const screen = join(root, "screen");
  await mkdir(screen);
  await writeFile(join(screen, "index.html"), "<p>hello</p>");
  await writeFile(join(root, "secret.html"), "secret");
  await mkdir(join(root, "screen-other"));
  await writeFile(join(root, "screen-other", "a.html"), "other");
  const ask = (address: string, method = "GET") => answerScreen(new Request(address, { method }), screen);
  const page = await ask("geek-social-v2-window://app/index.html");
  assert.deepEqual([page.status, page.headers.get("content-type"), await page.text()], [200, "text/html; charset=utf-8", "<p>hello</p>"]);
  const policy = page.headers.get("content-security-policy") ?? "";
  assert.match(policy, /default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'/);
  assert.doesNotMatch(policy, /unsafe|https?:|\*/);
  for (const address of [
    "geek-social-v2-window://app/missing.html",
    "geek-social-v2-window://app/../secret.html",
    "geek-social-v2-window://app/%2e%2e%2fsecret.html",
    "geek-social-v2-window://app/..%2fscreen-other%2fa.html",
    "geek-social-v2-window://app/%E0%A4%A.html",
    "geek-social-v2-window://other/index.html",
    "geek-social-v2-window://app/",
    "https://app/index.html",
    "geek-social-v2-window://app/main.cjs",
  ]) {
    assert.equal((await ask(address)).status, 404, address);
  }
  assert.equal((await ask("geek-social-v2-window://app/index.html", "POST")).status, 404);
  await mkdir(join(screen, "folder.html"));
  assert.equal((await ask("geek-social-v2-window://app/folder.html")).status, 404);
});

test("a file of the app's that is there but cannot be read fails loudly, not as a blank page", async (t) => {
  const screen = join(await folder(t), "screen");
  await mkdir(screen);
  await writeFile(join(screen, "index.html"), "<p>hello</p>");
  await chmod(join(screen, "index.html"), 0o000);
  await assert.rejects(answerScreen(new Request("geek-social-v2-window://app/index.html"), screen), { code: "EACCES" });
});
