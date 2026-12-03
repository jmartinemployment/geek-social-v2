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
test("the screen asks the main process and reaches nothing itself", () =>
  each((path) => own(path) && path.includes(`${sep}screen${sep}`), (text, name) => assert.doesNotMatch(text, /fetch\(|XMLHttpRequest|WebSocket|from "electron"|from "node:|from "\.\.\/main/, name)));
test("only the sending code opens a connection to send a file, only the sign-in listens, and only the GeekAPI call fetches", () =>
  each(own, (text, name) => {
    if (name !== join("main", "media-upload.ts")) assert.doesNotMatch(text, /"node:https"/, name);
    if (name !== join("main", "media-upload.ts") && name !== join("main", "loopback.ts")) assert.doesNotMatch(text, /"node:http"/, name);
    if (name !== join("main", "geekapi.ts")) assert.doesNotMatch(text, /\bfetch\(/, name);
  }));
test("the browser is never told to ask for the password again", () => each(() => true, (text, name) => assert.doesNotMatch(text, /prompt[=:]\s*"?login/, name)));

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
