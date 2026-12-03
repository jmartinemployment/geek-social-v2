import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../test/helpers.ts";
import { ChosenFiles, MAX_UPLOAD_BYTES, VIDEO_EXTENSIONS, checkVideo, type FileFacts } from "./chosen-file.ts";

const file = (size: number): FileFacts => ({ size, mtimeMs: 1, isFile: () => true });

test("the four kinds of video the media server takes are known by their ending, in any case", () => {
  assert.deepEqual(VIDEO_EXTENSIONS, ["mp4", "m4v", "mov", "webm"]);
  for (const [name, type] of [
    ["talk.mp4", "video/mp4"],
    ["TALK.M4V", "video/mp4"],
    ["talk.Mov", "video/quicktime"],
    ["talk.webm", "video/webm"],
  ] as const) {
    assert.deepEqual(checkVideo(`/videos/${name}`, file(5)), { kind: "ok", file: { name, bytes: 5, type } });
  }
});

test("anything else is refused, saying what is wrong", () => {
  for (const [path, facts, why] of [
    ["/videos/talk.avi", file(5), /Only \.mp4, \.m4v, \.mov and \.webm/],
    ["/videos/talk", file(5), /Only \.mp4/],
    ["/videos/talk.mp4", file(0), /"talk\.mp4" is empty/],
    ["/videos/talk.mp4", file(MAX_UPLOAD_BYTES + 1), /"talk\.mp4" is 10\.0 GB; one upload is at most 10\.0 GB/],
    [`/videos/${"a".repeat(252)}.mp4`, file(5), /longer than 255 characters/],
    ["/videos/ta\u0007lk.mp4", file(5), /control character/],
    ["/videos/folder.mp4", { ...file(5), isFile: () => false }, /is not a file/],
  ] as const) {
    const checked = checkVideo(path, facts);
    assert.equal(checked.kind, "refused", path);
    assert.match(checked.kind === "refused" ? checked.why : "", why);
  }
  assert.equal(checkVideo(`/videos/${"a".repeat(251)}.mp4`, file(5)).kind, "ok", "255 characters is allowed");
  assert.equal(checkVideo("/videos/talk.mp4", file(MAX_UPLOAD_BYTES)).kind, "ok", "10,000,000,000 bytes is allowed");
});

test("the window is given an id, the name, the size and the type, and never where the file is", async (t) => {
  const root = await folder(t);
  await mkdir(join(root, "Private Client"));
  const path = join(root, "Private Client", "Launch talk.mov");
  await writeFile(path, "twelve bytes");
  const files = new ChosenFiles({ ask: async () => path });
  const answer = await files.choose();
  assert.equal(answer.kind, "chosen");
  if (answer.kind !== "chosen") return;
  assert.match(answer.file.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual({ ...answer.file, id: "x" }, { id: "x", name: "Launch talk.mov", bytes: 12, type: "video/quicktime" });
  for (const part of [root, "Private Client", path]) assert.equal(JSON.stringify(answer).includes(part), false, part);
  assert.equal(files.get(answer.file.id)?.path, path);
  assert.equal(files.get("another-id"), null);
});

test("choosing nothing changes nothing, and choosing another replaces the first", async (t) => {
  const root = await folder(t);
  const paths = [join(root, "one.mp4"), null, join(root, "two.mp4"), join(root, "gone.mp4")];
  await writeFile(join(root, "one.mp4"), "1");
  await writeFile(join(root, "two.mp4"), "22");
  const files = new ChosenFiles({ ask: async () => paths.shift() ?? null });
  const first = await files.choose();
  assert.equal(first.kind, "chosen");
  assert.deepEqual(await files.choose(), { kind: "cancelled" });
  assert.ok(first.kind === "chosen" && files.get(first.file.id));
  const second = await files.choose();
  assert.ok(first.kind === "chosen" && second.kind === "chosen");
  assert.equal(files.get(first.file.id), null);
  assert.equal(files.get(second.file.id)?.bytes, 2);
  assert.deepEqual(await files.choose(), { kind: "refused", why: "That file could not be read (ENOENT)." });
  assert.equal(files.get(second.file.id)?.bytes, 2, "a refused choice leaves the one before");
});
