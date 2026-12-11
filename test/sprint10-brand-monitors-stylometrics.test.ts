import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BrandMonitorsSection, BrandStylometricsSection } from "@/components/brand/BrandMonitorsAndStylometricsClient";
import { ToastProvider } from "@/components/Toaster";
import {
  MAX_ACTIVE_BRAND_MONITORS,
  brandMonitorSchema,
  brandMonitorWakeAnswerSchema,
  brandStylometricsSchema,
  parseBrandStylometrics,
  type BrandMonitor,
  type BrandProfile,
} from "@/lib/geekapi/brand-types";
import { workspaceApi } from "@/lib/geekapi/workspace";

afterEach(cleanup);

const RUN_ID = "11111111-1010-4000-8000-000000000001";

const SAMPLE_STYLOMETRICS = {
  pageCount: 24,
  wordCount: 9420,
  sentenceCount: 610,
  avgSentenceWords: 15.44,
  stdDevSentenceWords: 6.12,
  avgParagraphWords: 42.5,
  fleschKincaidGrade: 8.65,
  contractionRatePer100Words: 2.35,
  exclamationRatePer100Sentences: 4.1,
  questionRatePer100Sentences: 8.2,
  emojiCount: 2,
  firstPersonRatio: 0.048,
  topBigrams: [
    { phrase: "managed support", count: 31 },
    { phrase: "small business", count: 27 },
    { phrase: "network security", count: 19 },
  ],
  computedFromRunId: RUN_ID,
  computedAtUtc: "2026-12-11T18:00:00Z",
};

const SAMPLE_PROFILE: BrandProfile = {
  id: "bp-1",
  workspaceId: "ws-1",
  parentProfileId: null,
  kind: "brand_base",
  displayName: "Geek @ Your Spot",
  canonicalBrandName: "Geek @ Your Spot",
  canonicalDomain: "geekatyourspot.com",
  primaryCtaText: "Book a consult",
  primaryCtaUrl: "https://geekatyourspot.com/contact",
  stylometricsJson: SAMPLE_STYLOMETRICS,
  voiceJson: {},
  brandDesignTokensJson: {},
  brandSiteCrawlRunId: RUN_ID,
  brandSiteCrawledAt: "2026-12-11T18:00:00Z",
  version: 3,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-11T18:00:00Z",
};

const SAMPLE_MONITORS: BrandMonitor[] = [
  {
    id: "mon-1",
    workspaceId: "ws-1",
    kind: "brand_site",
    label: "Geek @ Your Spot Main Site",
    seedUrl: "https://geekatyourspot.com",
    cadence: "weekly",
    isActive: true,
    lastCrawlRunId: RUN_ID,
    lastCrawledAt: "2026-12-11T17:30:00Z",
    nextDueAt: "2026-12-18T17:30:00Z",
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-11T17:30:00Z",
  },
  {
    id: "mon-2",
    workspaceId: "ws-1",
    kind: "competitor",
    label: "Regional MSP Competitor",
    seedUrl: "https://competitor.example.com",
    cadence: "biweekly",
    isActive: true,
    lastCrawlRunId: null,
    lastCrawledAt: null,
    nextDueAt: "2026-12-25T00:00:00Z",
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
  },
];

test("Sprint 10 Zod contracts parse valid stylometrics and brand monitors and fail closed on invalid shapes", () => {
  const stylo = brandStylometricsSchema.parse(SAMPLE_STYLOMETRICS);
  assert.equal(stylo.pageCount, 24);
  assert.equal(stylo.topBigrams[0]?.phrase, "managed support");
  assert.equal(parseBrandStylometrics({}) === null, true);
  assert.equal(parseBrandStylometrics(SAMPLE_STYLOMETRICS)?.fleschKincaidGrade, 8.65);

  const mon = brandMonitorSchema.parse(SAMPLE_MONITORS[0]);
  assert.equal(mon.kind, "brand_site");
  assert.equal(mon.cadence, "weekly");

  assert.equal(
    brandMonitorSchema.safeParse({ ...SAMPLE_MONITORS[0], kind: "unknown" }).success,
    false,
  );
  assert.equal(
    brandMonitorSchema.safeParse({ ...SAMPLE_MONITORS[0], cadence: "hourly" }).success,
    false,
  );

  const wake = brandMonitorWakeAnswerSchema.parse({
    ok: true,
    monitorId: "mon-1",
    crawlType: "partner",
    seedUrl: "https://geekatyourspot.com",
    triggeredAtUtc: "2026-12-11T18:00:00Z",
  });
  assert.equal(wake.crawlType, "partner");
});

test("workspaceApi calls stylometrics refresh and brand monitor CRUD and crawl-now routes", async () => {
  const calls: Array<{ path: string; method: string; body?: string }> = [];
  const api = workspaceApi(async (path, init) => {
    calls.push({
      path,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    if (path === "/api/workspace/brand/profile/refresh-stylometrics") {
      return new Response(JSON.stringify(SAMPLE_PROFILE), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (path === "/api/workspace/brand/monitors" && (init?.method ?? "GET") === "GET") {
      return new Response(JSON.stringify(SAMPLE_MONITORS), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (path === "/api/workspace/brand/monitors" && init?.method === "POST") {
      return new Response(JSON.stringify(SAMPLE_MONITORS[0]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (path === "/api/workspace/brand/monitors/mon-1" && init?.method === "DELETE") {
      return new Response(JSON.stringify(true), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (path === "/api/workspace/brand/monitors/mon-1/crawl-now" && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          ok: true,
          monitorId: "mon-1",
          crawlType: "partner",
          seedUrl: "https://geekatyourspot.com",
          triggeredAtUtc: "2026-12-11T18:00:00Z",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  });

  const refreshed = await api.refreshBrandStylometrics(RUN_ID);
  assert.equal(refreshed.brandSiteCrawlRunId, RUN_ID);

  const list = await api.brandMonitors();
  assert.equal(list.length, 2);

  const created = await api.createBrandMonitor({
    kind: "brand_site",
    label: "Geek @ Your Spot Main Site",
    seedUrl: "https://geekatyourspot.com",
    cadence: "weekly",
  });
  assert.equal(created.id, "mon-1");

  const woke = await api.crawlBrandMonitorNow("mon-1");
  assert.equal(woke.ok, true);

  const deleted = await api.deleteBrandMonitor("mon-1");
  assert.equal(deleted, true);

  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    [
      "POST /api/workspace/brand/profile/refresh-stylometrics",
      "GET /api/workspace/brand/monitors",
      "POST /api/workspace/brand/monitors",
      "POST /api/workspace/brand/monitors/mon-1/crawl-now",
      "DELETE /api/workspace/brand/monitors/mon-1",
    ],
  );
});

test("BrandStylometricsSection renders quantified metrics, top bigrams, and Refresh from Crawl control", () => {
  render(
    createElement(
      ToastProvider,
      null,
      createElement(BrandStylometricsSection, {
        profile: SAMPLE_PROFILE,
        role: "owner",
        onRefresh: async () => ({ ok: false, error: "noop" }),
      }),
    ),
  );

  assert.ok(screen.getByText("8.65"));
  assert.ok(screen.getByText("15.4 words"));
  assert.ok(screen.getByText("42.5 words"));
  assert.ok(screen.getByText(/2\.4 contractions \/ 100w/));
  assert.ok(screen.getByText("managed support"));
  assert.ok(screen.getByText("small business"));
  assert.ok(screen.getByRole("button", { name: "Refresh from Crawl" }));
});

test("BrandMonitorsSection renders brand_site and competitor monitors, triggers Crawl Now, and enforces 10-monitor cap", async () => {
  const wokenIds: string[] = [];
  render(
    createElement(
      ToastProvider,
      null,
      createElement(BrandMonitorsSection, {
        monitors: SAMPLE_MONITORS,
        role: "owner",
        onCrawlMonitorNow: async (id) => {
          wokenIds.push(id);
          return { ok: false, error: "Simulated test halt" };
        },
        onRemoveMonitor: async () => ({ ok: false, error: "noop" }),
        onAddMonitor: async () => ({ ok: false, error: "noop" }),
      }),
    ),
  );

  assert.ok(screen.getByText("Geek @ Your Spot Main Site"));
  assert.ok(screen.getByText("Regional MSP Competitor"));
  assert.equal(screen.getAllByText("Weekly").length >= 2, true);
  assert.equal(screen.getAllByText("Biweekly").length >= 2, true);

  const crawlButtons = screen.getAllByRole("button", { name: "Crawl Now" });
  assert.equal(crawlButtons.length, 2);
  fireEvent.click(crawlButtons[0]!);
  await waitFor(() => {
    assert.deepEqual(wokenIds, ["mon-1"]);
  });

  cleanup();

  // At cap (10 active monitors), form shows cap warning instead of Add button
  const tenMonitors: BrandMonitor[] = Array.from({ length: MAX_ACTIVE_BRAND_MONITORS }, (_, idx) => ({
    ...SAMPLE_MONITORS[1]!,
    id: `mon-cap-${idx + 1}`,
    label: `Competitor ${idx + 1}`,
    seedUrl: `https://comp${idx + 1}.example.com`,
  }));

  render(
    createElement(
      ToastProvider,
      null,
      createElement(BrandMonitorsSection, {
        monitors: tenMonitors,
        role: "owner",
        onCrawlMonitorNow: async () => ({ ok: false, error: "noop" }),
        onRemoveMonitor: async () => ({ ok: false, error: "noop" }),
        onAddMonitor: async () => ({ ok: false, error: "noop" }),
      }),
    ),
  );
  assert.ok(screen.getByText(/already holds the maximum of 10 active domain monitors/));
  assert.equal(screen.queryByRole("button", { name: "Add domain monitor" }) === null, true);
});
