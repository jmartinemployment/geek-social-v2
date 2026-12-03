import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { test } from "node:test";

const src = join(import.meta.dirname, "..");
const project = join(src, "..");
const files = readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(ts|tsx|css|html)$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));
const configs = readdirSync(project)
  .filter((name) => /\.config\.(ts|js)$/.test(name) || name === "package.json" || name === "tsconfig.json")
  .map((name) => join(project, name));
const each = (wanted: (path: string) => boolean, check: (text: string, name: string) => void, among = files) => {
  const chosen = among.filter((path) => wanted(path) && !path.endsWith("rules.test.ts"));
  assert.ok(chosen.length > 0);
  for (const path of chosen) check(readFileSync(path, "utf8"), relative(src, path));
};
const own = (path: string) => !/\.test\.tsx?$/.test(path) && !path.includes(`${sep}test${sep}`);

test("nothing polls on a timer", () => each(own, (text, name) => assert.doesNotMatch(text, /setInterval/, name)));
test("nothing is logged: no token, address or file name can be", () => each(own, (text, name) => assert.doesNotMatch(text, /console\.|process\.std(out|err)/, name)));
test("no em dash anywhere in the source", () => each(() => true, (text, name) => assert.doesNotMatch(text, /\u2014/, name)));
test("no note that work was left for later", () => each(() => true, (text, name) => assert.doesNotMatch(text, /\b(TODO|FIXME|XXX)\b/, name)));
test("nothing is kept in browser storage", () => each(own, (text, name) => assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB/, name)));
test("the preload hands the website the bridge and nothing of Node", () =>
  each((path) => own(path) && path.includes(`${sep}preload${sep}`), (text, name) => assert.doesNotMatch(text, /from "node:|from "\.\.\/main|require\(/, name)));
test("only the media server's code opens a connection: the app sends a file to it and fetches a staged file from it, and the website asks GeekAPI", () =>
  each(own, (text, name) => {
    if (name !== join("main", "media-upload.ts") && name !== join("main", "media-fetch.ts")) assert.doesNotMatch(text, /"node:https?"/, name);
    assert.doesNotMatch(text, /\bfetch\(|XMLHttpRequest|new WebSocket/, name);
  }));
test("nothing starts a program through a shell: the drive's identity is asked of the system's tools with execFile", () =>
  each(own, (text, name) => {
    assert.doesNotMatch(text, /(?<![.\w])exec\(|execSync|shell:\s*true/, name);
    if (name !== join("main", "drive.ts") && name !== join("main", "squirrel.ts")) assert.doesNotMatch(text, /"node:child_process"/, name);
  }));
test("the app keeps no sign-in of its own: no OAuth client, no loopback listener, no kept tokens", () =>
  each(own, (text, name) => assert.doesNotMatch(text, /openid-client|safeStorage|createServer|refresh_?token|access_?token/i, name)));

test("nothing is read from outside electron/: every import stays in src, and there is no alias", () => {
  each(
    () => true,
    (text, name) => {
      for (const [, specifier] of text.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)) {
        assert.ok(!specifier.startsWith("@/"), `${name} imports through an alias: ${specifier}`);
        if (!specifier.startsWith(".")) continue;
        const target = resolve(dirname(join(src, name)), specifier);
        assert.ok(target.startsWith(src + sep), `${name} reaches outside src: ${specifier}`);
      }
    },
  );
  each(
    () => true,
    (text, name) => {
      assert.doesNotMatch(text, /geek-social"|\.\.\/geek-social|alias|"paths"/, name);
    },
    configs,
  );
});
