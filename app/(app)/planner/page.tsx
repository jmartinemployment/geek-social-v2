import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  addDraftComment,
  approveDays,
  approveDraft,
  createClientReviewLink,
  deleteCalendarDraft,
  deleteCalendarPost,
  editCarouselDraft,
  editDraftWords,
  loadDraftComments,
  requestDraftChanges,
  rescheduleDraft,
  resolveDraftComment,
  submitDraftForReview,
} from "@/app/(app)/planner/actions";
import { OrphanPost } from "@/app/(app)/planner/DraftCard";
import { PlannerListBoard } from "@/app/(app)/planner/PlannerListBoard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { LiveRefresh } from "@/components/LiveRefresh";
import { BulkImportButton } from "@/components/planner/BulkImportDialog";
import { NewPostButton } from "@/components/planner/NewPostDialog";
import { PlannerCalendar } from "@/components/planner/PlannerCalendar";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, buttonClass, counted } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import type { AccountsView, Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { copiedOut } from "@/lib/accounts";
import { DEFAULT_DAILY_PLAN } from "@/lib/draft-moves";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { calendarViewOf } from "@/lib/week";
import { POST_STATUSES } from "@/lib/words";

export const metadata: Metadata = { title: "Calendar" };

/** GeekAPI's largest page of posts and drafts; a full page means older ones may be missing. */
const PAGE = 200;

/**
 * The planner: the calendar of every post and every daily and campaign draft, by the week in half hours on New York's clock (the
 * default) or with ?view=month by the month, where a draft is edited, moved and approved (drawing 3-planner.png); or with ?view=list
 * every draft with the posts scheduled from it, where a draft is scheduled, copied out or deleted.
 */
export default function Planner({ searchParams }: PageProps<"/planner">) {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton lines={6} /></div>}>
      <PlannerBody searchParams={searchParams} />
    </Suspense>
  );
}

/** The drafts a run copies out rather than posts: its article, its scripts, and its ads (a graphic on Meta ads or Google ads). */
const isCopiedOut = (draft: AgentRunDraft) => draft.postType === "article" || draft.postType === "short_script" || copiedOut(draft.platform) !== null;

async function PlannerBody({ searchParams }: { searchParams: PageProps<"/planner">["searchParams"] }) {
  const query = await searchParams;
  const view = query.view === "list" ? "list" : "calendar";
  // A run's footer opens the list at its copy-out drafts: Copy the ads and the script.
  const copyRun = view === "list" && typeof query.copy === "string" && query.copy ? query.copy : null;
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="Calendar">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }
  const [drafts, posts, accounts, plans, media] = await Promise.all([
    outcome(() => renderApi.drafts(PAGE)),
    outcome(() => renderApi.posts(PAGE)),
    outcome(() => renderApi.accounts()),
    // The calendar moves a daily draft at its plan's hour, which only the plan says; the list does not need it.
    view === "calendar" ? outcome(() => renderApi.dailyPlans()) : null,
    outcome(() => renderApi.media()),
  ]);
  const mediaFiles = media.ok ? media.value.media : [];

  if (view === "calendar") {
    if (!posts.ok) {
      return (
        <PageFrame title="Calendar">
          <ReadFailed what="Your posts" error={posts.error} />
        </PageFrame>
      );
    }
    const runOfDraft: Record<string, string | null> = {};
    if (drafts.ok) for (const draft of drafts.value) runOfDraft[draft.id] = draft.runId;
    return (
      <>
        <h1 className="sr-only">Calendar</h1>
        <LiveRefresh events={["DraftUpdated", "DraftRemoved", "PostUpdated", "PostRemoved", "ProjectUpdated"]} />
        {!drafts.ok ? (
          <div className="px-4 pt-4 sm:px-6">
            <ReadFailed what="Your drafts, which name each post's run and hold the daily drafts to approve," error={drafts.error} />
          </div>
        ) : null}
        <PlannerCalendar
          posts={posts.value}
          drafts={drafts.ok ? drafts.value : []}
          accounts={accounts.ok ? accounts.value.accounts : null}
          accountsProblem={accounts.ok ? null : `Your accounts could not be read: ${accounts.error.message}`}
          mediaFiles={mediaFiles}
          runOfDraft={runOfDraft}
          capped={posts.value.length === PAGE}
          draftsCapped={drafts.ok && drafts.value.length === PAGE}
          approve={approveDraft}
          approveDays={approveDays}
          reschedule={rescheduleDraft}
          editWords={editDraftWords}
          editCarousel={editCarouselDraft}
          submitForReview={submitDraftForReview}
          requestChanges={requestDraftChanges}
          loadComments={loadDraftComments}
          addComment={addDraftComment}
          resolveComment={resolveDraftComment}
          createReviewLink={createClientReviewLink}
          deleteDraft={deleteCalendarDraft}
          deletePost={deleteCalendarPost}
          role={workspace.value.role ?? "owner"}
          dailyPlan={plans?.ok ? (plans.value[0] ?? DEFAULT_DAILY_PLAN) : null}
          initialView={calendarViewOf(query.view)}
        />
      </>
    );
  }

  return (
    <PageFrame
      title="Calendar"
      intro="A run's drafts land here once every piece has passed. Schedule a text post, an ad, a carousel or a Short through one or more of your connected accounts; an article, a script and a paid ad are copied out. Unscheduling deletes the post and keeps the draft."
      actions={
        <>
          <Link href="/planner" className={buttonClass.onNavy}>
            Calendar
          </Link>
          <span className={`${buttonClass.primary} pointer-events-none`} aria-current="page">
            List
          </span>
          <BulkImportButton accounts={accounts.ok ? accounts.value.accounts : null} className={buttonClass.onNavy} />
          <NewPostButton
            accounts={accounts.ok ? accounts.value.accounts : null}
            mediaFiles={mediaFiles}
            className={buttonClass.primary}
            label="New post"
          />
        </>
      }
    >
      {copyRun ? (
        <Notice tone="info">
          This run&apos;s pieces to copy out: its article, its scripts and its ads.{" "}
          <Link href="/planner?view=list" className="font-semibold underline">
            Every draft
          </Link>
        </Notice>
      ) : null}
      {copyRun ? (
        <Board
          {...copyOutOf(copyRun, drafts, posts)}
          accounts={accounts}
          empty="This run has no draft to copy out in the planner: each was deleted, or is older than your newest 200."
        />
      ) : (
        <Board drafts={drafts} posts={posts} accounts={accounts} empty="No drafts yet. A run's drafts appear here when it completes." />
      )}
    </PageFrame>
  );
}

/** One run's copy-out drafts, and the posts of those drafts (none: none of them is ever scheduled). */
function copyOutOf(runId: string, drafts: Outcome<AgentRunDraft[]>, posts: Outcome<Post[]>): { drafts: Outcome<AgentRunDraft[]>; posts: Outcome<Post[]> } {
  if (!drafts.ok) return { drafts, posts };
  const chosen = drafts.value.filter((draft) => draft.runId === runId && isCopiedOut(draft));
  const ids = new Set(chosen.map((draft) => draft.id));
  return { drafts: { ok: true, value: chosen }, posts: posts.ok ? { ok: true, value: posts.value.filter((post) => post.draftId !== null && ids.has(post.draftId)) } : posts };
}

function Board({
  drafts,
  posts,
  accounts,
  empty,
}: {
  drafts: Outcome<AgentRunDraft[]>;
  posts: Outcome<Post[]>;
  accounts: Outcome<AccountsView>;
  /** What the board says when it lists no draft. */
  empty: string;
}) {
  if (!drafts.ok) return <ReadFailed what="Your drafts" error={drafts.error} />;
  if (!posts.ok) return <ReadFailed what="Your posts" error={posts.error} />;
  const scheduling: Scheduling = accounts.ok
    ? { ok: true, accounts: accounts.value.accounts }
    : { ok: false, reason: `Scheduling is not available: ${accounts.error.message}` };

  // A post names the draft it was copied from; one whose draft was deleted (or is past the newest 200) is listed on its own.
  const listed = new Set(drafts.value.map((draft) => draft.id));
  const byDraft: Record<string, Post[]> = {};
  const orphans: Post[] = [];
  for (const post of posts.value) {
    if (post.draftId && listed.has(post.draftId)) byDraft[post.draftId] = [...(byDraft[post.draftId] ?? []), post];
    else orphans.push(post);
  }

  const known = new Set<string>(POST_STATUSES);
  const unknown = posts.value.filter((post) => !known.has(post.status));
  const count = (status: string) => posts.value.filter((post) => post.status === status).length;

  return (
    <>
      <LiveRefresh events={["DraftUpdated", "DraftRemoved", "PostUpdated", "PostRemoved", "ProjectUpdated"]} />
      {!accounts.ok && accounts.error.code !== "not_configured" ? <ReadFailed what="Your accounts" error={accounts.error} /> : null}
      {drafts.value.length > 0 ? (
        <p className="text-sm text-soft">
          {counted(drafts.value.length, "draft")}. Posts: {count("scheduled")} scheduled, {count("publishing")} being sent,{" "}
          {count("published")} published, {count("failed")} failed{count("not_sent") > 0 ? `, ${count("not_sent")} not sent (demo account)` : ""}.
        </p>
      ) : null}
      {unknown.length > 0 ? (
        <Notice tone="warn">
          {unknown.length === 1 ? "1 post has" : `${unknown.length} posts have`} a status this app does not know (
          {[...new Set(unknown.map((post) => post.status))].join(", ")}). It is shown as it is.
        </Notice>
      ) : null}
      <PlannerListBoard drafts={drafts.value} postsByDraft={byDraft} scheduling={scheduling} empty={empty} />
      {orphans.length > 0 ? (
        <Panel title="Posts whose draft is not listed">
          <p className="mb-4 text-sm text-soft">
            Their draft was deleted, or is older than the newest 200. Each post keeps the words it was scheduled with.
          </p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {orphans.map((post) => (
              <OrphanPost key={post.id} post={post} scheduling={scheduling} />
            ))}
          </div>
        </Panel>
      ) : null}
    </>
  );
}
