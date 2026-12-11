import type { Metadata } from "next";
import { Suspense } from "react";
import { generateIdeasNowAction, promoteIdeaAction, updateIdeaStatusAction } from "@/app/(app)/ideas/actions";
import { IdeaQueueWithRouter } from "@/components/ideas/IdeaQueueClient";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Idea Queue" };

export default function IdeasPage() {
  return (
    <PageFrame
      title="Idea Queue"
      intro="Evidence-backed content ideas clustered from competitor crawl diffs and anonymized inbox intent signals, validated against 30-day deduplication and Brand Brain guardrails."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <IdeasBody />
      </Suspense>
      <LiveRefresh events={["IdeasUpdated"]} />
    </PageFrame>
  );
}

async function IdeasBody() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [ideasRes, digestsRes] = await Promise.all([
    outcome(() => renderApi.ideas("all", 150)),
    outcome(() => renderApi.ideaDigests(10)),
  ]);

  if (!ideasRes.ok) return <ReadFailed what="Your content ideas" error={ideasRes.error} />;
  if (!digestsRes.ok) return <ReadFailed what="Your listening digests" error={digestsRes.error} />;

  return (
    <IdeaQueueWithRouter
      ideas={ideasRes.value}
      digests={digestsRes.value}
      role={workspace.value.role ?? "owner"}
      actions={{
        onGenerateNow: generateIdeasNowAction,
        onPromote: promoteIdeaAction,
        onUpdateStatus: updateIdeaStatusAction,
      }}
    />
  );
}
