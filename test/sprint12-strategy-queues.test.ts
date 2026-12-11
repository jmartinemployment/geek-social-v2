import "@/test/dom";
import "@/test/set-env";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { AnalyticsDashboardClient } from "@/components/analytics/AnalyticsDashboardClient";
import { SmartQueuesClient, type SmartQueuesActions } from "@/components/queues/SmartQueuesClient";
import { HUBS } from "@/lib/live-protocol";
import { SIGNED_IN_AREAS } from "@/lib/site-areas";
import {
  advanceSmartQueueResultSchema,
  bestTimesReportSchema,
  buildPdfReportUrl,
  formatDeltaBps,
  smartQueueDetailSchema,
  strategyReportSchema,
  type BestTimesReport,
  type SmartQueueDetail,
  type StrategyReport,
} from "@/lib/geekapi/publishing/strategy-queues-types";
import type {
  AnalyticsOverview,
  FormatAnalyticsReport,
  LineageAnalyticsReport,
} from "@/lib/geekapi/publishing/analytics-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";

afterEach(cleanup);

const OVERVIEW: AnalyticsOverview = {
  windowDays: 30,
  publishedPosts: 10,
  postsWithMetrics: 10,
  impressions: 12000,
  reach: 9000,
  engagements: 450,
  weightedEngagementRateBps: 500,
  clicks: 110,
  conversions: 4,
  revenueCents: 0,
  byPlatform: [],
};

const FORMATS: FormatAnalyticsReport = { windowDays: 30, minSampleSize: 5, formats: [] };
const LINEAGE: LineageAnalyticsReport = { windowDays: 30, assets: [] };

const INSUFFICIENT_STRATEGY: StrategyReport = {
  id: "strat-1",
  workspaceId: "ws-1",
  periodStart: "2026-09-12",
  periodEnd: "2026-12-11",
  precomputedStatsJson: {},
  topLineagesJson: [],
  recommendations: [],
  suppressedCohortCount: 3,
  modelUsed: null,
  status: "insufficient_data",
  statusReason: "Only 3 published post(s) exist across 3 suppressed cohort(s). Each cohort requires at least 5 posts.",
  createdAt: "2026-12-11T12:00:00Z",
};

const BEST_TIMES: BestTimesReport = {
  platform: null,
  windowDays: 90,
  timeZone: "America/New_York",
  workspaceMedianEngagementRateBps: 500,
  qualifyingSlotCount: 1,
  suppressedSlotCount: 1,
  slots: [
    {
      cohortKey: "slot:linkedin:2:10",
      platform: "linkedin",
      dayOfWeek: 2,
      localHour: 10,
      sampleSize: 6,
      insufficientSample: false,
      meanEngagementRateBps: 720,
      medianEngagementRateBps: 700,
      totalReach: 6400,
      totalClicks: 80,
      deltaVsWorkspaceMedianBps: 200,
    },
    {
      cohortKey: "slot:instagram:4:14",
      platform: "instagram",
      dayOfWeek: 4,
      localHour: 14,
      sampleSize: 2,
      insufficientSample: true,
      meanEngagementRateBps: 1100,
      medianEngagementRateBps: 1100,
      totalReach: 1800,
      totalClicks: 12,
      deltaVsWorkspaceMedianBps: null,
    },
  ],
};

const QUEUE_DETAIL: SmartQueueDetail = {
  queue: {
    id: "queue-1",
    workspaceId: "ws-1",
    name: "LinkedIn Weekly Authority",
    category: "authority",
    platform: "linkedin",
    accountId: "acct-1",
    isPaused: false,
    evergreenEnabled: true,
    minRecycleDays: 30,
    timeZone: "America/New_York",
    createdAt: "2026-12-01T12:00:00Z",
    updatedAt: "2026-12-10T12:00:00Z",
  },
  slots: [
    {
      id: "slot-1",
      workspaceId: "ws-1",
      queueId: "queue-1",
      dayOfWeek: 2,
      localHour: 10,
      localMinute: 0,
      isActive: true,
    },
  ],
  items: [
    {
      id: "item-1",
      workspaceId: "ws-1",
      queueId: "queue-1",
      draftId: "draft-1",
      position: 0,
      recycleCount: 1,
      lastScheduledAt: "2026-11-05T15:00:00Z",
      status: "queued",
      createdAt: "2026-11-01T12:00:00Z",
      updatedAt: "2026-12-10T12:00:00Z",
      draftTitle: "Q1 IT Security Checklist",
      draftPostType: "authority_post",
      draftReviewState: "waiting",
    },
  ],
};

const ACCOUNT: SocialAccount = {
  id: "acct-1",
  workspaceId: "ws-1",
  platform: "linkedin_organization",
  platformAccountId: "org-1",
  displayName: "Geek @ Your Spot",
  status: "connected",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  statusReason: null,
  demo: false,
  connectedAt: "2026-11-01T12:00:00Z",
  updatedAt: "2026-12-01T12:00:00Z",
};

function noopQueueActions(overrides: Partial<SmartQueuesActions> = {}): SmartQueuesActions {
  return {
    onCreateQueue: async () => ({ ok: true }),
    onUpdateQueue: async () => ({ ok: true }),
    onSetPaused: async () => ({ ok: true }),
    onDeleteQueue: async () => ({ ok: true }),
    onReplaceSlots: async () => ({ ok: true }),
    onEnqueueItem: async () => ({ ok: true }),
    onRemoveItem: async () => ({ ok: true }),
    onAdvanceQueue: async () => ({ ok: true }),
    ...overrides,
  };
}

test("Sprint 12 Zod contracts validate strategy reports, best times, smart queues, and fail closed on invalid shapes", () => {
  assert.equal(strategyReportSchema.parse(INSUFFICIENT_STRATEGY).status, "insufficient_data");
  assert.equal(bestTimesReportSchema.parse(BEST_TIMES).qualifyingSlotCount, 1);
  assert.equal(smartQueueDetailSchema.parse(QUEUE_DETAIL).queue.minRecycleDays, 30);
  assert.equal(
    advanceSmartQueueResultSchema.parse({
      outcome: "recycled_waiting_approval",
      queueId: "queue-1",
      itemId: "item-1",
      draftId: "draft-2",
      postId: null,
      scheduledFor: null,
      recycledDraftId: "draft-2",
      message: "Created waiting draft.",
    }).recycledDraftId,
    "draft-2",
  );

  // Fail closed on invalid status / minute / recycle interval
  assert.throws(() => strategyReportSchema.parse({ ...INSUFFICIENT_STRATEGY, status: "invented" }));
  assert.throws(() =>
    smartQueueDetailSchema.parse({
      ...QUEUE_DETAIL,
      slots: [{ ...QUEUE_DETAIL.slots[0], localMinute: 17 }],
    }),
  );

  assert.equal(formatDeltaBps(225), "+2.25% vs median");
  assert.equal(formatDeltaBps(-150), "-1.50% vs median");
  assert.equal(
    buildPdfReportUrl({ days: "30", title: "Acme Q4", footer: "Acme Agency", includeLogo: false }),
    "/api/analytics/report.pdf?days=30&title=Acme+Q4&footer=Acme+Agency&includeLogo=false",
  );
});

test("Sprint 12 registers /queues in SIGNED_IN_AREAS and forwards StrategyReportUpdated and SmartQueueUpdated", () => {
  assert.ok(SIGNED_IN_AREAS.includes("/queues"));
  assert.ok((HUBS.publishing as readonly string[]).includes("StrategyReportUpdated"));
  assert.ok((HUBS.publishing as readonly string[]).includes("SmartQueueUpdated"));
});

test("AnalyticsDashboardClient renders insufficient_data strategy notice, Best Times flags, PDF link, and Apply Slots", async () => {
  let generatedDays = 0;
  let appliedSlots = 0;

  render(
    React.createElement(AnalyticsDashboardClient, {
      windowKey: "30",
      overview: OVERVIEW,
      formats: FORMATS,
      lineage: LINEAGE,
      onRefreshPostMetrics: async () => ({ ok: true as const }),
      strategyReport: INSUFFICIENT_STRATEGY,
      bestTimes: BEST_TIMES,
      queues: [QUEUE_DETAIL],
      workspaceName: "Acme Client",
      onGenerateStrategy: async (days) => {
        generatedDays = days ?? 0;
        return { ok: true, message: "Strategy check completed." };
      },
      onApplyBestTimesToQueue: async (_queueId, slots) => {
        appliedSlots = slots.length;
        return { ok: true, message: "Applied 1 weekly slot." };
      },
    }),
  );

  // Strategy insufficient_data honest notice + suppressed count
  assert.ok(screen.getByText("Insufficient data"));
  assert.ok(screen.getByText(/3 small-sample cohorts suppressed/));
  assert.ok(screen.getByText(/requires at least 5 posts/));

  // Best times qualifying vs insufficientSample flags
  assert.ok(screen.getByText("Tuesday 10:00 AM"));
  assert.ok(screen.getByText("Qualifying (N >= 5)"));
  assert.ok(screen.getByText("Insufficient sample (N < 5)"));

  // White-label PDF download link wired cleanly to same-origin Route Handler
  const pdfLink = screen.getByRole("link", { name: "Download White-Label PDF Report" }) as HTMLAnchorElement;
  assert.ok(pdfLink.getAttribute("href")?.startsWith("/api/analytics/report.pdf?days=30"));

  // Trigger Generate Strategy Report
  fireEvent.click(screen.getByRole("button", { name: "Generate Strategy Report" }));
  await waitFor(() => {
    assert.equal(generatedDays, 30);
    assert.ok(screen.getByText("Strategy check completed."));
  });

  // Trigger Apply Slots to Smart Queue (wait for prior transition to clear disabled state)
  await waitFor(() => {
    assert.equal(
      (screen.getByRole("button", { name: "Apply Slots to Smart Queue" }) as HTMLButtonElement).disabled,
      false,
    );
  });
  fireEvent.click(screen.getByRole("button", { name: "Apply Slots to Smart Queue" }));
  await waitFor(() => {
    assert.equal(appliedSlots, 1);
    assert.ok(screen.getByText("Applied 1 weekly slot."));
  });
});

test("SmartQueuesClient renders evergreen human-approval note, pauses, and advances next slot", async () => {
  let pausedCalled = false;
  let advancedCalled = false;

  render(
    React.createElement(SmartQueuesClient, {
      queues: [QUEUE_DETAIL],
      accounts: [ACCOUNT],
      drafts: [
        {
          id: "draft-2",
          title: "Approved LinkedIn Carousel",
          platform: "linkedin",
          postType: "carousel_pdf",
          reviewState: "approved",
        },
      ],
      role: "owner",
      actions: noopQueueActions({
        onSetPaused: async (_id, isPaused) => {
          pausedCalled = isPaused;
          return { ok: true, message: "Smart Queue paused." };
        },
        onAdvanceQueue: async () => {
          advancedCalled = true;
          return { ok: true, message: "Created waiting draft in Planner." };
        },
      }),
    }),
  );

  // Human-approval evergreen notice is visible
  assert.ok(screen.getAllByText(/Waiting for Approval/i).length >= 1);
  assert.ok(screen.getByText("LinkedIn Weekly Authority"));
  assert.ok(screen.getByText("Q1 IT Security Checklist"));
  assert.ok(screen.getByText("Recycled 1x"));

  fireEvent.click(screen.getByRole("button", { name: "Pause Queue" }));
  await waitFor(() => {
    assert.equal(pausedCalled, true);
    assert.ok(screen.getByText("Smart Queue paused."));
  });

  await waitFor(() => {
    assert.equal(
      (screen.getByRole("button", { name: "Schedule Next Slot" }) as HTMLButtonElement).disabled,
      false,
    );
  });
  fireEvent.click(screen.getByRole("button", { name: "Schedule Next Slot" }));
  await waitFor(() => {
    assert.equal(advancedCalled, true);
    assert.ok(screen.getByText("Created waiting draft in Planner."));
  });
});
