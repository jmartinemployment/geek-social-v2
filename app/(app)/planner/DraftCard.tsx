"use client";

import { graphicOf } from "@/lib/draft-graphic";
import Image from "next/image";
import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteDraft, editDraftWords, updateDraft, type EditWordsResult } from "@/app/(app)/planner/actions";
import {
  PostLine,
  ScheduleDraft,
  readDraftPreflightMeta,
  type SchedulePostFn,
  type Scheduling,
} from "@/app/(app)/planner/ScheduleControls";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, buttonClass, counted, fieldClass, labelClass } from "@/components/ui";
import { copiedOut, supportsFirstComment } from "@/lib/accounts";
import { copyHints, countWords, editRefusal, editsPicture, headlineOf } from "@/lib/draft-edit";
import { errorText } from "@/lib/errors";
import { hashtagsSchema, readStored, slidesSchema } from "@/lib/geekapi/runs/outputs";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, ArticleView, DraftEdit, DraftWords } from "@/lib/geekapi/runs/types";
import { PLANNED_METHODS } from "@/lib/publish-state";
import { UNDER_WAY_POST_STATUSES, platformWords, postTypeWords } from "@/lib/words";

const EXCERPT = 360;

/** The words a draft or a post holds: a draft's are the run's, a post's are the copy made when it was scheduled. */
type Words = Pick<AgentRunDraft, "postType" | "platform" | "title" | "bodyText" | "carouselSlides" | "hashtags" | "linkUrl">;

/** Whether a draft of this kind carries a link (a text post, a graphic, an ad): the others never have one. */
const carriesLink = (postType: string) => postType === "authority_post" || postType === "graphic";

/**
 * The text a draft copies out as: its words, then its link where its place takes one (Instagram links no caption; an ad's link is the
 * CTA it points to), then a LinkedIn post's tags.
 */
export function copyText(words: Words, hashtags: string[] | null): string {
  const link = !carriesLink(words.postType) || !words.linkUrl || words.platform === "instagram" ? "" : copiedOut(words.platform) ? `\nLink: ${words.linkUrl}` : `\n\n${words.linkUrl}`;
  const tags = hashtags && hashtags.length > 0 ? `\n\n${hashtags.map((tag) => `#${tag}`).join(" ")}` : "";
  return `${words.bodyText}${link}${tags}`;
}

/**
 * One draft on the planner, with the posts scheduled from it. An article and a script are copied out, never published from
 * here (LinkedIn has no API for writing an article, and a script is recorded first). A carousel downloads as its PDF. A
 * Short shows its title and its caption, which copies out; its clip is on the media server and goes out with it. A graphic shows its
 * picture and its caption; on Meta ads or Google ads it is the ad, one draft per size, whose file downloads and whose words copy out,
 * and it is never scheduled. A text post, a carousel, a social graphic and a Short are scheduled through a connected account, and may
 * be scheduled through several. A text post and a graphic show the link code set on them.
 */
/** Whether a draft can be edited from the Calendar List view, or why not. */
export function listEditRefusal(draft: AgentRunDraft, posts: Post[]): string | null {
  if ((PLANNED_METHODS as readonly string[]).includes(draft.method)) {
    const linked = draft.postId ? (posts.find((p) => p.id === draft.postId) ?? null) : (posts[0] ?? null);
    return editRefusal(draft, linked, true);
  }
  if (draft.postType === "graphic") {
    return "A graphic's words are baked into its drawn file and cannot be edited here.";
  }
  if (posts.some((p) => p.status === "publishing")) {
    return "It is being sent now, so it is not edited.";
  }
  return null;
}

function parseHashtagsInput(raw: string): string[] | null {
  const tags = raw
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter(Boolean);
  return tags.length > 0 ? tags : null;
}

export function DraftCard({
  draft,
  posts,
  scheduling,
  initialEditing = false,
  onEditWords = editDraftWords,
  onUpdateDraft = updateDraft,
  onSchedulePost,
}: {
  draft: AgentRunDraft;
  posts: Post[];
  scheduling: Scheduling;
  initialEditing?: boolean;
  onEditWords?: (draftId: string, words: DraftWords) => Promise<EditWordsResult>;
  onUpdateDraft?: (draftId: string, edit: DraftEdit) => Promise<EditWordsResult>;
  onSchedulePost?: SchedulePostFn;
}) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const [copying, setCopying] = useState(false);
  const editBlocked = listEditRefusal(draft, posts);
  const [editing, setEditing] = useState(initialEditing && editBlocked === null);
  const [saving, startSave] = useTransition();
  const [editError, setEditError] = useState<string | null>(null);
  // The schedule form's state lives here, so a failed post's "Pick a new time" can open it on that post's account.
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAccount, setScheduleAccount] = useState<string | null>(null);
  const underWay = posts.some((post) => (UNDER_WAY_POST_STATUSES as readonly string[]).includes(post.status));
  const hashtags = draft.postType === "authority_post" ? readStored(hashtagsSchema, draft.hashtags, "Its hashtags") : null;
  const slides = draft.postType === "carousel_pdf" || draft.postType === "carousel_images" ? readStored(slidesSchema, draft.carouselSlides, "Its slides") : null;
  const isPlanned = (PLANNED_METHODS as readonly string[]).includes(draft.method);
  const isGraphic = draft.postType === "graphic";
  const graphicAddress = isGraphic && draft.mediaId ? graphicOf(draft) : null;
  const preflightMeta = readDraftPreflightMeta(draft.renderPreflightJson);
  const plannedFirstComment = supportsFirstComment(draft.platform) ? preflightMeta.firstCommentText : null;
  const awaitingYouTubeUrl = draft.awaitingYouTubeUrl === true;

  const [draftTitle, setDraftTitle] = useState(() => (isPlanned ? headlineOf(draft) : (draft.title ?? "")));
  const [draftCallout, setDraftCallout] = useState(() => draft.callout ?? "");
  const [draftBody, setDraftBody] = useState(() => draft.bodyText);
  const [draftTags, setDraftTags] = useState(() => (hashtags?.ok && hashtags.value ? hashtags.value.join(" ") : ""));

  const openEditor = () => {
    setDraftTitle(isPlanned ? headlineOf(draft) : (draft.title ?? ""));
    setDraftCallout(draft.callout ?? "");
    setDraftBody(draft.bodyText);
    setDraftTags(hashtags?.ok && hashtags.value ? hashtags.value.join(" ") : "");
    setEditError(null);
    setEditing(true);
  };

  const saveEdit = () => {
    if (!draftBody.trim()) {
      setEditError("Caption or body text cannot be empty.");
      return;
    }
    setEditError(null);
    startSave(async () => {
      try {
        let answer: EditWordsResult;
        if (isPlanned) {
          const payload: DraftWords = {};
          if (draftBody !== draft.bodyText) payload.bodyText = draftBody;
          if (editsPicture(draft) && draftTitle.trim() !== headlineOf(draft)) payload.headline = draftTitle.trim();
          if (draft.method === "campaign_post" && draftCallout.trim() !== (draft.callout ?? "")) payload.callout = draftCallout.trim();
          if (payload.bodyText === undefined && payload.headline === undefined && payload.callout === undefined) {
            setEditing(false);
            return;
          }
          answer = await onEditWords(draft.id, payload);
        } else {
          answer = await onUpdateDraft(draft.id, {
            title: draftTitle.trim() ? draftTitle.trim() : null,
            bodyText: draftBody,
            carouselSlides: slides?.ok ? slides.value : null,
            hashtags: draft.postType === "authority_post" ? parseHashtagsInput(draftTags) : null,
          });
        }
        if (answer.ok) {
          toast.success("Saved draft changes.");
          setEditing(false);
        } else {
          setEditError(answer.error);
        }
      } catch (err) {
        setEditError(errorText(err));
      }
    });
  };

  async function copy() {
    setCopying(true);
    try {
      if (draft.postType === "article") {
        if (!draft.runId) throw new Error("This article's run was deleted, so there is no rendering to copy.");
        const response = await fetch(`/api/post/${encodeURIComponent(draft.runId)}/article`, { cache: "no-store" });
        const text = await response.text();
        if (!response.ok) throw new Error(readError(text, response.status));
        const article = JSON.parse(text) as ArticleView;
        const html = `<h1>${escapeText(article.title)}</h1>${article.html}`;
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([draft.bodyText], { type: "text/plain" }),
          }),
        ]);
        toast.success("The article is copied with its headings and links. Paste it into your editor.");
      } else {
        if (hashtags && !hashtags.ok) throw new Error(hashtags.error);
        await navigator.clipboard.writeText(copyText(draft, hashtags?.ok ? hashtags.value : null));
        toast.success("Copied.");
      }
    } catch (err) {
      toast.error(`Could not copy: ${errorText(err)}`);
    } finally {
      setCopying(false);
    }
  }

  const remove = () =>
    startDelete(async () => {
      const answer = await deleteDraft(draft.id);
      if (answer.ok) toast.success(`Deleted the ${postTypeWords(draft.postType).toLowerCase()} draft.`);
      else setProblem(answer.error);
      setConfirming(false);
    });

  return (
    <article id={`draft-${draft.id}`} className="scroll-mt-20 space-y-3 border border-line bg-white p-4 target:border-2 target:border-orange">
      <WordsShown
        key={graphicAddress ?? draft.id}
        words={draft}
        graphicAddress={graphicAddress}
        missingGraphic={isGraphic && !draft.mediaId}
        awaitingYouTubeUrl={awaitingYouTubeUrl}
        plannedFirstComment={plannedFirstComment}
      />

      {editing ? (
        <section aria-label="Edit draft" className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          {isPlanned ? (
            <>
              {editsPicture(draft) ? (
                <div>
                  <label htmlFor={`edit-headline-${draft.id}`} className={labelClass}>
                    Headline on graphic <span className="font-normal text-soft">({countWords("headline", draftTitle, draft.platform)})</span>
                  </label>
                  <input
                    id={`edit-headline-${draft.id}`}
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className={fieldClass}
                  />
                  {copyHints("headline", draftTitle, draft.platform).map((hint) => (
                    <p key={hint} className="mt-1 text-xs text-status-bad">{hint}</p>
                  ))}
                </div>
              ) : null}
              {draft.method === "campaign_post" ? (
                <div>
                  <label htmlFor={`edit-callout-${draft.id}`} className={labelClass}>
                    Starburst callout <span className="font-normal text-soft">({countWords("callout", draftCallout, draft.platform)})</span>
                  </label>
                  <input
                    id={`edit-callout-${draft.id}`}
                    type="text"
                    value={draftCallout}
                    onChange={(e) => setDraftCallout(e.target.value)}
                    className={fieldClass}
                  />
                  {copyHints("callout", draftCallout, draft.platform).map((hint) => (
                    <p key={hint} className="mt-1 text-xs text-status-bad">{hint}</p>
                  ))}
                </div>
              ) : null}
              <div>
                <label htmlFor={`edit-body-${draft.id}`} className={labelClass}>
                  Caption <span className="font-normal text-soft">({countWords("bodyText", draftBody, draft.platform)})</span>
                </label>
                <textarea
                  id={`edit-body-${draft.id}`}
                  rows={5}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  className={fieldClass}
                />
                {copyHints("bodyText", draftBody, draft.platform).map((hint) => (
                  <p key={hint} className="mt-1 text-xs text-status-bad">{hint}</p>
                ))}
              </div>
              {editsPicture(draft) ? (
                <p className="text-xs text-soft">Changing the headline or callout redraws the graphic automatically.</p>
              ) : null}
            </>
          ) : (
            <>
              <div>
                <label htmlFor={`edit-title-${draft.id}`} className={labelClass}>
                  Title
                </label>
                <input
                  id={`edit-title-${draft.id}`}
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor={`edit-body-${draft.id}`} className={labelClass}>
                  Body text
                </label>
                <textarea
                  id={`edit-body-${draft.id}`}
                  rows={6}
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  className={fieldClass}
                />
              </div>
              {draft.postType === "authority_post" ? (
                <div>
                  <label htmlFor={`edit-tags-${draft.id}`} className={labelClass}>
                    Hashtags <span className="font-normal text-soft">(space or comma separated)</span>
                  </label>
                  <input
                    id={`edit-tags-${draft.id}`}
                    type="text"
                    value={draftTags}
                    onChange={(e) => setDraftTags(e.target.value)}
                    className={fieldClass}
                  />
                </div>
              ) : null}
            </>
          )}
          {editError ? <ErrorNote message={editError} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={saveEdit} disabled={saving || !draftBody.trim()} className={buttonClass.primary}>
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button type="button" onClick={() => { setEditing(false); setEditError(null); }} disabled={saving} className={buttonClass.secondary}>
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      {posts.length > 0 ? (
        <section className="space-y-2 rounded-md bg-muted p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{counted(posts.length, "post")}</h4>
          <ul className="space-y-2">
            {posts.map((post) => (
              <PostLine
                key={post.id}
                post={post}
                scheduling={scheduling}
                movable={(PLANNED_METHODS as readonly string[]).includes(draft.method)}
                onPickTime={(accountId) => {
                  setScheduleAccount(accountId);
                  setScheduleOpen(true);
                }}
              />
            ))}
          </ul>
        </section>
      ) : null}
      <ScheduleDraft
        draft={draft}
        posts={posts}
        scheduling={scheduling}
        open={scheduleOpen}
        onOpenChange={(open) => {
          setScheduleOpen(open);
          if (!open) setScheduleAccount(null);
        }}
        accountId={scheduleAccount}
        onSchedulePost={onSchedulePost}
      />
      {problem ? <ErrorNote message={problem} /> : null}

      <footer className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>
          <Time value={draft.createdAt} />
        </span>
        {draft.runId ? (
          <Link href={`/post/${draft.runId}`} className="font-semibold text-brand-ocean-blue hover:underline">
            Its run
          </Link>
        ) : null}
        {draft.sourceVideoProjectId ? (
          <Link
            href={`/videos/${encodeURIComponent(draft.sourceVideoProjectId)}`}
            className="font-semibold text-brand-ocean-blue hover:underline"
          >
            Source video
          </Link>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2">
          {editBlocked === null && !editing ? (
            <button type="button" onClick={openEditor} className={buttonClass.secondary}>
              Edit
            </button>
          ) : null}
          {draft.postType === "carousel_pdf" ? (
            <a href={`/api/drafts/${encodeURIComponent(draft.id)}/carousel.pdf`} className={buttonClass.secondary} download>
              Download PDF
            </a>
          ) : (
            <>
              {graphicAddress ? (
                <a href={graphicAddress} className={buttonClass.secondary} download>
                  Download the ad
                </a>
              ) : null}
              <button type="button" onClick={() => void copy()} disabled={copying} className={buttonClass.secondary}>
                {copying ? "Copying…" : copiedOut(draft.platform) ? "Copy the words" : "Copy"}
              </button>
            </>
          )}
          {underWay ? null : confirming ? (
            <>
              <button type="button" onClick={remove} disabled={deleting} className={buttonClass.danger}>
                {deleting ? "Deleting…" : "Delete it"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={buttonClass.secondary}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
              Delete
            </button>
          )}
        </span>
      </footer>
    </article>
  );
}

/** A post whose draft is not listed: the words it was scheduled with, and its state. */
export function OrphanPost({ post, scheduling }: { post: Post; scheduling: Scheduling }) {
  return (
    <article className="space-y-3 border border-line bg-white p-4">
      <WordsShown words={post} graphicAddress={null} />
      <ul>
        <PostLine post={post} scheduling={scheduling} />
      </ul>
    </article>
  );
}

/** Where a text post's or a graphic's link stands: the address, or why there is none on its place. */
function LinkShown({ words, awaitingYouTubeUrl = false }: { words: Words; awaitingYouTubeUrl?: boolean }) {
  if (!carriesLink(words.postType)) return null;
  if (words.platform === "instagram") return <p className="text-xs text-soft">Instagram links no caption: its link is the one in your bio.</p>;
  if (!words.linkUrl) {
    if (awaitingYouTubeUrl) {
      return <p className="text-xs text-soft">Link will be added automatically once the parent YouTube video publishes.</p>;
    }
    return <p className="text-xs text-soft">No link: its run set none on it.</p>;
  }
  return (
    <p className="text-sm">
      <span className="text-soft">{copiedOut(words.platform) ? "Points to: " : "Link: "}</span>
      <a href={words.linkUrl} target="_blank" rel="noopener noreferrer" className="break-all text-brand-ocean-blue underline">
        {words.linkUrl}
      </a>
    </p>
  );
}

/**
 * The words a draft or post holds, as it goes out: its kind and place, its title, its picture when it is a graphic (`graphicAddress`,
 * the draft's own file; a post whose draft is not listed shows none), its words (an ad's laid out to copy), a LinkedIn post's tags, and
 * its link.
 */
function WordsShown({
  words,
  graphicAddress,
  missingGraphic = false,
  awaitingYouTubeUrl = false,
  plannedFirstComment = null,
}: {
  words: Words;
  graphicAddress: string | null;
  missingGraphic?: boolean;
  awaitingYouTubeUrl?: boolean;
  plannedFirstComment?: string | null;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const hashtags = words.postType === "authority_post" ? readStored(hashtagsSchema, words.hashtags, "Its hashtags") : null;
  const slides = words.postType === "carousel_pdf" ? readStored(slidesSchema, words.carouselSlides, "Its slides") : null;
  const ad = copiedOut(words.platform) !== null;
  // A paid ad's place (Meta ads, Google ads) against a place copied out only because it cannot be connected yet (Google Business Profile).
  const paidAd = words.platform === "meta_ads" || words.platform === "google_ads";
  const long = !ad && words.bodyText.length > EXCERPT;

  return (
    <>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-brand-maastricht-blue">{postTypeWords(words.postType)}</h3>
        <Badge tone="neutral">{platformWords(words.platform)}</Badge>
        {awaitingYouTubeUrl ? <Badge tone="warn">Awaiting YouTube URL</Badge> : null}
        {ad ? <span className="text-xs font-semibold text-soft">{paidAd ? "The ad, copied out" : "Copied out, not posted from here"}</span> : null}
      </header>
      {words.title ? <p className="text-sm font-semibold">{words.title}</p> : null}
      {graphicAddress && !imageFailed ? (
        <div onErrorCapture={() => setImageFailed(true)}>
          <Image
            src={graphicAddress}
            alt={`${paidAd ? "The paid ad's file" : "The ad"} for ${platformWords(words.platform)}${words.title ? `: ${words.title}` : ""}`}
            width={1080}
            height={1080}
            loading="lazy"
            unoptimized
            className="max-h-52 w-full rounded-lg border border-line bg-slate-50 object-contain"
          />
        </div>
      ) : missingGraphic || (graphicAddress && imageFailed) ? (
        <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-soft">
          Ad graphic not available on media server
        </div>
      ) : null}

      {slides ? (
        slides.ok ? (
          <p className="text-sm">{slides.value ? counted(slides.value.length, "slide") : "No slides"}</p>
        ) : (
          <p className="text-sm text-red-700">{slides.error}</p>
        )
      ) : ad ? (
        <p className="whitespace-pre-wrap rounded-[3px] border border-line bg-ground px-3 py-2 text-sm">{words.bodyText}</p>
      ) : long ? (
        <details className="text-sm">
          <summary className="cursor-pointer whitespace-pre-wrap">{words.bodyText.slice(0, EXCERPT)}…</summary>
          <p className="mt-2 whitespace-pre-wrap">{words.bodyText.slice(EXCERPT)}</p>
        </details>
      ) : (
        <p className="whitespace-pre-wrap text-sm">{words.bodyText}</p>
      )}

      {hashtags ? (
        hashtags.ok ? (
          <p className="flex flex-wrap gap-2 text-xs">
            {(hashtags.value ?? []).map((tag) => (
              <span key={tag} className="rounded-full bg-brand-frost-aqua px-2 py-0.5 text-brand-maastricht-blue">
                #{tag}
              </span>
            ))}
          </p>
        ) : (
          <p className="text-sm text-red-700">{hashtags.error}</p>
        )
      ) : null}
      <LinkShown words={words} awaitingYouTubeUrl={awaitingYouTubeUrl} />
      {plannedFirstComment ? (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-soft">
          <span className="font-semibold text-navy">Planned first comment:</span>{" "}
          <span className="break-words">{plannedFirstComment}</span>
        </p>
      ) : null}
    </>
  );
}

function readError(text: string, status: number): string {
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === "string" && body.error) return body.error;
  } catch {
    // Not JSON: the status says it.
  }
  return `the app answered ${status}`;
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
