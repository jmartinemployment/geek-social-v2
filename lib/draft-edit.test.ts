import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BRAND,
  changedWords,
  copyHints,
  countWords,
  editRefusal,
  editsPicture,
  headlineOf,
  instantOfFields,
  redraws,
  whenFieldsOf,
  wordsOf,
} from "@/lib/draft-edit";

const EM = String.fromCharCode(0x2014);
const EN = String.fromCharCode(0x2013);

const waiting = { method: "campaign_post", plannedFor: "2026-12-10", reviewState: "waiting", publishState: null };
const approved = (publishState: string | null) => ({ ...waiting, reviewState: "approved", publishState });

test("a draft is edited while it waits for approval, or is approved and not yet published, missed and refused ones included", () => {
  assert.equal(editRefusal(waiting, null, true), null);
  assert.equal(editRefusal({ ...waiting, method: "daily_post" }, null, true), null);
  for (const state of ["waiting_account", "scheduling", "scheduled", "missed", "refused"]) assert.equal(editRefusal(approved(state), null, true), null, state);
  assert.equal(editRefusal(approved("scheduled"), { status: "scheduled" }, true), null);
});

test("any other draft is shown as it is, with the reason in one line", () => {
  assert.equal(editRefusal(approved(null), null, true), "It is approved but was never scheduled, so it is not edited here.");
  assert.equal(editRefusal(approved("scheduled"), { status: "publishing" }, true), "It is being sent now, so it is not edited.");
  assert.equal(editRefusal(approved("scheduled"), { status: "published" }, true), "It is published, so it is not edited.");
  assert.equal(editRefusal(approved("scheduled"), { status: "failed" }, true), "Its post is no longer scheduled, so it is not edited.");
  assert.equal(editRefusal({ ...waiting, reviewState: "rewriting" }, null, true), "It is being rewritten, so it is not edited until the rewrite is done.");
  // GeekAPI refuses a stopped draft's words; a move to a time ahead brings it back waiting, and then they are edited.
  assert.equal(
    editRefusal({ ...waiting, reviewState: "stopped" }, null, true),
    "The checks stopped it, so its words are not edited. Drag it to a time ahead to bring it back waiting for approval, then edit it.",
  );
  assert.match(editRefusal({ ...waiting, reviewState: "held" }, null, true) ?? "", /does not know the state "held"/);
  assert.equal(editRefusal(waiting, null, false), "This draft is no longer in your planner, so it is not edited here.");
  assert.equal(editRefusal({ ...waiting, method: "repurpose" }, null, true), "Only a daily or campaign draft is edited here.");
});

test("the picture's words are offered on a campaign draft, and on a daily draft once GeekAPI sends its headline", () => {
  assert.equal(editsPicture({ method: "campaign_post" }), true);
  assert.equal(editsPicture({ method: "daily_post" }), false);
  assert.equal(editsPicture({ method: "daily_post", headline: null }), false);
  assert.equal(editsPicture({ method: "daily_post", headline: "" }), true);
  assert.equal(editsPicture({ method: "daily_post", headline: "Leads cool off by five" }), true);
  assert.equal(headlineOf({ headline: "On the image", title: "Title" }), "On the image");
  assert.equal(headlineOf({ title: "Title" }), "Title");
  assert.equal(headlineOf({ headline: null, title: null }), "");
});

test("the hints mirror GeekAPI's copy rules: dashes, SMB, the company's spelling, its name in the caption, and the lengths", () => {
  const caption = `Most small businesses lose leads after five. ${BRAND} answers them.`;
  assert.deepEqual(copyHints("bodyText", caption, "facebook"), []);
  assert.deepEqual(copyHints("bodyText", `Leads ${EM} gone. ${BRAND}.`, "facebook"), ["It has a dash character. Use a comma, a colon or a full stop instead."]);
  assert.deepEqual(copyHints("headline", `Nine ${EN} five`, "facebook"), ["It has a dash character. Use a comma, a colon or a full stop instead."]);
  assert.deepEqual(copyHints("headline", "Payroll - done", "facebook"), ["It uses a hyphen as a dash. Use a comma, a colon or a full stop instead."]);
  assert.deepEqual(copyHints("headline", "Built for SMBs", "facebook"), ["It says SMB. Say small businesses."]);
  assert.deepEqual(copyHints("headline", "Follow-up done right", "facebook"), []);
  assert.deepEqual(copyHints("bodyText", "Ask Geek at Your Spot. Visit geekatyourspot.com today.", "facebook"), [
    'It spells the company "Geek at Your Spot". Write Geek @ Your Spot, exactly so.',
    "The caption does not name Geek @ Your Spot.",
  ]);
  assert.deepEqual(copyHints("callout", "geek @ your spot", "facebook"), ['It spells the company "geek @ your spot". Write Geek @ Your Spot, exactly so.']);
  assert.deepEqual(copyHints("callout", "GET YOUR WEEKENDS BACK NOW", "facebook"), ["It is 5 words; at most 4 fit."]);
  assert.deepEqual(copyHints("callout", "PAYROLLTAXESDONERIGHTEVERYTIME", "facebook"), ["It is 30 characters; at most 28 fit."]);
  assert.deepEqual(copyHints("bodyText", `${BRAND} ${"a".repeat(2200)}`, "instagram"), ["It is 2217 characters; at most 2200 fit."]);
  assert.deepEqual(copyHints("bodyText", "", "facebook"), []);
});

test("each field counts its characters, and the picture's words their words, against their limits", () => {
  assert.equal(countWords("bodyText", "Hello", "google_business"), "5 / 1500 characters");
  assert.equal(countWords("bodyText", "Hello", "meta_ads"), "5 characters");
  assert.equal(countWords("headline", "Leads go cold after five", "facebook"), "24 / 60 characters, 5 / 8 words");
  assert.equal(countWords("callout", "", "facebook"), "0 / 28 characters, 0 / 4 words");
});

test("an edit sends only the words that changed, and only those offered; the picture is drawn again when its words change", () => {
  const before = wordsOf({ bodyText: "Caption", title: "Headline", callout: "CALLOUT" });
  assert.deepEqual(before, { bodyText: "Caption", headline: "Headline", callout: "CALLOUT" });
  assert.equal(changedWords(before, before, true), null);
  const caption = changedWords(before, { ...before, bodyText: "New caption" }, true);
  assert.deepEqual(caption, { bodyText: "New caption" });
  assert.equal(redraws(caption), false);
  const picture = changedWords(before, { ...before, headline: "New headline", callout: "" }, true);
  assert.deepEqual(picture, { headline: "New headline", callout: "" });
  assert.equal(redraws(picture), true);
  // A daily draft from a GeekAPI that does not send its headline is edited for its caption alone.
  assert.equal(changedWords(before, { ...before, headline: "New headline" }, false), null);
  assert.equal(redraws(null), false);
});

test("the date and time fields are New York's clock, daylight saving included, and an empty or impossible one names no time", () => {
  assert.deepEqual(whenFieldsOf("2026-12-10T14:00:00Z"), { date: "2026-12-10", time: "09:00" });
  assert.deepEqual(whenFieldsOf("2026-12-11T04:30:00Z"), { date: "2026-12-10", time: "23:30" });
  assert.equal(instantOfFields({ date: "2026-12-10", time: "09:00" }), "2026-12-10T14:00:00.000Z");
  assert.equal(instantOfFields({ date: "2026-12-10", time: "09:17" }), "2026-12-10T14:17:00.000Z");
  assert.equal(instantOfFields({ date: "2026-03-08", time: "09:00" }), "2026-03-08T13:00:00.000Z");
  assert.equal(instantOfFields({ date: "2026-11-01", time: "09:00" }), "2026-11-01T14:00:00.000Z");
  // 2:30 AM does not happen on 8 March; GeekAPI holds it an hour later.
  assert.equal(instantOfFields({ date: "2026-03-08", time: "02:30" }), "2026-03-08T07:30:00.000Z");
  assert.equal(instantOfFields({ date: "2026-12-10", time: "" }), null);
  assert.equal(instantOfFields({ date: "", time: "09:00" }), null);
  assert.equal(instantOfFields({ date: "2026-02-30", time: "09:00" }), null);
  assert.equal(instantOfFields({ date: "2026-12-10", time: "24:00" }), null);
});
