import { dayKey, minutesIn } from "@/lib/calendar";
import { MOVABLE_PUBLISHING } from "@/lib/draft-moves";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, DraftWords } from "@/lib/geekapi/runs/types";
import { PLANNED_METHODS } from "@/lib/publish-state";
import { WEEK_ZONE, cellInstant } from "@/lib/week";
import { reviewStateOf } from "@/lib/words";

/**
 * Editing a daily or campaign draft from the Planner: its caption, the headline drawn on its picture, the words on its starburst, and
 * its date and time on New York's clock. GeekAPI is the authority on its words (DailyPostCopyRules); the hints here only mirror its
 * rules while Jeff types, so a slip shows before he saves. Nothing here reads the clock: the caller says what now is.
 */

/** The approved drafts' publishing whose words are edited: not yet published, as it stands or missed or refused (a move revives those). */
const EDITABLE_PUBLISHING = [...MOVABLE_PUBLISHING, "missed", "refused"];

/**
 * Why a draft on the calendar is not edited, in one line, or null when it is: one waiting for approval is, its time passed or not, and
 * so is an approved one not yet published (waiting for its account, being scheduled, scheduled, missed, or refused), as GeekAPI's
 * EditLimits has it. An edit changes the words alone: a missed or past due draft stays where it is until it is moved to a time ahead,
 * which brings it back waiting for approval. A stopped draft's words are not edited (GeekAPI refuses them); moving it revives it, and
 * then they are. `post` is the post that publishes it, when it has one and it is read; once that post is being sent or is sent, the
 * draft is not edited. `listed` is false once the calendar no longer lists it.
 */
export function editRefusal(
  draft: Pick<AgentRunDraft, "method" | "plannedFor" | "reviewState" | "publishState"> & Partial<Pick<AgentRunDraft, "publishNote">>,
  post: Pick<Post, "status"> | null,
  listed: boolean,
): string | null {
  if (!listed) return "This draft is no longer in your planner, so it is not edited here.";
  if (!draft.plannedFor || !(PLANNED_METHODS as readonly string[]).includes(draft.method)) {
    return "Only a daily or campaign draft is edited here.";
  }
  const state = reviewStateOf(draft);
  switch (state) {
    case "waiting":
      break;
    case "approved":
      if (!draft.publishState && draft.publishNote) {
        return "It is not scheduled, so its words are not edited here. Give it a new date and time to bring it back waiting for approval, then edit it.";
      }
      if (!EDITABLE_PUBLISHING.includes(draft.publishState ?? "")) return "It is approved but was never scheduled, so it is not edited here.";
      break;
    case "rewriting":
      return "It is being rewritten, so it is not edited until the rewrite is done.";
    case "stopped":
      return "The checks stopped it, so its words are not edited. Drag it to a time ahead to bring it back waiting for approval, then edit it.";
    default:
      return `This app does not know the state "${state}", so it does not edit the draft.`;
  }
  if (post && post.status === "publishing") return "It is being sent now, so it is not edited.";
  if (post && post.status === "published") return "It is published, so it is not edited.";
  if (post && post.status !== "scheduled") return "Its post is no longer scheduled, so it is not edited.";
  return null;
}

/** The headline drawn on a draft's picture: GeekAPI's `headline` once it sends one, else the draft's title (a daily draft's headline). */
export const headlineOf = (draft: Pick<AgentRunDraft, "headline" | "title">): string => draft.headline ?? draft.title ?? "";

/**
 * Whether the words on a draft's picture (its headline and its starburst) are offered for editing: a campaign draft's always, and a
 * daily draft's once GeekAPI sends its headline as words (absent or null, it has none to edit here).
 */
export const editsPicture = (draft: Pick<AgentRunDraft, "method" | "headline">): boolean =>
  draft.method === "campaign_post" || typeof draft.headline === "string";

/** The most characters a caption may be on each place, the closing lines included (GeekAPI's DailyPostCopyRules.MaxCaptionCharacters). */
const CAPTION_LIMITS: Record<string, number> = { instagram: 2200, google_business: 1500, threads: 500, linkedin: 3000, facebook: 3000 };

/** The limits of each word field: characters, and for the words on the picture, words (GeekAPI's DailyPostCopyRules). */
export interface Limit {
  characters: number;
  words?: number;
}

export function limitOf(field: keyof DraftWords, platform: string): Limit | null {
  switch (field) {
    case "bodyText":
      return CAPTION_LIMITS[platform] ? { characters: CAPTION_LIMITS[platform] } : null;
    case "headline":
      return { characters: 60, words: 8 };
    case "callout":
      return { characters: 28, words: 4 };
  }
}

const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** The company's name, written exactly so (GeekAPI's DailyPostCopyRules.BrandName). */
export const BRAND = "Geek @ Your Spot";

/** Every dash character there is, and the minus sign, which reads as one; the plain hyphen is not among them (GeekAPI's Dashes). */
// Built from their code points, so no dash character is written in this source.
const DASHES = new RegExp(`[${[0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2e3a, 0x2e3b, 0xfe58, 0xfe63, 0xff0d, 0x2212].map((code) => String.fromCharCode(code)).join("")}]`);
const SMB = /\bSMBs?\b/i;
const BRAND_SPELLINGS = /geek\s*@\s*your\s*spot|geek\s+at\s+your\s+spot|geekatyourspot(?!\.com\b)/gi;

/**
 * The slips GeekAPI's copy rules would refuse in a field's words, each as a short sentence, or none: a dash character or a hyphen
 * standing in for one, "SMB", another spelling of the company's name, a caption that does not name it, and words past the field's
 * limits. They are hints only; GeekAPI decides when it is saved.
 */
export function copyHints(field: keyof DraftWords, text: string, platform: string): string[] {
  const hints: string[] = [];
  if (DASHES.test(text)) hints.push("It has a dash character. Use a comma, a colon or a full stop instead.");
  if (text.includes(" - ") || text.includes("--")) hints.push("It uses a hyphen as a dash. Use a comma, a colon or a full stop instead.");
  if (SMB.test(text)) hints.push("It says SMB. Say small businesses.");
  for (const spelling of new Set(text.match(BRAND_SPELLINGS) ?? [])) {
    if (spelling !== BRAND) hints.push(`It spells the company "${spelling}". Write ${BRAND}, exactly so.`);
  }
  if (field === "bodyText" && text.trim() !== "" && !text.includes(BRAND)) hints.push(`The caption does not name ${BRAND}.`);
  const limit = limitOf(field, platform);
  if (limit && text.length > limit.characters) hints.push(`It is ${text.length} characters; at most ${limit.characters} fit.`);
  if (limit?.words && wordCount(text) > limit.words) hints.push(`It is ${wordCount(text)} words; at most ${limit.words} fit.`);
  return hints;
}

/** A field's count, as "42 / 60 characters" (and ", 5 / 8 words" for the words on the picture). */
export function countWords(field: keyof DraftWords, text: string, platform: string): string {
  const limit = limitOf(field, platform);
  if (!limit) return `${text.length} characters`;
  const characters = `${text.length} / ${limit.characters} characters`;
  return limit.words ? `${characters}, ${wordCount(text)} / ${limit.words} words` : characters;
}

/** Live copy guardrail hints for an optional LinkedIn or Facebook first comment (3000-char limit, no dashes or banned phrases). */
export function firstCommentHints(text: string, platform: string): string[] {
  if (!text.trim()) return [];
  return copyHints("bodyText", text, platform).filter((hint) => !hint.startsWith("The caption does not name "));
}

/** Character counter for an optional first comment. */
export function firstCommentCount(text: string, platform: string): string {
  return countWords("bodyText", text, platform);
}

/** The words a draft is opened with, as the fields hold them. */
export function wordsOf(draft: Pick<AgentRunDraft, "bodyText" | "headline" | "title" | "callout">): Required<DraftWords> {
  return { bodyText: draft.bodyText, headline: headlineOf(draft), callout: draft.callout ?? "" };
}

/**
 * What an edit sends: each field that differs from what the draft was opened with (absent ones stay as they are), and only the fields
 * offered; null when nothing changed.
 */
export function changedWords(before: Required<DraftWords>, after: Required<DraftWords>, picture: boolean): DraftWords | null {
  const changes: DraftWords = {};
  if (after.bodyText !== before.bodyText) changes.bodyText = after.bodyText;
  if (picture && after.headline !== before.headline) changes.headline = after.headline;
  if (picture && after.callout !== before.callout) changes.callout = after.callout;
  return Object.keys(changes).length > 0 ? changes : null;
}

/** Whether an edit changes the words drawn on the picture, which GeekAPI then draws again. */
export const redraws = (changes: DraftWords | null): boolean => changes !== null && (changes.headline !== undefined || changes.callout !== undefined);

/** A date and a time of day as a date field ("2026-12-10") and a time field ("09:00") hold them. */
export interface WhenFields {
  date: string;
  time: string;
}

/** An instant as the date and time fields show it, on New York's clock. */
export function whenFieldsOf(iso: string): WhenFields {
  const minutes = minutesIn(iso, WEEK_ZONE);
  return { date: dayKey(iso, WEEK_ZONE), time: `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}` };
}

/**
 * The instant a date field and a time field name, read on New York's clock (daylight saving included, a skipped time an hour later as
 * GeekAPI holds it), or null when either is empty or not a date or a time.
 */
export function instantOfFields({ date, time }: WhenFields): string | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !match) return null;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  if (hour > 23 || minute > 59) return null;
  const [year, month, day] = date.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return cellInstant({ day: date, minutes: hour * 60 + minute });
}
