"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteDraft } from "@/app/(app)/planner/actions";
import { ScheduleControls, type Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, buttonClass, counted } from "@/components/ui";
import { errorText } from "@/lib/errors";
import { hashtagsSchema, readStored, slidesSchema } from "@/lib/repurposing/outputs";
import type { ArticleView, HeldPost } from "@/lib/repurposing/types";
import { platformWords, postTypeWords } from "@/lib/words";

const EXCERPT = 360;

/**
 * One post on the planner. An article and a script are copied out, never published from here (LinkedIn has no API for
 * writing an article, and a script is recorded first). A carousel downloads as its PDF. A Short shows its title and its
 * caption, which copies out; its clip is on the media server and goes out with it. A LinkedIn post, a carousel and a Short
 * are scheduled through a connected account (ScheduleControls).
 */
export function PostCard({ post, scheduling }: { post: HeldPost; scheduling: Scheduling }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const [copying, setCopying] = useState(false);

  const hashtags = post.postType === "authority_post" ? readStored(hashtagsSchema, post.hashtags, "Its hashtags") : null;
  const slides = post.postType === "carousel_pdf" ? readStored(slidesSchema, post.carouselSlides, "Its slides") : null;
  const long = post.bodyText.length > EXCERPT;

  async function copy() {
    setCopying(true);
    try {
      if (post.postType === "article") {
        if (!post.workflowId) throw new Error("This article has no run to read its rendering from.");
        const response = await fetch(`/api/runs/${encodeURIComponent(post.workflowId)}/article`, { cache: "no-store" });
        const text = await response.text();
        if (!response.ok) throw new Error(readError(text, response.status));
        const article = JSON.parse(text) as ArticleView;
        const html = `<h1>${escapeText(article.title)}</h1>${article.html}`;
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/html": new Blob([html], { type: "text/html" }),
            "text/plain": new Blob([post.bodyText], { type: "text/plain" }),
          }),
        ]);
        toast.success("The article is copied with its headings and links. Paste it into your editor.");
      } else {
        const tags = hashtags?.ok && hashtags.value ? `\n\n${hashtags.value.map((tag) => `#${tag}`).join(" ")}` : "";
        await navigator.clipboard.writeText(`${post.bodyText}${tags}`);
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
      const answer = await deleteDraft(post.id);
      if (answer.ok) toast.success(`Deleted the ${postTypeWords(post.postType).toLowerCase()} draft.`);
      else setProblem(answer.error);
      setConfirming(false);
    });

  return (
    <article className="space-y-3 rounded-lg border border-border bg-background p-4 shadow-xs">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-brand-maastricht-blue">{postTypeWords(post.postType)}</h3>
        <Badge tone="neutral">{platformWords(post.platform)}</Badge>
      </header>
      {post.title ? <p className="text-sm font-semibold">{post.title}</p> : null}

      {slides ? (
        slides.ok ? (
          <p className="text-sm">{slides.value ? counted(slides.value.length, "slide") : "No slides"}</p>
        ) : (
          <p className="text-sm text-red-700">{slides.error}</p>
        )
      ) : long ? (
        <details className="text-sm">
          <summary className="cursor-pointer whitespace-pre-wrap">{post.bodyText.slice(0, EXCERPT)}…</summary>
          <p className="mt-2 whitespace-pre-wrap">{post.bodyText.slice(EXCERPT)}</p>
        </details>
      ) : (
        <p className="whitespace-pre-wrap text-sm">{post.bodyText}</p>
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

      {post.errorMessage ? <ErrorNote message={post.errorMessage} /> : null}
      <ScheduleControls post={post} scheduling={scheduling} />
      {problem ? <ErrorNote message={problem} /> : null}

      <footer className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>
          <Time value={post.createdAt} />
        </span>
        {post.workflowId ? (
          <Link href={`/repurpose/${post.workflowId}`} className="font-semibold text-brand-ocean-blue hover:underline">
            Its run
          </Link>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2">
          {post.postType === "carousel_pdf" ? (
            <a href={`/api/held-posts/${encodeURIComponent(post.id)}/carousel.pdf`} className={buttonClass.secondary} download>
              Download PDF
            </a>
          ) : (
            <button type="button" onClick={() => void copy()} disabled={copying} className={buttonClass.secondary}>
              {copying ? "Copying…" : "Copy"}
            </button>
          )}
          {post.status === "draft" ? (
            confirming ? (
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
            )
          ) : null}
        </span>
      </footer>
    </article>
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
