import assert from "node:assert/strict";
import { test } from "node:test";
import { fitInside, logoFileName, logoFilesWanted, sizedSvg } from "@/lib/browser/logo-files";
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
