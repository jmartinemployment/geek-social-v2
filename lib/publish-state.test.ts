import assert from "node:assert/strict";
import { test } from "node:test";
import { FAILED_STANDINGS, approvedCounts, approvedSentence, publishStanding } from "@/lib/publish-state";

const NOW = new Date("2026-12-09T12:00:00Z");
const ZONE = "America/New_York";
const draft = (change: Record<string, unknown>) => ({ method: "campaign_post", reviewState: "approved", publishState: null, publishAt: null, ...change });

test("an approved daily or campaign draft reads its publishing; any other draft reads its review state", () => {
  assert.deepEqual(publishStanding(draft({ publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z" }), NOW, ZONE), {
    words: "Scheduled for 9:00 AM",
    tone: "good",
  });
  assert.equal(publishStanding(draft({ publishState: "waiting_account", publishAt: "2026-12-10T14:00:00Z" }), NOW, ZONE)?.words, "Approved, waiting for the account to connect");
  assert.equal(publishStanding(draft({ publishState: "waiting_account", publishAt: "2026-12-09T11:59:00Z" }), NOW, ZONE)?.words, "Missed");
  assert.equal(publishStanding(draft({ publishState: "missed", publishAt: "2026-12-09T14:00:00Z" }), NOW, ZONE)?.words, "Missed");
  assert.equal(publishStanding(draft({ publishState: "refused" }), NOW, ZONE)?.words, "Approved, not scheduled");
  assert.equal(publishStanding(draft({ publishState: "scheduling" }), NOW, ZONE)?.words, "Approved, being scheduled");
  assert.equal(publishStanding(draft({}), NOW, ZONE)?.words, "Approved");
  assert.equal(publishStanding(draft({ method: "daily_post", publishState: "scheduled", publishAt: "2026-12-10T12:00:00Z" }), NOW, ZONE)?.words, "Scheduled for 7:00 AM");
  assert.equal(publishStanding(draft({ reviewState: "waiting" }), NOW, ZONE), null);
  assert.equal(publishStanding(draft({ method: "repurpose" }), NOW, ZONE), null);
});

test("what approving came to is said in one sentence, and a range's drafts are counted", () => {
  assert.equal(approvedSentence({ publishState: "scheduled", publishAt: "2026-12-10T23:00:00Z" }, ZONE), "You approved it. It is scheduled for 6:00 PM and publishes then.");
  assert.equal(approvedSentence({ publishState: "missed" }, ZONE), "You approved it, but its time had passed, so it is missed and is not published.");
  assert.equal(approvedSentence({ publishState: "refused", publishNote: "2 Facebook Page accounts are connected." }, ZONE),
    "You approved it, but it was not scheduled: 2 Facebook Page accounts are connected.");
  assert.equal(
    approvedCounts([{ publishState: "scheduled" }, { publishState: "scheduled" }, { publishState: "missed" }, { publishState: "refused" }, { publishState: null }]),
    "2 scheduled, 1 missed, 1 not scheduled, 1 not settled yet",
  );
});

test("a scheduled draft reads how the post it names went: failed, not sent, being sent or published, never Scheduled", () => {
  // LinkedIn 1f383bda (16 Dec 2026): approved, scheduled for 9:00 AM, naming post 2856d882 refused with a 403.
  const linkedIn = draft({ id: "1f383bda", publishState: "scheduled", publishAt: "2026-12-10T14:00:00Z", postId: "2856d882" });
  const named = (status: string) => [{ id: "2856d882", draftId: "1f383bda", status }];
  assert.deepEqual(publishStanding(linkedIn, NOW, ZONE, named("failed")), { words: "Failed", tone: "bad" });
  assert.ok(FAILED_STANDINGS.includes(publishStanding(linkedIn, NOW, ZONE, named("failed"))!.words));
  assert.equal(publishStanding(linkedIn, NOW, ZONE, named("not_sent"))?.words, "Not sent");
  assert.equal(publishStanding(linkedIn, NOW, ZONE, named("publishing"))?.words, "Being sent");
  assert.equal(publishStanding(linkedIn, NOW, ZONE, named("published"))?.words, "Published");
  assert.equal(publishStanding(linkedIn, NOW, ZONE, named("scheduled"))?.words, "Scheduled for 9:00 AM");
  // Another draft's failed post, or none read, says nothing about this one.
  assert.equal(publishStanding(linkedIn, NOW, ZONE, [{ id: "f0d2c7dc", draftId: "a33a2e10", status: "failed" }])?.words, "Scheduled for 9:00 AM");
  assert.equal(publishStanding(linkedIn, NOW, ZONE)?.words, "Scheduled for 9:00 AM");
});

test("a draft no longer scheduled reads Published when a post of it published, Not scheduled otherwise; one never looked at reads Approved", () => {
  // Gusto's Google draft aaec17d1 once GeekAPI settles it: published 13 Dec as 918c11a8, its later scheduled post gone.
  const gusto = draft({ id: "aaec17d1", publishNote: "It was already published Sun 13 Dec, 6:12 AM ET. Its scheduled post was removed, so it is not scheduled again." });
  const posts = [
    { id: "918c11a8", draftId: "aaec17d1", status: "published" },
    { id: "58ee9155", draftId: "aaec17d1", status: "failed" },
  ];
  assert.deepEqual(publishStanding(gusto, NOW, ZONE, posts), { words: "Published", tone: "good" });
  assert.deepEqual(publishStanding(gusto, NOW, ZONE, posts.slice(1)), { words: "Not scheduled", tone: "warn" });
  assert.equal(publishStanding(draft({ id: "aaec17d1" }), NOW, ZONE, posts)?.words, "Approved");
});
