import type { Metadata } from "next";
import { Suspense } from "react";
import {
  acquireInboxLockAction,
  assignInboxThreadAction,
  createInboxSavedReplyAction,
  deleteInboxSavedReplyAction,
  releaseInboxLockAction,
  resyncInboxAccountAction,
  sendInboxReplyAction,
  updateInboxThreadStatusAction,
} from "@/app/(app)/inbox/actions";
import { InboxWorkspaceClient } from "@/components/inbox/InboxWorkspaceClient";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { verifySession } from "@/lib/dal";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Inbox" };

export default function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <PageFrame
      title="Social Inbox"
      intro="Unified comments across Facebook, Instagram, LinkedIn Pages, and YouTube with team assignments, 120-second collision locks, SLA tracking, and human-approved replies."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <InboxBody searchParams={searchParams} />
      </Suspense>
      <LiveRefresh events={["InboxThreadUpdated", "InboxLockChanged", "InboxSlaBreached", "AccountUpdated"]} />
    </PageFrame>
  );
}

async function InboxBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, workspace, params] = await Promise.all([verifySession(), requireWorkspace(), searchParams]);
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [threadsRes, accountsRes, membersRes, savedRepliesRes] = await Promise.all([
    outcome(() => renderApi.inboxThreads({}, 100)),
    outcome(() => renderApi.accounts()),
    outcome(() => renderApi.members()),
    outcome(() => renderApi.inboxSavedReplies()),
  ]);

  if (!threadsRes.ok) return <ReadFailed what="Your inbox threads" error={threadsRes.error} />;
  if (!accountsRes.ok) return <ReadFailed what="Your connected accounts" error={accountsRes.error} />;
  if (!membersRes.ok) return <ReadFailed what="Your workspace team" error={membersRes.error} />;
  if (!savedRepliesRes.ok) return <ReadFailed what="Your saved replies" error={savedRepliesRes.error} />;

  const rawThread = Array.isArray(params.thread) ? params.thread[0] : params.thread;
  const selectedId =
    rawThread && threadsRes.value.some((t) => t.id === rawThread)
      ? rawThread
      : (threadsRes.value[0]?.id ?? null);

  let selectedDetail = null;
  if (selectedId) {
    const detailRes = await outcome(() => renderApi.inboxThreadDetail(selectedId));
    if (detailRes.ok) selectedDetail = detailRes.value;
  }

  return (
    <InboxWorkspaceClient
      currentUserId={session.userId}
      threads={threadsRes.value}
      selectedDetail={selectedDetail}
      accounts={accountsRes.value.accounts}
      members={membersRes.value}
      savedReplies={savedRepliesRes.value}
      actions={{
        onAssign: assignInboxThreadAction,
        onUpdateStatus: updateInboxThreadStatusAction,
        onAcquireLock: acquireInboxLockAction,
        onReleaseLock: releaseInboxLockAction,
        onSendReply: sendInboxReplyAction,
        onResyncAccount: resyncInboxAccountAction,
        onCreateSavedReply: createInboxSavedReplyAction,
        onDeleteSavedReply: deleteInboxSavedReplyAction,
      }}
    />
  );
}
