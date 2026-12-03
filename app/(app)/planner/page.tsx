import type { Metadata } from "next";
import { Suspense } from "react";
import { DraftCard, OrphanPost } from "@/app/(app)/planner/DraftCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, counted } from "@/components/ui";
import type { Post } from "@/lib/geekapi/publishing/types";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { POST_STATUSES } from "@/lib/words";

export const metadata: Metadata = { title: "Planner" };

/** Every draft a run wrote, each with the posts scheduled from it. */
export default function Planner() {
  return (
    <PageFrame
      title="Planner"
      intro="A run's drafts land here once every piece has passed. Schedule a post, a carousel or a Short through one or more of your connected accounts; an article or a script is copied out. Unscheduling deletes the post and keeps the draft."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <Board />
      </Suspense>
    </PageFrame>
  );
}

async function Board() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const [drafts, posts, accounts] = await Promise.all([
    outcome(() => renderApi.drafts()),
    outcome(() => renderApi.posts()),
    outcome(() => renderApi.accounts()),
  ]);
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
        <p className="text-sm text-muted-foreground">
          {counted(drafts.value.length, "draft")}. Posts: {count("scheduled")} scheduled, {count("publishing")} being sent,{" "}
          {count("published")} published, {count("failed")} failed.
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
          <p className="mb-4 text-sm text-muted-foreground">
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
