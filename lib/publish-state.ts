import type { BadgeTone } from "@/components/ui";
import { clockIn } from "@/lib/calendar";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { reviewStateOf } from "@/lib/words";

/** The drafts approving schedules (GeekAPI's AgentRunDraftMethods.Planned): the daily and the campaign drafts. */
export const PLANNED_METHODS = ["daily_post", "campaign_post"] as const;

/** How an approved draft stands with its publishing, in words and a badge's tone. */
export interface PublishStanding {
  words: string;
  tone: BadgeTone;
}

/** What a failed post of a daily or campaign draft says to do: a new time brings the draft back for approval, with nothing deleted first. */
export const MOVE_TO_RETRY = "To post it again, move its draft to a new date and time. It comes back waiting for your approval.";

/** A draft's post as its standing reads it: which post it is, whose, and how it stands. */
export type StandingPost = Pick<Post, "id" | "draftId" | "status">;

/** The badge of an approved draft whose post failed or was not sent (the post's word, not the draft's "Scheduled"). */
export const FAILED_STANDINGS = ["Failed", "Not sent"];

/**
 * Where an approved daily or campaign draft stands with its publishing (GeekAPI's DraftPublishStates; Jeff, 9 Dec 2026: approving is
 * scheduling): scheduled for its time, waiting for its account to connect, being scheduled, missed (its time passed before it could be
 * scheduled; it is never published late), or not scheduled (refused, with GeekAPI's reason). A draft still waiting for its account
 * whose time has passed reads missed. Null for a draft that is not approved, or not a daily or campaign draft, whose review state says
 * it all; an approved one GeekAPI never looked at reads approved, as before.
 *
 * `posts` are the posts the Planner read (any of them; only the draft's are looked at). The post a scheduled draft names says how it
 * really went (Jeff, 16 Dec 2026: two LinkedIn drafts read "Scheduled for 9:00 AM" after their posts failed with a 403): failed reads
 * Failed, not sent reads Not sent, being sent and published say so. A draft no longer scheduled whose post was published reads Published
 * (Gusto's Google draft aaec17d1, published 13 Dec, its later scheduled post removed); one unscheduled with a note reads Not scheduled.
 */
export function publishStanding(
  draft: Pick<AgentRunDraft, "method" | "reviewState" | "publishState" | "publishAt"> &
    Partial<Pick<AgentRunDraft, "id" | "postId" | "publishNote">>,
  now: Date,
  zone: string,
  posts: readonly StandingPost[] = [],
): PublishStanding | null {
  if (reviewStateOf(draft) !== "approved" || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) return null;
  const passed = draft.publishAt ? new Date(draft.publishAt).getTime() <= now.getTime() : false;
  const named = draft.postId ? posts.find((post) => post.id === draft.postId) : undefined;
  if (named && (draft.publishState === "scheduled" || draft.publishState === "scheduling")) {
    switch (named.status) {
      case "failed":
        return { words: "Failed", tone: "bad" };
      case "not_sent":
        return { words: "Not sent", tone: "bad" };
      case "publishing":
        return { words: "Being sent", tone: "busy" };
      case "published":
        return { words: "Published", tone: "good" };
    }
  }
  // No longer scheduled, with GeekAPI's note why (its scheduled post removed, or settled when that post was gone): a post of it that
  // published says so; otherwise it is plainly not scheduled. A draft with no note was never looked at and reads approved below.
  if ((draft.publishState === null || draft.publishState === undefined) && draft.publishNote) {
    if (posts.some((post) => post.draftId === draft.id && post.status === "published")) return { words: "Published", tone: "good" };
    return { words: "Not scheduled", tone: "warn" };
  }
  switch (draft.publishState) {
    case "scheduled":
      return { words: draft.publishAt ? `Scheduled for ${clockIn(draft.publishAt, zone)}` : "Scheduled", tone: "good" };
    case "waiting_account":
      return passed ? { words: "Missed", tone: "bad" } : { words: "Approved, waiting for the account to connect", tone: "warn" };
    case "scheduling":
      return { words: "Approved, being scheduled", tone: "busy" };
    case "missed":
      return { words: "Missed", tone: "bad" };
    case "refused":
      return { words: "Approved, not scheduled", tone: "bad" };
    case null:
    case undefined:
      return { words: "Approved", tone: "good" };
    default:
      return { words: `Approved, ${draft.publishState}`, tone: "neutral" };
  }
}

/** What approving one draft came to, said once GeekAPI answers it. */
export function approvedSentence(draft: Pick<AgentRunDraft, "publishState" | "publishAt" | "publishNote">, zone: string): string {
  switch (draft.publishState) {
    case "scheduled":
      return draft.publishAt ? `You approved it. It is scheduled for ${clockIn(draft.publishAt, zone)} and publishes then.` : "You approved it. It is scheduled.";
    case "waiting_account":
      return "You approved it. Its account is not connected yet: it is scheduled once the account connects, if its time has not passed.";
    case "missed":
      return "You approved it, but its time had passed, so it is missed and is not published.";
    case "refused":
      return `You approved it, but it was not scheduled: ${draft.publishNote ?? "GeekAPI gave no reason."}`;
    default:
      return "You approved it. It was not scheduled.";
  }
}

/** How a range approval's drafts came out, counted: "2 scheduled, 1 waiting for its account, 1 missed". */
export function approvedCounts(drafts: Pick<AgentRunDraft, "publishState">[]): string {
  const count = (state: string) => drafts.filter((draft) => draft.publishState === state).length;
  const parts = [
    [count("scheduled"), "scheduled"],
    [count("waiting_account"), "waiting for the account to connect"],
    [count("missed"), "missed"],
    [count("refused"), "not scheduled"],
    [drafts.filter((draft) => !draft.publishState || draft.publishState === "scheduling").length, "not settled yet"],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, words]) => `${n} ${words}`)
    .join(", ");
}
