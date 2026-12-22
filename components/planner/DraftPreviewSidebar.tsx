"use client";

import Image from "next/image";
import { Time } from "@/components/Time";
import { Badge, type BadgeTone } from "@/components/ui";
import { longDay } from "@/lib/calendar";
import { headlineOf } from "@/lib/draft-edit";
import { graphicOf } from "@/lib/draft-graphic";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { MOVE_TO_RETRY } from "@/lib/publish-state";
import { firstCommentStatusWords, formatPublishingRefusal, postKindWords, reviewStateWords } from "@/lib/words";

export interface DraftPreviewSidebarProps {
  current: AgentRunDraft;
  place: string;
  state: string;
  reviewTone: Record<string, BadgeTone>;
  pastDue: boolean;
  redrawing: boolean;
  redrawingWords: string;
  standing: { tone: BadgeTone; words: string } | null;
  failed: boolean;
  post: Pick<Post, "status" | "firstCommentText" | "firstCommentStatus" | "utmParamsJson" | "mediaPreflightJson" | "errorMessage"> | null;
  canMoveToRetry: boolean;
  utmPreview: string | null;
}

export function DraftPreviewSidebar({
  current,
  place,
  state,
  reviewTone,
  pastDue,
  redrawing,
  redrawingWords,
  standing,
  failed,
  post,
  canMoveToRetry,
  utmPreview,
}: DraftPreviewSidebarProps) {
  return (
    <div className="grid content-start gap-4">
      <div className="relative" aria-busy={redrawing || undefined}>
        {current.postType === "carousel_pdf" && current.mediaId ? (
          <iframe
            title={"PDF preview for " + place}
            src={"/api/drafts/" + encodeURIComponent(current.id) + "/carousel.pdf#page=1&toolbar=0&navpanes=0"}
            className="aspect-[4/5] w-full border border-line bg-ground"
          />
        ) : (
          <Image
            src={
              current.postType === "carousel_images" && Array.isArray(current.slideMediaIds) && current.slideMediaIds.length > 0
                ? "/api/drafts/" + encodeURIComponent(current.id) + "/carousel/slides/0"
                : graphicOf(current)
            }
            alt={`The picture for ${place}${headlineOf(current) ? `: ${headlineOf(current)}` : ""}`}
            width={1080}
            height={1080}
            unoptimized
            className={`h-auto w-full border border-line ${redrawing ? "opacity-40" : ""}`}
          />
        )}
        {redrawing ? (
          <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-navy/85 px-3 py-2 text-center font-semibold text-white">
            {redrawingWords}
          </p>
        ) : null}
      </div>

      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5">
        <dt className="font-semibold">Date</dt>
        <dd>{current.plannedFor ? longDay(current.plannedFor) : "No day is planned."}</dd>
        <dt className="font-semibold">Place</dt>
        <dd>{place}</dd>
        {current.plannedAt ? (
          <>
            <dt className="font-semibold">Time</dt>
            <dd>
              <Time value={current.plannedAt} />
            </dd>
          </>
        ) : null}
        <dt className="font-semibold">Kind</dt>
        <dd>{postKindWords(current.postKind)}</dd>
        {current.variant ? (
          <>
            <dt className="font-semibold">Callout</dt>
            <dd>
              {current.variant}: {current.callout}
            </dd>
            <dt className="font-semibold">Tool</dt>
            <dd>{current.tool}</dd>
            <dt className="font-semibold">Use Case</dt>
            <dd>{current.useCase}</dd>
            <dt className="font-semibold">Campaign</dt>
            <dd>{current.campaign}</dd>
          </>
        ) : null}
        <dt className="font-semibold">State</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <Badge tone={reviewTone[state] ?? "neutral"}>{reviewStateWords(state)}</Badge>
          {pastDue ? <Badge tone="bad">Past due</Badge> : null}
          {state === "approved" && current.reviewedAt ? <Time value={current.reviewedAt} /> : null}
        </dd>
        {standing && standing.words !== "Approved" ? (
          <>
            <dt className="font-semibold">Publishing</dt>
            <dd className="grid gap-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge tone={standing.tone}>{standing.words}</Badge>
                {post?.firstCommentStatus ? (
                  <Badge tone={post.firstCommentStatus === "published" ? "good" : post.firstCommentStatus === "failed" ? "bad" : "warn"}>
                    {firstCommentStatusWords(post.firstCommentStatus)}
                  </Badge>
                ) : null}
                {post?.mediaPreflightJson ? (
                  <Badge tone={post.mediaPreflightJson.passed ? "good" : "bad"}>
                    {post.mediaPreflightJson.passed ? "Preflight passed" : "Preflight failed"}
                  </Badge>
                ) : null}
              </span>
              {current.publishNote && !failed ? <span className="text-soft">{formatPublishingRefusal(current.publishNote)}</span> : null}
              {post?.errorMessage ? <span className="text-status-bad">{formatPublishingRefusal(post.errorMessage)}</span> : null}
              {canMoveToRetry ? <span>{MOVE_TO_RETRY}</span> : null}
            </dd>
          </>
        ) : null}
        {utmPreview ? (
          <>
            <dt className="font-semibold">UTM link</dt>
            <dd>
              <code className="break-all font-mono text-[11px] text-navy">{utmPreview}</code>
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}
