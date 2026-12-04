import assert from "node:assert/strict";
import { test } from "node:test";
import { agentWords, pageTypeWords, stepWords, runStatusWords } from "@/lib/words";

test("a known code has its words", () => {
  assert.equal(runStatusWords("waiting_for_vps"), "Waiting for the media server");
  assert.equal(agentWords("channel_qa_judge"), "Judge");
  assert.equal(stepWords("planner_insertion"), "Making the carousel PDF and adding the drafts");
});

test("a code nobody wrote words for is shown as unrecognised, with the code itself", () => {
  assert.equal(agentWords("thumbnail_agent"), "Unrecognised agent (thumbnail_agent)");
});

test("page types are matched by their letters, as Content Creator matches them", () => {
  assert.equal(pageTypeWords("Pillar"), "Pillar");
  assert.equal(pageTypeWords("ai-tool"), "AI tool page");
  assert.equal(pageTypeWords("faq"), "Unrecognised page type (faq)");
});
