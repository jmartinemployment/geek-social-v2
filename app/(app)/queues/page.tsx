import type { Metadata } from "next";
import { Suspense } from "react";
import {
  advanceSmartQueueAction,
  createSmartQueueAction,
  deleteSmartQueueAction,
  enqueueSmartQueueItemAction,
  removeSmartQueueItemAction,
  replaceSmartQueueSlotsAction,
  setSmartQueuePausedAction,
  updateSmartQueueAction,
} from "@/app/(app)/queues/actions";
import { LiveRefresh } from "@/components/LiveRefresh";
import { SmartQueuesClient } from "@/components/queues/SmartQueuesClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Smart Queues" };

export default function SmartQueuesPage() {
  return (
    <PageFrame
      title="Smart Queues"
      intro="Recurring weekly posting slots and human-gated evergreen recycling across your connected social accounts."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <SmartQueuesBody />
      </Suspense>
      <LiveRefresh events={["SmartQueueUpdated", "PostUpdated", "DraftUpdated"]} />
    </PageFrame>
  );
}

async function SmartQueuesBody() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [queuesRes, accountsRes, draftsRes] = await Promise.all([
    outcome(() => renderApi.smartQueues()),
    outcome(() => renderApi.accounts()),
    outcome(() => renderApi.drafts(100)),
  ]);

  if (!queuesRes.ok) return <ReadFailed what="Your smart queues" error={queuesRes.error} />;
  if (!accountsRes.ok) return <ReadFailed what="Your connected accounts" error={accountsRes.error} />;
  if (!draftsRes.ok) return <ReadFailed what="Your drafts" error={draftsRes.error} />;

  const draftOptions = draftsRes.value.map((d) => ({
    id: d.id,
    title: d.title,
    platform: d.platform,
    postType: d.postType,
    reviewState: d.reviewState ?? null,
  }));

  return (
    <SmartQueuesClient
      queues={queuesRes.value}
      accounts={accountsRes.value.accounts}
      drafts={draftOptions}
      role={workspace.value.role ?? "owner"}
      actions={{
        onCreateQueue: createSmartQueueAction,
        onUpdateQueue: updateSmartQueueAction,
        onSetPaused: setSmartQueuePausedAction,
        onDeleteQueue: deleteSmartQueueAction,
        onReplaceSlots: replaceSmartQueueSlotsAction,
        onEnqueueItem: enqueueSmartQueueItemAction,
        onRemoveItem: removeSmartQueueItemAction,
        onAdvanceQueue: advanceSmartQueueAction,
      }}
    />
  );
}
