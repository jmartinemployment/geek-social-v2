import type { Metadata } from "next";
import { Suspense } from "react";
import { PostCard } from "@/app/(app)/planner/PostCard";
import type { Scheduling } from "@/app/(app)/planner/ScheduleControls";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Notice, PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireTenant } from "@/lib/repurposing/server";
import type { HeldPost } from "@/lib/repurposing/types";
import { HELD_POST_STATUSES, heldPostStatusWords } from "@/lib/words";

export const metadata: Metadata = { title: "Planner" };

/** Every draft a run left, in a column for each status a post moves through. */
export default function Planner() {
  return (
    <PageFrame
      title="Planner"
      intro="A run's drafts land here once every piece has passed. Schedule a post, a carousel or a Short through one of your connected accounts; an article or a script is copied out."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <Board />
      </Suspense>
    </PageFrame>
  );
}

async function Board() {
  const tenant = await requireTenant();
  if (!tenant.ok) return <ReadFailed what="Your workspace" error={tenant.error} />;
  const [posts, accounts] = await Promise.all([outcome(() => renderApi.heldPosts()), outcome(() => renderApi.accounts())]);
  if (!posts.ok) return <ReadFailed what="Your drafts" error={posts.error} />;
  const scheduling: Scheduling = accounts.ok
    ? { ok: true, accounts: accounts.value.accounts }
    : { ok: false, reason: `Scheduling is not available: ${accounts.error.message}` };

  const known = new Set<string>(HELD_POST_STATUSES);
  const unknown = posts.value.filter((post) => !known.has(post.status));
  const columns = HELD_POST_STATUSES.map((status) => ({ status, posts: posts.value.filter((post) => post.status === status) }));

  return (
    <>
      <LiveRefresh events={["PostUpdated", "PostRemoved"]} />
      {!accounts.ok && accounts.error.code !== "not_configured" ? <ReadFailed what="Your accounts" error={accounts.error} /> : null}
      {posts.value.length === 0 ? <Notice tone="info">No drafts yet. A run&apos;s drafts appear here when it completes.</Notice> : null}
      {unknown.length > 0 ? (
        <Notice tone="warn">
          {unknown.length === 1 ? "1 post has" : `${unknown.length} posts have`} a status this app does not know (
          {[...new Set(unknown.map((post) => post.status))].join(", ")}). They are shown last.
        </Notice>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {columns.map((column) => (
          <Column key={column.status} title={heldPostStatusWords(column.status)} posts={column.posts} scheduling={scheduling} />
        ))}
      </div>
      {unknown.length > 0 ? <Column title="Unrecognised status" posts={unknown} scheduling={scheduling} /> : null}
    </>
  );
}

function Column({ title, posts, scheduling }: { title: string; posts: HeldPost[]; scheduling: Scheduling }) {
  return (
    <section className="space-y-3 rounded-lg bg-muted p-3">
      <h2 className="flex items-center justify-between text-sm font-semibold text-brand-maastricht-blue">
        {title}
        <span className="font-mono text-xs text-muted-foreground">{posts.length}</span>
      </h2>
      {posts.map((post) => (
        <PostCard key={post.id} post={post} scheduling={scheduling} />
      ))}
    </section>
  );
}
