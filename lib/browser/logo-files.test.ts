import assert from "node:assert/strict";
import { test } from "node:test";
import type { LibraryFile, ListAnswer } from "@/lib/browser/app-bridge";
import { folderProblem } from "@/lib/browser/library-rules";
import { fitInside, listLogosFolder, logoFileName, logoFilesWanted, sizedSvg } from "@/lib/browser/logo-files";
import type { AccountRule } from "@/lib/geekapi/library-types";

const rule = (accountKind: string, logoWidth: number, logoHeight: number, logoFormat: "png" | "jpeg"): AccountRule => ({
  accountKind,
  adWidth: 1080,
  adHeight: 1080,
  adFormat: "jpeg",
  adLogo: "white",
  logoWidth,
  logoHeight,
  logoFormat,
  edited: false,
  updatedAt: "2026-12-07T12:00:00Z",
});

test("each account's logo files are named for the account, the colour and the size, for each colour chosen", () => {
  assert.equal(logoFileName("linkedin_organization", "white", 300, 300, "png"), "LinkedIn Page white logo 300x300.png");
  assert.equal(logoFileName("youtube", "black", 800, 800, "jpeg"), "YouTube channel black logo 800x800.jpg");

  const wanted = logoFilesWanted([rule("facebook", 320, 320, "png"), rule("youtube", 800, 800, "jpeg")], ["white", "black"]);
  assert.deepEqual(
    wanted.map((file) => file.name),
    ["Facebook Page white logo 320x320.png", "Facebook Page black logo 320x320.png", "YouTube channel white logo 800x800.jpg", "YouTube channel black logo 800x800.jpg"],
  );
  assert.deepEqual(logoFilesWanted([rule("facebook", 320, 320, "png")], []), []);
});

test("an SVG with no size is given its viewBox's, so it draws at its own shape; one with a size is left as it is", () => {
  assert.equal(
    sizedSvg('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 92"><rect/></svg>'),
    '<?xml version="1.0"?><svg width="300" height="92" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 92"><rect/></svg>',
  );
  assert.equal(
    sizedSvg("<svg width='100%' height='100%' viewBox='0,0,40.5,10'></svg>"),
    "<svg width=\"40.5\" height=\"10\" viewBox='0,0,40.5,10'></svg>",
  );
  const sized = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 300 92"></svg>';
  assert.equal(sizedSvg(sized), sized);
  const noBox = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  assert.equal(sizedSvg(noBox), noBox);
});

test("a logo is drawn as large as fits within the file's margin, centred", () => {
  const wide = fitInside(300, 92, 300, 300);
  assert.deepEqual([wide.x, wide.width], [30, 240]);
  assert.ok(Math.abs(wide.height - 73.6) < 1e-9 && Math.abs(wide.y - 113.2) < 1e-9);
  assert.deepEqual(fitInside(100, 100, 400, 200), { x: 120, y: 20, width: 160, height: 160 });
});

const file = (libraryName: string): LibraryFile => ({
  id: "0".repeat(32),
  libraryName,
  name: libraryName.split("/").at(-1)!,
  kind: "image",
  type: libraryName.endsWith(".svg") ? "image/svg+xml" : "image/png",
  bytes: 10,
  modifiedAt: "2026-12-08T09:09:00Z",
});

test("the logos folder the person chose is listed, with the folders below it, and nothing else in the library", async () => {
  const images: ListAnswer = {
    kind: "listed",
    files: [file("Images/Logos/GeekAtYourSpot.svg"), file("Images/Logos/old/GeekAtYourSpotWhite.svg"), file("Images/ad spend 1.png"), file("Images/Logos.svg")],
  };
  const asked: string[] = [];
  const library = { list: async (_location: unknown, folder: string) => (asked.push(folder), images) };
  const found = await listLogosFolder(library, { location: "library", volumeId: "chrome-x" }, "Images/Logos");
  assert.deepEqual(asked, ["Images"]);
  assert.deepEqual(found.kind === "listed" ? found.files.map((listed) => listed.libraryName) : found, ["Images/Logos/GeekAtYourSpot.svg", "Images/Logos/old/GeekAtYourSpotWhite.svg"]);

  const gone = await listLogosFolder({ list: async () => ({ kind: "missing", why: "The drive is out." }) }, { location: "library", volumeId: "chrome-x" }, "Images/Logos");
  assert.deepEqual(gone, { kind: "missing", why: "The drive is out." });
});

test("a logos folder is a plain path inside a folder the library reads, as GeekAPI keeps it", () => {
  assert.equal(folderProblem("Images/Logos"), null);
  assert.equal(folderProblem("Logos"), null);
  for (const refused of ["", "/Images/Logos", "Images/../..", "Images/.hidden", "Post-History/Logos", "Brand", "Images//Logos", "Images\\Logos"]) {
    assert.notEqual(folderProblem(refused), null, refused);
  }
});
