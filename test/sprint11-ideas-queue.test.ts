import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { IdeaQueueClient, type IdeaQueueActions } from "@/components/ideas/IdeaQueueClient";
import {
  contentIdeaSchema,
  listeningDigestSchema,
  promoteIdeaAnswerSchema,
  type ContentIdea,
  type ListeningDigest,
} from "@/lib/geekapi/publishing/ideas-types";
import { HUBS, HUB_MESSAGES } from "@/lib/live-protocol";
import { SIGNED_IN_AREAS } from "@/lib/site-areas";

afterEach(cleanup);

const DIGEST_COMPLETED: ListeningDigest = {
  id: "dig-1",
  workspaceId: "ws-1",
  triggerKind: "crawl_diff",
  periodStart: "2026-11-27T18:00:00Z",
  periodEnd: "2026-12-11T18:00:00Z",
  inputSignalCount: 12,
  rawClusterCount: 5,
  deduplicatedCount: 2,
  rejectedCount: 1,
  modelUsed: "claude-sonnet-4-5",
  status: "completed",
  statusReason: null,
  createdAt: "2026-12-11T18:00:00Z",
};

const IDEA_NEW: ContentIdea = {
  id: "idea-1",
  workspaceId: "ws-1",
  digestId: "dig-1",
  topic: "Competitor Removed Phone Support on Entry Tier",
  recommendedAngle: "Show local small businesses why direct phone response prevents costly downtime.",
  signalCount: 4,
  relevanceScore: 0.92,
  urgency: "breaking",
  evidenceUrls: ["https://competitor.example.com/pricing", "https://geekatyourspot.com/services"],
  suggestedFormats: ["authority_post", "carousel_pdf"],
  topicFingerprint: "fp-1",
  status: "new",
  promotedRunId: null,
  createdAt: "2026-12-11T18:00:00Z",
  updatedAt: "2026-12-11T18:00:00Z",
};

const IDEA_PROMOTED: ContentIdea = {
  ...IDEA_NEW,
  id: "idea-2",
  topic: "Flat-Rate Managed IT Breakdown",
  urgency: "weekly",
  relevanceScore: 0.81,
  status: "queued_for_run",
  promotedRunId: "99999999-1111-4000-8000-000000000001",
};

const IDEA_DISMISSED: ContentIdea = {
  ...IDEA_NEW,
  id: "idea-3",
  topic: "Old Dismissed Idea",
  urgency: "evergreen",
  relevanceScore: 0.55,
  status: "dismissed",
};

function noopActions(overrides: Partial<IdeaQueueActions> = {}): IdeaQueueActions {
  return {
    onGenerateNow: async () => ({ ok: true, message: "Scan complete." }),
    onPromote: async () => ({ ok: true, runId: "88888888-1111-4000-8000-000000000001", message: "Promoted." }),
    onUpdateStatus: async () => ({ ok: true, message: "Updated." }),
    onNavigateToRun: () => {},
    ...overrides,
  };
}

test("Sprint 11 Zod contracts validate digests, ideas, and promote answers and fail closed on invalid shapes", () => {
  assert.equal(listeningDigestSchema.parse(DIGEST_COMPLETED).inputSignalCount, 12);
  assert.equal(contentIdeaSchema.parse(IDEA_NEW).urgency, "breaking");
  assert.equal(
    promoteIdeaAnswerSchema.parse({ idea: IDEA_PROMOTED, runId: IDEA_PROMOTED.promotedRunId }).runId,
    IDEA_PROMOTED.promotedRunId,
  );

  assert.equal(
    contentIdeaSchema.safeParse({ ...IDEA_NEW, urgency: "urgent_now" }).success,
    false,
  );
  assert.equal(
    contentIdeaSchema.safeParse({ ...IDEA_NEW, relevanceScore: 1.5 }).success,
    false,
  );
  assert.equal(
    listeningDigestSchema.safeParse({ ...DIGEST_COMPLETED, status: "running" }).success,
    false,
  );
});

test("Sprint 11 registers /ideas in SIGNED_IN_AREAS and forwards IdeasUpdated on publishing hub", () => {
  assert.equal((SIGNED_IN_AREAS as readonly string[]).includes("/ideas"), true);
  assert.equal((HUBS.publishing as readonly string[]).includes("IdeasUpdated"), true);
  assert.equal((HUB_MESSAGES as readonly string[]).includes("IdeasUpdated"), true);
});

test("IdeaQueueClient renders digest stats, filter tabs, evidence links, and promotes or dismisses ideas", async () => {
  const promotedIds: string[] = [];
  const navigatedRuns: string[] = [];
  const statusUpdates: Array<{ id: string; status: string }> = [];
  let scanCalls = 0;

  render(
    createElement(IdeaQueueClient, {
      ideas: [IDEA_NEW, IDEA_PROMOTED, IDEA_DISMISSED],
      digests: [DIGEST_COMPLETED],
      role: "editor",
      actions: noopActions({
        onGenerateNow: async () => {
          scanCalls++;
          return { ok: true, message: "Scanned 12 signal(s)." };
        },
        onPromote: async (id) => {
          promotedIds.push(id);
          return { ok: true, runId: "77777777-1111-4000-8000-000000000001", message: "Promoted." };
        },
        onNavigateToRun: (runId) => navigatedRuns.push(runId),
        onUpdateStatus: async (id, status) => {
          statusUpdates.push({ id, status });
          return { ok: true, message: "Dismissed." };
        },
      }),
    }),
  );

  // Latest digest stats banner (12 scanned, 2 created = 5 - 2 - 1, 2 deduped, 1 rejected)
  assert.ok(screen.getByText("12"));
  assert.ok(screen.getByText("Completed"));
  assert.ok(screen.getByText("Competitor crawl diff"));

  // New idea card metadata: urgency, relevance %, verified evidence URLs, suggested formats
  assert.ok(screen.getByText("Breaking"));
  assert.ok(screen.getByText("92% relevance"));
  assert.ok(screen.getByText("Competitor Removed Phone Support on Entry Tier"));
  assert.ok(screen.getByText("Authority post"));
  assert.ok(screen.getByText("Carousel PDF"));
  const evidenceLink = screen.getByRole("link", { name: "competitor.example.com/pricing" }) as HTMLAnchorElement;
  assert.equal(evidenceLink.getAttribute("href"), "https://competitor.example.com/pricing");

  // Scan Signals Now
  fireEvent.click(screen.getByRole("button", { name: "Scan Signals Now" }));
  await waitFor(() => {
    assert.equal(scanCalls, 1);
    assert.ok(screen.getByText("Scanned 12 signal(s)."));
  });

  // Send to Repurposing -> promotes and navigates to /post/{runId}
  await waitFor(() => {
    assert.equal((screen.getByRole("button", { name: "Send to Repurposing" }) as HTMLButtonElement).disabled, false);
  });
  fireEvent.click(screen.getByRole("button", { name: "Send to Repurposing" }));
  await waitFor(() => {
    assert.deepEqual(promotedIds, ["idea-1"]);
    assert.deepEqual(navigatedRuns, ["77777777-1111-4000-8000-000000000001"]);
    assert.ok(screen.getByText("Promoted."));
  });

  // Dismiss idea (wait for prior transition to clear disabled state)
  await waitFor(() => {
    assert.equal((screen.getByRole("button", { name: "Dismiss" }) as HTMLButtonElement).disabled, false);
  });
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  await waitFor(() => {
    assert.deepEqual(statusUpdates, [{ id: "idea-1", status: "dismissed" }]);
    assert.ok(screen.getByText("Dismissed."));
  });

  // Switch filter tabs -> Sent to Repurposing shows link to promoted run
  fireEvent.click(screen.getByRole("tab", { name: "Sent to Repurposing (1)" }));
  assert.ok(screen.getByText("Flat-Rate Managed IT Breakdown"));
  const runLink = screen.getByRole("link", { name: "Open Repurposing Run" }) as HTMLAnchorElement;
  assert.equal(runLink.getAttribute("href"), `/post/${IDEA_PROMOTED.promotedRunId}`);

  // Switch filter tabs -> Dismissed shows Restore to New
  fireEvent.click(screen.getByRole("tab", { name: "Dismissed (1)" }));
  assert.ok(screen.getByText("Old Dismissed Idea"));
  assert.ok(screen.getByRole("button", { name: "Restore to New" }));
});
