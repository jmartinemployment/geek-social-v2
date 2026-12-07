import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { folder } from "../test/helpers.ts";
import { ChosenFiles, EXTENSIONS, MAX_BYTES, checkMedia, endingOf, kindOf, typeOf, type FileFacts } from "./chosen-file.ts";

const file = (size: number): FileFacts => ({ size, mtimeMs: 1, isFile: () => true });

test("every kind of file staging takes is known by its ending, in any case: videos, images and PDFs", () => {
  assert.deepEqual(EXTENSIONS, { video: ["mp4", "m4v", "mov", "webm"], image: ["png", "jpg", "jpeg", "webp", "avif", "gif", "svg"], pdf: ["pdf"] });
  for (const [name, type] of [
    ["talk.mp4", "video/mp4"],
    ["TALK.M4V", "video/mp4"],
    ["talk.Mov", "video/quicktime"],
    ["talk.webm", "video/webm"],
    ["ad.png", "image/png"],
    ["ad.JPG", "image/jpeg"],
    ["ad.jpeg", "image/jpeg"],
    ["made.webp", "image/webp"],
    ["made.avif", "image/avif"],
    ["moving.gif", "image/gif"],
    ["carousel.pdf", "application/pdf"],
  ] as const) {
    assert.deepEqual(checkMedia(`/media/${name}`, file(5)), { kind: "ok", file: { name, bytes: 5, type } });
    assert.equal(typeOf(name), type);
  }
  assert.equal(typeOf("talk.avi"), null);
  assert.equal(typeOf("talk.mp4 (clip 1)"), null, "a name whose ending is not last has none");
});

test("each kind has its own limit, as GeekAPI and the media server count it", () => {
  assert.deepEqual(MAX_BYTES, { video: 10_000_000_000, image: 50_000_000, pdf: 100_000_000 });
  assert.equal(checkMedia("/media/talk.mp4", file(10_000_000_000)).kind, "ok");
  assert.equal(checkMedia("/media/ad.png", file(50_000_000)).kind, "ok");
  assert.equal(checkMedia("/media/carousel.pdf", file(100_000_000)).kind, "ok");
  for (const [path, bytes, why] of [
    ["/media/talk.mp4", 10_000_000_001, /"talk\.mp4" is 10\.0 GB; one video is at most 10\.0 GB/],
    ["/media/ad.png", 50_000_001, /"ad\.png" is 50 MB; one image is at most 50 MB/],
    ["/media/carousel.pdf", 100_000_001, /"carousel\.pdf" is 100 MB; one PDF is at most 100 MB/],
  ] as const) {
    const checked = checkMedia(path, file(bytes));
    assert.match(checked.kind === "refused" ? checked.why : "", why, path);
  }
});

test("a type's kind, and the ending a saved file of that type is given", () => {
  assert.deepEqual(
    (["video/mp4", "video/quicktime", "video/webm", "image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "application/pdf"] as const).map((type) => [kindOf(type), endingOf(type)]),
    [
      ["video", ".mp4"],
      ["video", ".mov"],
      ["video", ".webm"],
      ["image", ".png"],
      ["image", ".jpg"],
      ["image", ".webp"],
      ["image", ".avif"],
      ["image", ".gif"],
      ["pdf", ".pdf"],
    ],
  );
});

test("anything else is refused, saying what is wrong", () => {
  for (const [path, facts, why] of [
    ["/media/talk.avi", file(5), /Only videos \(\.mp4, \.m4v, \.mov, \.webm\), images \(\.png, \.jpg, \.jpeg, \.webp, \.avif, \.gif, \.svg\) and PDFs \(\.pdf\)/],
    ["/media/talk", file(5), /Only videos/],
    ["/media/notes.docx", file(5), /Only videos/],
    ["/media/talk.mp4", file(0), /"talk\.mp4" is empty/],
    [`/media/${"a".repeat(252)}.mp4`, file(5), /longer than 255 characters/],
    ["/media/ta\u0007lk.mp4", file(5), /control character/],
    ["/media/folder.mp4", { ...file(5), isFile: () => false }, /is not a file/],
  ] as const) {
    const checked = checkMedia(path, facts);
    assert.equal(checked.kind, "refused", path);
    assert.match(checked.kind === "refused" ? checked.why : "", why);
  }
  assert.equal(checkMedia(`/media/${"a".repeat(251)}.mp4`, file(5)).kind, "ok", "255 characters is allowed");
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
  const paths = [join(root, "one.mp4"), null, join(root, "two.png"), join(root, "gone.mp4")];
  await writeFile(join(root, "one.mp4"), "1");
  await writeFile(join(root, "two.png"), "22");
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

test("a file taken from the library is chosen exactly as one from the picker", async (t) => {
  const root = await folder(t);
  const path = join(root, "Ads", "spring sale.jpg");
  await mkdir(join(root, "Ads"));
  await writeFile(path, "jpeg bytes");
  const files = new ChosenFiles({ ask: async () => assert.fail("the picker was shown") });
  const answer = await files.take(path);
  assert.equal(answer.kind, "chosen");
  if (answer.kind !== "chosen") return;
  assert.deepEqual({ ...answer.file, id: "x" }, { id: "x", name: "spring sale.jpg", bytes: 10, type: "image/jpeg" });
  assert.equal(files.get(answer.file.id)?.path, path);
  assert.deepEqual(await files.take(join(root, "Ads", "gone.png")), { kind: "refused", why: "That file could not be read (ENOENT)." });
});
