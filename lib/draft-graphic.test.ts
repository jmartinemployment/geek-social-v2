import assert from "node:assert/strict";
import { test } from "node:test";
import { graphicOf } from "@/lib/draft-graphic";

test("a graphic's address names the draft and its file, and changes when the draft is drawn again", () => {
  assert.equal(graphicOf({ id: "d 1", mediaId: "m/1" }), "/api/drafts/d%201/graphic.jpg?file=m%2F1");
  assert.notEqual(graphicOf({ id: "d1", mediaId: "old" }), graphicOf({ id: "d1", mediaId: "new" }));
  assert.equal(graphicOf({ id: "d1", mediaId: null }), "/api/drafts/d1/graphic.jpg");
  assert.equal(graphicOf({ id: "d1" }), "/api/drafts/d1/graphic.jpg");
});
