import assert from "node:assert/strict";
import { test } from "node:test";
import type { LibraryFile } from "@/lib/browser/app-bridge";
import { groupsOf } from "@/lib/browser/library-groups";

const file = (libraryName: string): LibraryFile =>
  ({
    id: libraryName,
    libraryName,
    name: libraryName.split("/").at(-1)!,
    kind: "image",
    type: "image/png",
    bytes: 1,
    modifiedAt: "2026-12-13T00:00:00.000Z",
  }) as LibraryFile;

test("a folder's own files come first, then each folder below it, with what the app made kept apart", () => {
  const groups = groupsOf("Images", [
    file("Images/Post graphics/a.png"),
    file("Images/mine.png"),
    file("Images/Logos/white.svg"),
    file("Images/Post graphics/b.png"),
    file("images/old.png"),
  ]);
  assert.deepEqual(
    groups.map((group) => [group.path, group.files.map((f) => f.name)]),
    [
      ["Images", ["mine.png", "old.png"]],
      ["Images/Logos", ["white.svg"]],
      ["Images/Post graphics", ["a.png", "b.png"]],
    ],
  );
});
