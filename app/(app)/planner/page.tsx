import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DraftCard, OrphanPost } from "@/app/(app)/planner/DraftCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PlannerCalendar } from "@/components/planner/PlannerCalendar";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, buttonClass, counted } from "@/components/ui";
import type { Outcome } from "@/lib/api-error";
import type { AccountsView, Post } from "@/lib/geekapi/publishing/types";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { POST_STATUSES } from "@/lib/words";

export const metadata: Metadata = { title: "Planner" };

/** GeekAPI's largest page of posts and drafts; a full page means older ones may be missing. */
const PAGE = 200;

/**
 * The planner: the month calendar of every post (drawing 3-planner.png), or with ?view=list every draft a run wrote with the posts
 * scheduled from it, where a draft is scheduled, copied out or deleted.
 */
export default function Planner({ searchParams }: PageProps<"/planner">) {
  return (
    <Suspense fallback={<div className="p-6"><Skeleton lines={6} /></div>}>
      <PlannerBody searchParams={searchParams} />
    </Suspense>
  );
}

async function PlannerBody({ searchParams }: { searchParams: PageProps<"/planner">["searchParams"] }) {
  const view = (await searchParams).view === "list" ? "list" : "calendar";
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <PageFrame title="Planner">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </PageFrame>
    );
  }
  const [drafts, posts, accounts] = await Promise.all([
    outcome(() => renderApi.drafts(PAGE)),
    outcome(() => renderApi.posts(PAGE)),
    outcome(() => renderApi.accounts()),
  ]);

  if (view === "calendar") {
    if (!posts.ok) {
      return (
        <PageFrame title="Planner">
          <ReadFailed what="Your posts" error={posts.error} />
        </PageFrame>
      );
    }
    const runOfDraft: Record<string, string | null> = {};
    if (drafts.ok) for (const draft of drafts.value) runOfDraft[draft.id] = draft.runId;
    return (
      <>
        <h1 className="sr-only">Planner</h1>
        <LiveRefresh events={["DraftUpdated", "DraftRemoved", "PostUpdated", "PostRemoved"]} />
        {!drafts.ok ? (
          <div className="px-4 pt-4 sm:px-6">
            <ReadFailed what="Your drafts, which name each post's run," error={drafts.error} />
          </div>
        ) : null}
        <PlannerCalendar
          posts={posts.value}
          accounts={accounts.ok ? accounts.value.accounts : null}
          accountsProblem={accounts.ok ? null : `Your accounts could not be read: ${accounts.error.message}`}
          runOfDraft={runOfDraft}
          capped={posts.value.length === PAGE}
        />
      </>
    );
  }

  return (
    <PageFrame
      title="Planner"
      intro="A run's drafts land here once every piece has passed. Schedule a post, a carousel or a Short through one or more of your connected accounts; an article or a script is copied out. Unscheduling deletes the post and keeps the draft."
      actions={
        <>
          <Link href="/planner" className={buttonClass.onNavy}>
            Calendar
          </Link>
          <span className={`${buttonClass.primary} pointer-events-none`} aria-current="page">
            List
          </span>
        </>
      }
    >
      <Board drafts={drafts} posts={posts} accounts={accounts} />
    </PageFrame>
  );
}

function Board({
  drafts,
  posts,
  accounts,
}: {
  drafts: Outcome<AgentRunDraft[]>;
  posts: Outcome<Post[]>;
  accounts: Outcome<AccountsView>;
}) {
  if (!drafts.ok) return <ReadFailed what="Your drafts" error={drafts.error} />;
  if (!posts.ok) return <ReadFailed what="Your posts" error={posts.error} />;
  const scheduling: Scheduling = accounts.ok
    ? { ok: true, accounts: accounts.value.accounts }
    : { ok: false, reason: `Scheduling is not available: ${accounts.error.message}` };

  // A post names the draft it was copied from; one whose draft was deleted (or is past the newest 200) is listed on its own.
  const listed = new Set(drafts.value.map((draft) => draft.id));
  const byDraft = new Map<string, Post[]>();
  const orphans: Post[] = [];
  for (const post of posts.value) {
    if (post.draftId && listed.has(post.draftId)) byDraft.set(post.draftId, [...(byDraft.get(post.draftId) ?? []), post]);
    else orphans.push(post);
  }

  const known = new Set<string>(POST_STATUSES);
  const unknown = posts.value.filter((post) => !known.has(post.status));
  const count = (status: string) => posts.value.filter((post) => post.status === status).length;

  return (
    <>
      <LiveRefresh events={["DraftUpdated", "DraftRemoved", "PostUpdated", "PostRemoved"]} />
      {!accounts.ok && accounts.error.code !== "not_configured" ? <ReadFailed what="Your accounts" error={accounts.error} /> : null}
      {drafts.value.length === 0 ? <Notice tone="info">No drafts yet. A run&apos;s drafts appear here when it completes.</Notice> : null}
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
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {drafts.value.map((draft) => (
          <DraftCard key={draft.id} draft={draft} posts={byDraft.get(draft.id) ?? []} scheduling={scheduling} />
        ))}
      </div>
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
