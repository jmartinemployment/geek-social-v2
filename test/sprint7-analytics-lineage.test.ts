import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AnalyticsDashboardClient } from "@/components/analytics/AnalyticsDashboardClient";
import {
  analyticsOverviewSchema,
  formatAnalyticsReportSchema,
  formatEngagementRateBps,
  lineageAnalyticsReportSchema,
  parseAnalyticsWindow,
  refreshPostMetricsAnswerSchema,
  type AnalyticsOverview,
  type FormatAnalyticsReport,
  type LineageAnalyticsReport,
} from "@/lib/geekapi/publishing/analytics-types";
import { HUBS, HUB_MESSAGES } from "@/lib/live-protocol";

afterEach(cleanup);

const SAMPLE_OVERVIEW: AnalyticsOverview = {
  windowDays: 30,
  publishedPosts: 7,
  postsWithMetrics: 6,
  impressions: 9400,
  reach: 7100,
  engagements: 355,
  weightedEngagementRateBps: 500,
  clicks: 84,
  conversions: 5,
  revenueCents: 12500,
  byPlatform: [
    {
      platform: "linkedin",
      publishedPosts: 5,
      postsWithMetrics: 5,
      impressions: 6000,
      reach: 4800,
      engagements: 215,
      weightedEngagementRateBps: 448,
      clicks: 70,
      conversions: 5,
    },
    {
      platform: "instagram",
      publishedPosts: 2,
      postsWithMetrics: 1,
      impressions: 3400,
      reach: 2300,
      engagements: 140,
      weightedEngagementRateBps: 609,
      clicks: 14,
      conversions: 0,
    },
  ],
};

const SAMPLE_FORMATS: FormatAnalyticsReport = {
  windowDays: 30,
  minSampleSize: 5,
  formats: [
    {
      platform: "linkedin",
      postType: "authority_post",
      sampleSize: 5,
      insufficientSample: false,
      meanEngagementRateBps: 448,
      medianEngagementRateBps: 440,
      totalImpressions: 6000,
      totalReach: 4800,
      totalEngagements: 215,
      totalClicks: 70,
      totalConversions: 5,
    },
    {
      platform: "instagram",
      postType: "carousel_images",
      sampleSize: 2,
      insufficientSample: true,
      meanEngagementRateBps: 609,
      medianEngagementRateBps: 609,
      totalImpressions: 3400,
      totalReach: 2300,
      totalEngagements: 140,
      totalClicks: 14,
      totalConversions: 0,
    },
  ],
};

const SAMPLE_LINEAGE: LineageAnalyticsReport = {
  windowDays: 30,
  assets: [
    {
      runId: "aaaaaaaa-0000-4000-8000-000000000001",
      sourceType: "rag_page",
      sourceTitle: "Managed IT Guide",
      ragProjectId: "bbbbbbbb-0000-4000-8000-000000000001",
      ragPageId: "cccccccc-0000-4000-8000-000000000001",
      derivedPostCount: 2,
      combinedImpressions: 4200,
      combinedReach: 3300,
      combinedEngagements: 165,
      combinedClicks: 38,
      combinedConversions: 2,
      bestFormat: "instagram:carousel_images",
      latestPublishedAt: "2026-12-10T15:00:00Z",
      derivedPosts: [
        {
          postId: "post-li-1",
          draftId: "draft-li-1",
          platform: "linkedin",
          postType: "authority_post",
          title: "IT Security Checklist",
          platformPostId: "urn:li:share:1001",
          platformUrl: "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A1001/",
          publishedAt: "2026-12-10T14:00:00Z",
          impressions: 1800,
          reach: 1300,
          likes: 40,
          comments: 8,
          shares: 4,
          saves: null,
          clicks: 24,
          conversions: 2,
          videoViews: null,
          engagementRateBps: 400,
          metricNote: null,
          lastSyncedAt: "2026-12-11T14:00:00Z",
        },
        {
          postId: "post-yt-1",
          draftId: "draft-yt-1",
          platform: "youtube",
          postType: "short_video",
          title: "3 Security Mistakes",
          platformPostId: "yt_vid_99",
          platformUrl: "https://www.youtube.com/watch?v=yt_vid_99",
          publishedAt: "2026-12-10T15:00:00Z",
          impressions: 2400,
          reach: 2000,
          likes: 100,
          comments: 13,
          shares: null,
          saves: null,
          clicks: 14,
          conversions: 0,
          videoViews: 2400,
          engagementRateBps: 565,
          metricNote: "YouTube Data API statistics synced.",
          lastSyncedAt: "2026-12-11T15:00:00Z",
        },
      ],
    },
  ],
};

test("analytics Zod contracts validate well-formed payloads and reject malformed ones fail-closed", () => {
  assert.deepEqual(analyticsOverviewSchema.parse(SAMPLE_OVERVIEW), SAMPLE_OVERVIEW);
  assert.deepEqual(formatAnalyticsReportSchema.parse(SAMPLE_FORMATS), SAMPLE_FORMATS);
  assert.deepEqual(lineageAnalyticsReportSchema.parse(SAMPLE_LINEAGE), SAMPLE_LINEAGE);

  const refreshed = refreshPostMetricsAnswerSchema.parse({
    postId: "post-li-1",
    status: "skipped",
    note: "LinkedIn member analytics unavailable: r_member_social closed",
    snapshot: null,
  });
  assert.equal(refreshed.status, "skipped");

  assert.throws(() => analyticsOverviewSchema.parse({ ...SAMPLE_OVERVIEW, publishedPosts: -1 }));
  assert.throws(() => formatAnalyticsReportSchema.parse({ ...SAMPLE_FORMATS, minSampleSize: 0 }));
  assert.throws(() => refreshPostMetricsAnswerSchema.parse({ postId: "post-li-1", status: "unknown", note: null, snapshot: null }));

  assert.equal(parseAnalyticsWindow("7"), "7");
  assert.equal(parseAnalyticsWindow("all"), "all");
  assert.equal(parseAnalyticsWindow("invalid"), "30");
  assert.equal(formatEngagementRateBps(525), "5.25%");
  assert.equal(formatEngagementRateBps(null), "Not available");
});

test("publishing live hub forwards MetricsUpdated and AccountUpdated events", () => {
  assert.ok((HUBS.publishing as readonly string[]).includes("MetricsUpdated"));
  assert.ok((HUBS.publishing as readonly string[]).includes("AccountUpdated"));
  assert.ok((HUB_MESSAGES as readonly string[]).includes("MetricsUpdated"));
});

test("AnalyticsDashboardClient flags insufficientSample cohorts and expands repurposing lineage with manual refresh", async () => {
  const refreshedIds: string[] = [];
  const handler = async (postId: string) => {
    refreshedIds.push(postId);
    if (postId === "post-yt-1") {
      return { ok: false as const, error: "PLATFORM_DAILY_QUOTA_REACHED: Shared YouTube daily unit cap reached." };
    }
    return { ok: true as const, message: "Metrics refreshed." };
  };

  render(
    createElement(AnalyticsDashboardClient, {
      windowKey: "30",
      overview: SAMPLE_OVERVIEW,
      formats: SAMPLE_FORMATS,
      lineage: SAMPLE_LINEAGE,
      onRefreshPostMetrics: handler,
    }),
  );

  // KPI totals & deterministic percentage formatting
  assert.ok(screen.getByText("5.00%"));
  assert.ok(screen.getByText("Insufficient sample (<5)"));
  assert.ok(screen.getByText("Sufficient sample"));

  // Date range switcher renders active window
  const activeRange = screen.getByRole("link", { name: "30 days" });
  assert.equal(activeRange.getAttribute("aria-current"), "page");

  // Derived pieces stay collapsed until toggled
  assert.equal(screen.queryByText("IT Security Checklist"), null);

  fireEvent.click(screen.getByRole("button", { name: /Show Managed IT Guide/i }));

  // Derived pieces, external links, and notes appear
  assert.ok(screen.getByText("IT Security Checklist"));
  assert.ok(screen.getByText("3 Security Mistakes"));
  const liLink = screen.getByRole("link", { name: "View on LinkedIn" });
  assert.equal(liLink.getAttribute("href"), "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A1001/");

  // Click Refresh metrics on LinkedIn post (success) and YouTube post (quota refusal)
  const refreshButtons = screen.getAllByRole("button", { name: "Refresh metrics" });
  assert.equal(refreshButtons.length, 2);

  fireEvent.click(refreshButtons[0]);
  await waitFor(() => {
    assert.ok(screen.getByText("Metrics refreshed."));
  });

  fireEvent.click(refreshButtons[1]);
  await waitFor(() => {
    assert.ok(screen.getByText(/YouTube daily quota reached/i));
  });

  assert.deepEqual(refreshedIds, ["post-li-1", "post-yt-1"]);
});
