import assert from "node:assert/strict";
import { test } from "node:test";
import type { StagedMediaUse } from "@/lib/geekapi/runs/types";
import { stagingState } from "@/lib/staging";

const MAY ={ postId: "p2", platform: "linkedin", postType: "short_video", status: "scheduled", scheduledFor: "2027-05-01T09:00:00+00:00" };

function use(overrides: Partial<StagedMediaUse> = {}): StagedMediaUse {
  return { mediaId: "m1", libraryName: "Ads/spring.png", used: false, runs: [], drafts: [], posts: [], ...overrides };
}

test("a file GeekAPI has no record of is said as that, is not taken to be in the library, and is not offered for deletion", () => {
  assert.deepEqual(stagingState(undefined), { inLibrary: false, reasons: [{ kind: "no-record" }], deletable: false });
});

test("a file not yet saved says so first, then whatever still needs it, and cannot be deleted", () => {
  const state = stagingState(use({ libraryName: null, used: true, posts: [MAY] }));

  assert.deepEqual(state, { inLibrary: false, reasons: [{ kind: "not-saved" }, { kind: "post", post: MAY }], deletable: false });
});

test("a saved file is kept for each run, draft and post that still needs it, in that order, and cannot be deleted", () => {
  const run = { runId: "r1", status: "in_progress" };
  const draft = { draftId: "d1", platform: "linkedin", postType: "carousel_pdf", title: "Spring", done: false };

  const state = stagingState(use({ used: true, runs: [run], drafts: [draft], posts: [MAY] }));

  assert.deepEqual(state.reasons, [
    { kind: "run", run },
    { kind: "draft", draft },
    { kind: "post", post: MAY },
  ]);
  assert.equal(state.deletable, false);
});

test("a saved file nothing needs says whether anything used it, and may be deleted", () => {
  assert.deepEqual(stagingState(use({ used: true })), { inLibrary: true, reasons: [{ kind: "nothing-needs-it" }], deletable: true });
  assert.deepEqual(stagingState(use({ used: false })), { inLibrary: true, reasons: [{ kind: "never-used" }], deletable: true });
});
