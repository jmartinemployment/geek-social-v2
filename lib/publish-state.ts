import type { BadgeTone } from "@/components/ui";
import { clockIn } from "@/lib/calendar";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { reviewStateOf } from "@/lib/words";

/** The drafts approving schedules (GeekAPI's AgentRunDraftMethods.Planned): the daily and the campaign drafts. */
export const PLANNED_METHODS = ["daily_post", "campaign_post"] as const;

/** How an approved draft stands with its publishing, in words and a badge's tone. */
export interface PublishStanding {
  words: string;
  tone: BadgeTone;
}

/**
 * Where an approved daily or campaign draft stands with its publishing (GeekAPI's DraftPublishStates; Jeff, 9 Dec 2026: approving is
 * scheduling): scheduled for its time, waiting for its account to connect, being scheduled, missed (its time passed before it could be
 * scheduled; it is never published late), or not scheduled (refused, with GeekAPI's reason). A draft still waiting for its account
 * whose time has passed reads missed. Null for a draft that is not approved, or not a daily or campaign draft, whose review state says
 * it all; an approved one GeekAPI never looked at reads approved, as before.
 */
export function publishStanding(
  draft: Pick<AgentRunDraft, "method" | "reviewState" | "publishState" | "publishAt">,
  now: Date,
  zone: string,
): PublishStanding | null {
  if (reviewStateOf(draft) !== "approved" || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) return null;
  const passed = draft.publishAt ? new Date(draft.publishAt).getTime() <= now.getTime() : false;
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
