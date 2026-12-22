import "@/test/dom";
import assert from "node:assert/strict";
import { createElement } from "react";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InboxWorkspaceClient, type InboxActions } from "@/components/inbox/InboxWorkspaceClient";
import {
  inboxResyncAnswerSchema,
  inboxSavedReplySchema,
  inboxThreadDetailSchema,
  inboxThreadSchema,
  isLockedByOtherTeammate,
  type InboxSavedReply,
  type InboxThread,
  type InboxThreadDetail,
} from "@/lib/geekapi/publishing/inbox-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { WorkspaceMember } from "@/lib/geekapi/team-types";
import { HUBS, HUB_MESSAGES } from "@/lib/live-protocol";

afterEach(cleanup);

const ME = "11111111-8888-4000-8000-000000000001";
const TEAMMATE = "22222222-8888-4000-8000-000000000002";

const THREAD_OPEN: InboxThread = {
  id: "thread-fb-1",
  workspaceId: "ws-1",
  accountId: "acc-fb-1",
  platform: "facebook",
  externalThreadId: "fb_c_1",
  postId: null,
  externalPostId: "fb_post_1",
  status: "open",
  assignedToUserId: ME,
  slaDueAt: "2099-01-01T18:00:00Z",
  slaBreachedAt: null,
  lockedByUserId: null,
  lockedUntil: null,
  lastMessageAt: "2026-12-11T15:00:00Z",
  createdAt: "2026-12-11T15:00:00Z",
  updatedAt: "2026-12-11T15:00:00Z",
  accountDisplayName: "Geek @ Your Spot Page",
  latestSnippet: "Do you handle Microsoft 365 migrations?",
  latestAuthorName: "Alice Owner",
  messageCount: 2,
  channelType: "comment",
  participantExternalId: null,
  participantDisplayName: null,
  messagingWindowExpiresAt: null,
  lastInboundAt: null,
  unreadCount: 0,
};

const THREAD_BREACHED_LOCKED: InboxThread = {
  ...THREAD_OPEN,
  id: "thread-li-2",
  accountId: "acc-li-1",
  platform: "linkedin_organization",
  externalThreadId: "urn:li:comment:2",
  status: "pending_review",
  assignedToUserId: TEAMMATE,
  slaDueAt: "2026-12-11T10:00:00Z",
  slaBreachedAt: "2026-12-11T10:05:00Z",
  lockedByUserId: TEAMMATE,
  lockedUntil: "2099-01-01T20:00:00Z",
  accountDisplayName: "Geek @ Your Spot LinkedIn",
  latestSnippet: null,
  latestAuthorName: null,
};

const DETAIL_OPEN: InboxThreadDetail = {
  thread: THREAD_OPEN,
  messages: [
    {
      id: "msg-1",
      workspaceId: "ws-1",
      threadId: THREAD_OPEN.id,
      externalMessageId: "fb_c_1",
      direction: "inbound",
      authorExternalId: "u_1",
      authorDisplayName: "Alice Owner",
      authorHeadline: null,
      bodyText: "Do you handle Microsoft 365 migrations?",
      sentByUserId: null,
      createdAtPlatform: "2026-12-11T15:00:00Z",
      textExpiresAt: "2027-01-10T15:00:00Z",
      authorExpiresAt: "2027-01-10T15:00:00Z",
      createdAt: "2026-12-11T15:00:00Z",
      messageKind: "text",
      attachmentsJson: "[]",
      deliveryStatus: null,
      readAt: null,
    },
    {
      id: "msg-2",
      workspaceId: "ws-1",
      threadId: THREAD_OPEN.id,
      externalMessageId: "fb_c_expired",
      direction: "inbound",
      authorExternalId: "u_2",
      authorDisplayName: null,
      authorHeadline: null,
      bodyText: null,
      sentByUserId: null,
      createdAtPlatform: "2026-12-09T10:00:00Z",
      textExpiresAt: "2026-12-11T10:00:00Z",
      authorExpiresAt: "2026-12-10T10:00:00Z",
      createdAt: "2026-12-09T10:00:00Z",
      messageKind: "text",
      attachmentsJson: "[]",
      deliveryStatus: null,
      readAt: null,
    },
  ],
  auditEvents: [],
};

const ACCOUNTS: SocialAccount[] = [
  {
    id: "acc-fb-1",
    workspaceId: "ws-1",
    platform: "facebook",
    platformAccountId: "page_1",
    displayName: "Geek @ Your Spot Page",
    canRenew: false,
    accessExpiresAt: null,
    refreshExpiresAt: null,
    status: "connected",
    statusReason: null,
    connectedAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    demo: false,
  },
  {
    id: "acc-li-member",
    workspaceId: "ws-1",
    platform: "linkedin_member",
    platformAccountId: "urn:li:person:1",
    displayName: "Personal Profile",
    canRenew: false,
    accessExpiresAt: null,
    refreshExpiresAt: null,
    status: "connected",
    statusReason: null,
    connectedAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    demo: false,
  },
];

const MEMBERS: WorkspaceMember[] = [
  { id: "m1", workspaceId: "ws-1", userId: ME, role: "owner", invitedByUserId: ME, createdAt: "2026-12-01T00:00:00Z" },
  { id: "m2", workspaceId: "ws-1", userId: TEAMMATE, role: "editor", invitedByUserId: ME, createdAt: "2026-12-01T00:00:00Z" },
];

const SAVED_REPLIES: InboxSavedReply[] = [
  {
    id: "sr-1",
    workspaceId: "ws-1",
    title: "Support hours",
    bodyText: "Thanks for reaching out. Our team is available Monday through Friday, 8 AM to 6 PM.",
    createdByUserId: ME,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
];

function noopActions(overrides: Partial<InboxActions> = {}): InboxActions {
  return {
    onAssign: async () => ({ ok: true, message: "Assigned." }),
    onUpdateStatus: async () => ({ ok: true, message: "Updated." }),
    onAcquireLock: async () => ({ ok: true, message: "Locked." }),
    onReleaseLock: async () => ({ ok: true, message: "Unlocked." }),
    onSendReply: async () => ({ ok: true, message: "Reply dispatched and recorded." }),
    onResyncAccount: async () => ({ ok: true, message: "Resynced 3 comment(s)." }),
    onCreateSavedReply: async () => ({ ok: true, message: "Saved reply added." }),
    onDeleteSavedReply: async () => ({ ok: true, message: "Saved reply removed." }),
    ...overrides,
  };
}

test("inbox Zod contracts validate threads, details, saved replies, and resync answers fail-closed", () => {
  assert.deepEqual(inboxThreadSchema.parse(THREAD_OPEN), THREAD_OPEN);
  assert.deepEqual(inboxThreadDetailSchema.parse(DETAIL_OPEN), DETAIL_OPEN);
  assert.deepEqual(inboxSavedReplySchema.parse(SAVED_REPLIES[0]), SAVED_REPLIES[0]);
  assert.equal(
    inboxResyncAnswerSchema.parse({
      accountId: "acc-fb-1",
      platform: "facebook",
      messagesScanned: 4,
      messagesInserted: 2,
      threadsTouched: 2,
    }).messagesInserted,
    2,
  );

  assert.throws(() => inboxThreadSchema.parse({ ...THREAD_OPEN, platform: "linkedin_member" }));
  assert.throws(() => inboxThreadSchema.parse({ ...THREAD_OPEN, status: "unknown" }));
  assert.equal(isLockedByOtherTeammate(THREAD_BREACHED_LOCKED, ME), true);
  assert.equal(isLockedByOtherTeammate(THREAD_BREACHED_LOCKED, TEAMMATE), false);
});

test("publishing live hub forwards InboxThreadUpdated, InboxLockChanged, and InboxSlaBreached", () => {
  const pub = HUBS.publishing as readonly string[];
  assert.ok(pub.includes("InboxThreadUpdated"));
  assert.ok(pub.includes("InboxLockChanged"));
  assert.ok(pub.includes("InboxSlaBreached"));
  assert.ok((HUB_MESSAGES as readonly string[]).includes("InboxSlaBreached"));
});

test("InboxWorkspaceClient filters threads, shows retention purge notices, validates copyHints, inserts saved replies, and dispatches replies", async () => {
  const sent: Array<{ threadId: string; bodyText: string }> = [];
  const resynced: string[] = [];

  render(
    createElement(InboxWorkspaceClient, {
      currentUserId: ME,
      threads: [THREAD_OPEN, THREAD_BREACHED_LOCKED],
      selectedDetail: DETAIL_OPEN,
      accounts: ACCOUNTS,
      members: MEMBERS,
      savedReplies: SAVED_REPLIES,
      actions: noopActions({
        onSendReply: async (threadId, bodyText) => {
          sent.push({ threadId, bodyText });
          return { ok: true, message: "Reply dispatched and recorded." };
        },
        onResyncAccount: async (accountId) => {
          resynced.push(accountId);
          return { ok: true, message: "Resynced 3 comment(s)." };
        },
      }),
    }),
  );

  // Retention-purged text & author notices render explicitly
  assert.ok(screen.getByText(/Author profile purged per platform retention rules/i));
  assert.ok(screen.getByText(/Comment text expired and was purged per platform retention rules/i));

  // SLA breached filter narrows queue to breached thread only (from 2 threads to 1 thread)
  assert.ok(screen.getByText("Threads (2 threads)"));
  fireEvent.click(screen.getByLabelText("SLA breached only"));
  assert.ok(screen.getByText("Threads (1 thread)"));
  assert.ok(screen.getByText("SLA breached"));
  fireEvent.click(screen.getByLabelText("SLA breached only"));
  assert.ok(screen.getByText("Threads (2 threads)"));

  // Resync button triggers on-demand resync
  fireEvent.click(screen.getByRole("button", { name: /Resync Facebook: Geek @ Your Spot Page/i }));
  await waitFor(() => {
    assert.deepEqual(resynced, ["acc-fb-1"]);
    assert.ok(screen.getByText("Resynced 3 comment(s)."));
  });

  // Live copyHints blocks banned dash in reply composer before submit
  const composer = screen.getByLabelText("Human-approved reply");
  const sendBtn = screen.getByRole("button", { name: "Send reply" }) as HTMLButtonElement;
  fireEvent.change(composer, { target: { value: "Hello -- we can help." } });
  assert.ok(screen.getByText(/hyphen as a dash/i));
  assert.equal(sendBtn.disabled, true);

  // Clear and insert Saved Reply -> enables Send reply and dispatches
  fireEvent.change(composer, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Insert: Support hours" }));
  assert.equal(sendBtn.disabled, false);

  fireEvent.click(sendBtn);
  await waitFor(() => assert.equal(sent.length, 1));
  assert.equal(sent[0].threadId, THREAD_OPEN.id);
  assert.match(sent[0].bodyText, /Monday through Friday/);
});

test("InboxWorkspaceClient displays live collision-lock banner and disables reply submission when teammate holds lock", () => {
  render(
    createElement(InboxWorkspaceClient, {
      currentUserId: ME,
      threads: [THREAD_BREACHED_LOCKED],
      selectedDetail: { thread: THREAD_BREACHED_LOCKED, messages: [], auditEvents: [] },
      accounts: ACCOUNTS,
      members: MEMBERS,
      savedReplies: [],
      actions: noopActions(),
    }),
  );

  assert.ok(screen.getByText(/Collision lock active:/i));
  const composer = screen.getByLabelText("Human-approved reply") as HTMLTextAreaElement;
  const sendBtn = screen.getByRole("button", { name: "Send reply" }) as HTMLButtonElement;
  assert.equal(composer.disabled, true);
  assert.equal(sendBtn.disabled, true);
});
