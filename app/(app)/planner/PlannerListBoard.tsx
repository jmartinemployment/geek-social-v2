"use client";

import Image from "next/image";
import { useMemo, useState, useSyncExternalStore } from "react";
import { DraftCard, listEditRefusal } from "@/app/(app)/planner/DraftCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { Time } from "@/components/Time";
import { Badge, Notice, buttonClass, counted, fieldClass, type BadgeTone } from "@/components/ui";
import { copiedOut } from "@/lib/accounts";
import { graphicOf } from "@/lib/draft-graphic";
import type { Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { platformWords, postStatusWords, postTypeWords } from "@/lib/words";

export const LIST_PAGE_SIZE = 20;

const STATUS_TONE: Record<string, BadgeTone> = {
  scheduled: "warn",
  publishing: "busy",
  published: "good",
  not_sent: "neutral",
  failed: "bad",
};

type ListViewMode = "compact" | "cards";
type StatusFilter = "all" | "scheduled" | "unscheduled" | "awaiting_youtube_url" | "copied_out";

const isCopiedOutDraft = (draft: AgentRunDraft) =>
  draft.postType === "article" || draft.postType === "short_script" || copiedOut(draft.platform) !== null;

const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const readHashDraftId = () => {
  const hash = window.location.hash;
  return hash.startsWith("#draft-") ? hash.slice("#draft-".length) : null;
};

/**
 * Compact, filterable, paginated board for the Calendar List view.
 * Defaults to dense 20-per-page rows with small thumbnails so workspaces with 100+ drafts stay fast and scannable,
 * while still expanding any row into its full DraftCard for scheduling, copying, downloading, or deleting.
 */
export function PlannerListBoard({
  drafts,
  postsByDraft,
  scheduling,
  empty,
}: {
  drafts: AgentRunDraft[];
  postsByDraft: Record<string, Post[]>;
  scheduling: Scheduling;
  empty: string;
}) {
  const hashDraftId = useSyncExternalStore(subscribeHash, readHashDraftId, () => null);
  const hashIndex = hashDraftId ? drafts.findIndex((d) => d.id === hashDraftId) : -1;
  const [viewMode, setViewMode] = useState<ListViewMode>("compact");
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<{ id: string; edit: boolean } | null>(null);
  const [hashDismissed, setHashDismissed] = useState(false);

  const platforms = useMemo(() => {
    const present = Array.from(new Set(drafts.map((d) => d.platform)));
    present.sort((a, b) => platformWords(a).localeCompare(platformWords(b)));
    return present;
  }, [drafts]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return drafts.filter((draft) => {
      if (platform !== "all" && draft.platform !== platform) return false;
      const linked = postsByDraft[draft.id] ?? [];
      if (statusFilter === "scheduled" && linked.length === 0) return false;
      if (statusFilter === "unscheduled" && (linked.length > 0 || isCopiedOutDraft(draft))) return false;
      if (statusFilter === "awaiting_youtube_url" && draft.awaitingYouTubeUrl !== true) return false;
      if (statusFilter === "copied_out" && !isCopiedOutDraft(draft)) return false;
      if (needle) {
        const hay = `${draft.title ?? ""} ${draft.bodyText} ${platformWords(draft.platform)} ${postTypeWords(draft.postType)}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [drafts, postsByDraft, platform, statusFilter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / LIST_PAGE_SIZE));
  const defaultPage = hashIndex >= 0 && !hashDismissed ? Math.floor(hashIndex / LIST_PAGE_SIZE) + 1 : 1;
  const currentPage = Math.min(page ?? defaultPage, totalPages);
  const startIndex = (currentPage - 1) * LIST_PAGE_SIZE;
  const visibleDrafts = filtered.slice(startIndex, startIndex + LIST_PAGE_SIZE);
  const activeExpandedId = expanded?.id ?? (hashIndex >= 0 && !hashDismissed ? hashDraftId : null);
  const activeEditing = expanded ? expanded.edit : false;

  if (drafts.length === 0) {
    return <Notice tone="info">{empty}</Notice>;
  }

  const updateFilter = (fn: () => void) => {
    fn();
    setHashDismissed(true);
    setPage(1);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(11,22,42,0.04)]">
        <input
          type="search"
          aria-label="Filter drafts"
          placeholder="Search drafts..."
          value={query}
          onChange={(e) => updateFilter(() => setQuery(e.target.value))}
          className={`${fieldClass} w-full sm:w-56`}
        />
        <select
          aria-label="Filter by platform"
          value={platform}
          onChange={(e) => updateFilter(() => setPlatform(e.target.value))}
          className={`${fieldClass} w-auto`}
        >
          <option value="all">All platforms</option>
          {platforms.map((p) => (
            <option key={p} value={p}>
              {platformWords(p)}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => updateFilter(() => setStatusFilter(e.target.value as StatusFilter))}
          className={`${fieldClass} w-auto`}
        >
          <option value="all">All drafts</option>
          <option value="unscheduled">Not scheduled</option>
          <option value="awaiting_youtube_url">Awaiting YouTube URL</option>
          <option value="scheduled">Has scheduled or sent posts</option>
          <option value="copied_out">Copied out</option>
        </select>
        <div role="group" aria-label="List layout" className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={viewMode === "compact"}
            onClick={() => setViewMode("compact")}
            className={viewMode === "compact" ? buttonClass.primary : buttonClass.secondary}
          >
            Compact
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "cards"}
            onClick={() => setViewMode("cards")}
            className={viewMode === "cards" ? buttonClass.primary : buttonClass.secondary}
          >
            Cards
          </button>
        </div>
      </div>

      <PaginationBar
        total={filtered.length}
        start={filtered.length === 0 ? 0 : startIndex + 1}
        end={Math.min(startIndex + LIST_PAGE_SIZE, filtered.length)}
        page={currentPage}
        totalPages={totalPages}
        onPage={setPage}
      />

      {filtered.length === 0 ? (
        <Notice tone="info">No drafts match those filters.</Notice>
      ) : viewMode === "compact" ? (
        <div className="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(11,22,42,0.04)]">
          {visibleDrafts.map((draft) => (
            <CompactDraftRow
              key={draft.id}
              draft={draft}
              posts={postsByDraft[draft.id] ?? []}
              scheduling={scheduling}
              expanded={activeExpandedId === draft.id}
              startEditing={activeExpandedId === draft.id && activeEditing}
              onToggle={() => {
                setHashDismissed(true);
                setExpanded(activeExpandedId === draft.id ? null : { id: draft.id, edit: false });
              }}
              onEdit={() => {
                setHashDismissed(true);
                setExpanded({ id: draft.id, edit: true });
              }}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleDrafts.map((draft) => (
            <DraftCard key={draft.id} draft={draft} posts={postsByDraft[draft.id] ?? []} scheduling={scheduling} />
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <PaginationBar
          total={filtered.length}
          start={startIndex + 1}
          end={Math.min(startIndex + LIST_PAGE_SIZE, filtered.length)}
          page={currentPage}
          totalPages={totalPages}
          onPage={setPage}
        />
      ) : null}
    </div>
  );
}

function PaginationBar({
  total,
  start,
  end,
  page,
  totalPages,
  onPage,
}: {
  total: number;
  start: number;
  end: number;
  page: number;
  totalPages: number;
  onPage: (next: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
      <span>
        {total === 0 ? "0 drafts" : `Showing ${start}-${end} of ${counted(total, "draft")}`}
      </span>
      {totalPages > 1 ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            className={`${buttonClass.secondary} px-2.5 py-1 text-xs`}
          >
            Previous
          </button>
          <span className="font-semibold text-navy">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPage(page + 1)}
            className={`${buttonClass.secondary} px-2.5 py-1 text-xs`}
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}

function CompactDraftRow({
  draft,
  posts,
  scheduling,
  expanded,
  startEditing,
  onToggle,
  onEdit,
}: {
  draft: AgentRunDraft;
  posts: Post[];
  scheduling: Scheduling;
  expanded: boolean;
  startEditing: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const isGraphic = draft.postType === "graphic";
  const thumb = isGraphic && draft.mediaId ? graphicOf(draft) : null;
  const heading = draft.title?.trim() || draft.bodyText.split(/\r?\n/)[0]?.trim() || postTypeWords(draft.postType);
  const excerpt = draft.bodyText.replace(/\s+/g, " ").trim();
  const copied = isCopiedOutDraft(draft);
  const canEdit = listEditRefusal(draft, posts) === null;

  return (
    <div id={`draft-${draft.id}`} className="scroll-mt-20">
      <div className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50/70">
        {isGraphic ? (
          thumb && !imageFailed ? (
            <div onErrorCapture={() => setImageFailed(true)} className="shrink-0">
              <Image
                src={thumb}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                unoptimized
                className="size-12 rounded-md border border-line object-cover"
              />
            </div>
          ) : (
            <div className="flex size-12 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50 text-[10px] font-semibold text-soft">
              No image
            </div>
          )
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{platformWords(draft.platform)}</Badge>
            <span className="text-xs font-semibold text-soft">{postTypeWords(draft.postType)}</span>
            {draft.plannedFor ? <span className="text-xs text-soft">· {draft.plannedFor}</span> : null}
            {draft.awaitingYouTubeUrl ? <Badge tone="warn">Awaiting YouTube URL</Badge> : null}
            {copied ? <Badge tone="neutral">Copied out</Badge> : null}
            {posts.map((post) => (
              <Badge key={post.id} tone={STATUS_TONE[post.status] ?? "neutral"}>
                {postStatusWords(post.status)}
              </Badge>
            ))}
          </div>
          <p className="mt-0.5 truncate text-sm font-semibold text-navy">{heading}</p>
          <p className="truncate text-xs text-soft">{excerpt}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden text-xs text-soft md:inline">
            <Time value={draft.createdAt} />
          </span>
          {canEdit && !expanded ? (
            <button
              type="button"
              onClick={onEdit}
              className={`${buttonClass.secondary} px-3 py-1.5 text-xs`}
            >
              Edit
            </button>
          ) : null}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={onToggle}
            className={`${buttonClass.secondary} px-3 py-1.5 text-xs`}
          >
            {expanded ? "Hide" : copied ? "Open" : "Schedule / Details"}
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="border-t border-slate-100 bg-slate-50/50 p-3.5">
          <DraftCard key={`${draft.id}-${startEditing ? "edit" : "view"}`} draft={draft} posts={posts} scheduling={scheduling} initialEditing={startEditing} />
        </div>
      ) : null}
    </div>
  );
}
