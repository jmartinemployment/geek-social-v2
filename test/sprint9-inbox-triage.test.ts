import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { InboxWorkspaceClient, type InboxActions } from "@/components/inbox/InboxWorkspaceClient";
import {
  inboxTriageViewSchema,
  readDraftViolations,
  type InboxThread,
  type InboxThreadDetail,
  type InboxTriageView,
} from "@/lib/geekapi/publishing/inbox-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { WorkspaceMember } from "@/lib/geekapi/team-types";
import { HUBS, HUB_MESSAGES } from "@/lib/live-protocol";

afterEach(cleanup);

const ME = "11111111-1111-1111-1111-111111111111";
const TEAMMATE = "22222222-2222-2222-2222-222222222222";
const FACT_ID = "ffffffff-9999-4000-8000-000000000001";

const THREAD_OPEN: InboxThread = {
  id: "aaaa0001-0000-0000-0000-000000000001",
  workspaceId: "ws-1",
  accountId: "acc-fb-1",
  platform: "facebook",
  externalThreadId: "fb_c_1",
  postId: null,
  externalPostId: "page_1_post_1",
  status: "open",
  assignedToUserId: ME,
  slaDueAt: "2026-12-11T19:00:00Z",
  slaBreachedAt: null,
  lockedByUserId: null,
  lockedUntil: null,
  lastMessageAt: "2026-12-11T15:00:00Z",
  createdAt: "2026-12-11T15:00:00Z",
  updatedAt: "2026-12-11T15:00:00Z",
  accountDisplayName: "Geek @ Your Spot Page",
  latestSnippet: "We had an outage and need a refund now.",
  latestAuthorName: "Taylor Client",
  messageCount: 1,
  channelType: "comment",
  participantExternalId: null,
  participantDisplayName: null,
  messagingWindowExpiresAt: null,
  lastInboundAt: null,
  unreadCount: 0,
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
      authorDisplayName: "Taylor Client",
      authorHeadline: null,
      bodyText: "We had an outage and need a refund now.",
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
];

const MEMBERS: WorkspaceMember[] = [
  { id: "m1", workspaceId: "ws-1", userId: ME, role: "owner", invitedByUserId: ME, createdAt: "2026-12-01T00:00:00Z" },
  { id: "m2", workspaceId: "ws-1", userId: TEAMMATE, role: "editor", invitedByUserId: ME, createdAt: "2026-12-01T00:00:00Z" },
];

const COMPLETED_ESCALATED_TRIAGE: InboxTriageView = {
  triage: {
    id: "tri-1",
    workspaceId: "ws-1",
    threadId: THREAD_OPEN.id,
    sourceMessageId: "msg-1",
    intent: "complaint",
    sentiment: "negative",
    riskLevel: "high",
    routeToRole: "owner",
    escalationRequired: true,
    escalationReasons: [
      "Deterministic refund or billing dispute keyword detected.",
      "Deterministic outage or incident keyword detected.",
    ],
    modelUsed: "claude-sonnet-4-5",
    status: "completed",
    statusReason: null,
    expiresAt: "2027-01-10T15:00:00Z",
    createdAt: "2026-12-11T15:01:00Z",
  },
  drafts: [
    {
      id: "draft-1",
      workspaceId: "ws-1",
      threadId: THREAD_OPEN.id,
      triageId: "tri-1",
      sourceMessageId: "msg-1",
      optionIndex: 1,
      bodyText: "Thanks for letting us know. Our small business support team is available Monday through Friday at https://geekatyourspot.com/services.",
      citedFactIds: [FACT_ID],
      validationPassed: true,
      validationReport: { passed: true, violations: [] },
      validationContentHash: "abc123",
      expiresAt: "2027-01-10T15:00:00Z",
      createdAt: "2026-12-11T15:01:00Z",
    },
    {
      id: "draft-2",
      workspaceId: "ws-1",
      threadId: THREAD_OPEN.id,
      triageId: "tri-1",
      sourceMessageId: "msg-1",
      optionIndex: 2,
      bodyText: "Visit https://unapproved.example.com for a refund.",
      citedFactIds: [],
      validationPassed: false,
      validationReport: {
        passed: false,
        violations: [
          {
            code: "UNAPPROVED_LINK",
            severity: "blocker",
            message: "Reply contains an unapproved external link (unapproved.example.com).",
          },
        ],
      },
      validationContentHash: "def456",
      expiresAt: "2027-01-10T15:00:00Z",
      createdAt: "2026-12-11T15:01:00Z",
    },
  ],
  citedFacts: [
    {
      id: FACT_ID,
      category: "support_hours",
      claimText: "Monday through Friday support for small businesses",
      sourceUrl: "https://geekatyourspot.com/services",
    },
  ],
};

function noopActions(overrides: Partial<InboxActions> = {}): InboxActions {
  return {
    onAssign: async () => ({ ok: true, message: "Assigned." }),
    onUpdateStatus: async () => ({ ok: true, message: "Updated." }),
    onAcquireLock: async () => ({ ok: true, message: "Locked." }),
    onReleaseLock: async () => ({ ok: true, message: "Unlocked." }),
    onSendReply: async () => ({ ok: true, message: "Sent." }),
    onResyncAccount: async () => ({ ok: true, message: "Resynced." }),
    onCreateSavedReply: async () => ({ ok: true, message: "Saved." }),
    onDeleteSavedReply: async () => ({ ok: true, message: "Removed." }),
    onRunTriage: async () => ({ ok: true, message: "Triage completed." }),
    onAcceptAiConsent: async () => ({ ok: true, message: "Workspace AI triage consent recorded." }),
    ...overrides,
  };
}

test("inboxTriageViewSchema parses valid Sprint 9 triage payloads and fails closed on invalid shapes", () => {
  const parsed = inboxTriageViewSchema.parse(COMPLETED_ESCALATED_TRIAGE);
  assert.equal(parsed.triage?.intent, "complaint");
  assert.equal(parsed.drafts.length, 2);
  assert.equal(parsed.citedFacts[0]?.category, "support_hours");

  const violations = readDraftViolations(parsed.drafts[1]?.validationReport);
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.code, "UNAPPROVED_LINK");

  // Fail-closed on invalid optionIndex or unknown intent
  assert.equal(
    inboxTriageViewSchema.safeParse({
      ...COMPLETED_ESCALATED_TRIAGE,
      triage: { ...COMPLETED_ESCALATED_TRIAGE.triage!, intent: "unknown_intent" },
    }).success,
    false,
  );
  assert.equal(
    inboxTriageViewSchema.safeParse({
      ...COMPLETED_ESCALATED_TRIAGE,
      drafts: [{ ...COMPLETED_ESCALATED_TRIAGE.drafts[0]!, optionIndex: 3 }],
    }).success,
    false,
  );
});

test("live-protocol forwards InboxTriageUpdated on the publishing hub", () => {
  assert.equal((HUBS.publishing as readonly string[]).includes("InboxTriageUpdated"), true);
  assert.equal((HUB_MESSAGES as readonly string[]).includes("InboxTriageUpdated"), true);
});

test("InboxWorkspaceClient renders triage badges, hard escalation warning, cited Brand Brain facts, and loads draft without auto-sending", async () => {
  let sendCalls = 0;
  render(
    createElement(InboxWorkspaceClient, {
      currentUserId: ME,
      actorRole: "owner",
      aiConsentAcceptedAt: "2026-12-01T00:00:00Z",
      threads: [THREAD_OPEN],
      selectedDetail: DETAIL_OPEN,
      selectedTriage: COMPLETED_ESCALATED_TRIAGE,
      accounts: ACCOUNTS,
      members: MEMBERS,
      savedReplies: [],
      actions: noopActions({
        onSendReply: async () => {
          sendCalls++;
          return { ok: true, message: "Sent." };
        },
      }),
    }),
  );

  // Intent, sentiment, risk, route badges
  assert.ok(screen.getByText("Complaint"));
  assert.ok(screen.getByText("Negative"));
  assert.ok(screen.getByText("High risk"));
  assert.ok(screen.getByText("Route: Owner"));

  // Hard escalation warning banner
  const alerts = screen.getAllByRole("alert");
  assert.equal(
    alerts.some((el) => (el.textContent ?? "").includes("Escalation required") && (el.textContent ?? "").includes("refund or billing dispute")),
    true,
  );

  // Validation badges + cited fact pill + violation code
  assert.ok(screen.getByText("Guardrails passed"));
  assert.ok(screen.getByText("Blocked by guardrails"));
  assert.ok(screen.getByText(/Monday through Friday support for small businesses/));
  assert.ok(screen.getByText(/UNAPPROVED_LINK:/));

  // Click "Load into Reply Box" on Option 1 -> populates composer, ZERO auto-send
  const loadButtons = screen.getAllByRole("button", { name: "Load into Reply Box" });
  assert.equal(loadButtons.length, 2);
  fireEvent.click(loadButtons[0]!);

  const composer = screen.getByLabelText("Human-approved reply") as HTMLTextAreaElement;
  assert.equal(composer.value, COMPLETED_ESCALATED_TRIAGE.drafts[0]!.bodyText);
  assert.equal(sendCalls, 0);
});

test("InboxWorkspaceClient renders explicit blocked_policy compliance hold and Owner AI consent control", async () => {
  let consentAccepted = 0;
  const blockedTriage: InboxTriageView = {
    triage: {
      id: "tri-l5",
      workspaceId: "ws-1",
      threadId: THREAD_OPEN.id,
      sourceMessageId: "msg-1",
      intent: "product_question",
      sentiment: "neutral",
      riskLevel: "low",
      routeToRole: "community",
      escalationRequired: false,
      escalationReasons: [],
      modelUsed: null,
      status: "blocked_policy",
      statusReason: "Platform clearance gate held: LinkedIn L5 compliance hold requires explicit GEEK_SOCIAL_AI_CLEARED_PLATFORMS approval.",
      expiresAt: "2026-12-13T15:00:00Z",
      createdAt: "2026-12-11T15:02:00Z",
    },
    drafts: [],
    citedFacts: [],
  };

  render(
    createElement(InboxWorkspaceClient, {
      currentUserId: ME,
      actorRole: "owner",
      aiConsentAcceptedAt: null,
      threads: [THREAD_OPEN],
      selectedDetail: DETAIL_OPEN,
      selectedTriage: blockedTriage,
      accounts: ACCOUNTS,
      members: MEMBERS,
      savedReplies: [],
      actions: noopActions({
        onAcceptAiConsent: async () => {
          consentAccepted++;
          return { ok: true, message: "Workspace AI triage consent recorded." };
        },
      }),
    }),
  );

  // Explicit compliance hold reason displayed
  assert.ok(screen.getByText(/LinkedIn L5 compliance hold/));

  // Owner sees consent button and can accept consent
  const consentButton = screen.getByRole("button", { name: "Accept AI triage consent" });
  fireEvent.click(consentButton);
  await waitFor(() => {
    assert.equal(consentAccepted, 1);
  });
});

test("InboxWorkspaceClient hides AI consent accept button for non-owner/admin editors", () => {
  render(
    createElement(InboxWorkspaceClient, {
      currentUserId: TEAMMATE,
      actorRole: "editor",
      aiConsentAcceptedAt: null,
      threads: [THREAD_OPEN],
      selectedDetail: DETAIL_OPEN,
      selectedTriage: null,
      accounts: ACCOUNTS,
      members: MEMBERS,
      savedReplies: [],
      actions: noopActions(),
    }),
  );

  assert.ok(screen.getByText(/Ask a workspace owner or admin to record workspace AI consent/));
  assert.equal(screen.queryByRole("button", { name: "Accept AI triage consent" }) === null, true);
});
