import assert from "node:assert/strict";
import { test } from "node:test";
import { approvedCounts, approvedSentence, publishStanding } from "@/lib/publish-state";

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
