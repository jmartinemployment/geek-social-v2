"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteDraft } from "@/app/(app)/planner/actions";
import { PostLine, ScheduleDraft, type Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, buttonClass, counted } from "@/components/ui";
import { errorText } from "@/lib/errors";
import { hashtagsSchema, readStored, slidesSchema } from "@/lib/geekapi/runs/outputs";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft, ArticleView } from "@/lib/geekapi/runs/types";
import { UNDER_WAY_POST_STATUSES, platformWords, postTypeWords } from "@/lib/words";

const EXCERPT = 360;

/** The words a draft or a post holds: a draft's are the run's, a post's are the copy made when it was scheduled. */
type Words = Pick<AgentRunDraft, "postType" | "platform" | "title" | "bodyText" | "carouselSlides" | "hashtags">;

/**
 * One draft on the planner, with the posts scheduled from it. An article and a script are copied out, never published from
 * here (LinkedIn has no API for writing an article, and a script is recorded first). A carousel downloads as its PDF. A
 * Short shows its title and its caption, which copies out; its clip is on the media server and goes out with it. A LinkedIn
 * post, a carousel and a Short are scheduled through a connected account, and may be scheduled through several.
 */
export function DraftCard({ draft, posts, scheduling }: { draft: AgentRunDraft; posts: Post[]; scheduling: Scheduling }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const [copying, setCopying] = useState(false);
  const underWay = posts.some((post) => (UNDER_WAY_POST_STATUSES as readonly string[]).includes(post.status));
  const hashtags = draft.postType === "authority_post" ? readStored(hashtagsSchema, draft.hashtags, "Its hashtags") : null;

  async function copy() {
    setCopying(true);
    try {
      if (draft.postType === "article") {
        if (!draft.runId) throw new Error("This article's run was deleted, so there is no rendering to copy.");
        const response = await fetch(`/api/runs/${encodeURIComponent(draft.runId)}/article`, { cache: "no-store" });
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
        const tags = hashtags?.ok && hashtags.value ? `\n\n${hashtags.value.map((tag) => `#${tag}`).join(" ")}` : "";
        await navigator.clipboard.writeText(`${draft.bodyText}${tags}`);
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
      <WordsShown words={draft} />

      {posts.length > 0 ? (
        <section className="space-y-2 rounded-md bg-muted p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{counted(posts.length, "post")}</h4>
          <ul className="space-y-2">
            {posts.map((post) => (
              <PostLine key={post.id} post={post} scheduling={scheduling} />
            ))}
          </ul>
        </section>
      ) : null}
      <ScheduleDraft draft={draft} posts={posts} scheduling={scheduling} />
      {problem ? <ErrorNote message={problem} /> : null}

      <footer className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>
          <Time value={draft.createdAt} />
        </span>
        {draft.runId ? (
          <Link href={`/runs/${draft.runId}`} className="font-semibold text-brand-ocean-blue hover:underline">
            Its run
          </Link>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2">
          {draft.postType === "carousel_pdf" ? (
            <a href={`/api/drafts/${encodeURIComponent(draft.id)}/carousel.pdf`} className={buttonClass.secondary} download>
              Download PDF
            </a>
          ) : (
            <button type="button" onClick={() => void copy()} disabled={copying} className={buttonClass.secondary}>
              {copying ? "Copying…" : "Copy"}
            </button>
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
      <WordsShown words={post} />
      <ul>
        <PostLine post={post} scheduling={scheduling} />
      </ul>
    </article>
  );
}

function WordsShown({ words }: { words: Words }) {
  const hashtags = words.postType === "authority_post" ? readStored(hashtagsSchema, words.hashtags, "Its hashtags") : null;
  const slides = words.postType === "carousel_pdf" ? readStored(slidesSchema, words.carouselSlides, "Its slides") : null;
  const long = words.bodyText.length > EXCERPT;

  return (
    <>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-brand-maastricht-blue">{postTypeWords(words.postType)}</h3>
        <Badge tone="neutral">{platformWords(words.platform)}</Badge>
      </header>
      {words.title ? <p className="text-sm font-semibold">{words.title}</p> : null}

      {slides ? (
        slides.ok ? (
          <p className="text-sm">{slides.value ? counted(slides.value.length, "slide") : "No slides"}</p>
        ) : (
          <p className="text-sm text-red-700">{slides.error}</p>
        )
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
