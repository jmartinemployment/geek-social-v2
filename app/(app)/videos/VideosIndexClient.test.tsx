import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import {
  VideosIndexClient,
  formatDurationMs,
  type CreateLongFormVideoInput,
  type CreateLongFormVideoResult,
  type SearchToolsPagesInput,
  type SearchToolsPagesResult,
  type VideoActionResult,
} from "@/app/(app)/videos/VideosIndexClient";
import type { ToolsPagesResponse, VideoProject, VideoToolsPage } from "@/lib/geekapi/video/types";

afterEach(cleanup);

const PAGE_ONE: VideoToolsPage = {
  ragProjectId: "rag-1",
  runId: "run-1",
  sitePageId: "page-1",
  url: "https://example.com/tools/invoice-estimator",
  title: "Invoice Estimator for Small Businesses",
  section: "tools",
  crawledAt: "2026-12-10T10:00:00Z",
};

const PAGE_TWO: VideoToolsPage = {
  ragProjectId: "rag-1",
  runId: "run-1",
  sitePageId: "page-2",
  url: "https://example.com/tools/marketing/headline-scorer",
  title: "Headline Scorer",
  section: "marketing",
  crawledAt: "2026-12-10T10:05:00Z",
};

const INITIAL_TOOLS: ToolsPagesResponse = {
  pathPrefix: "/tools/",
  totalCount: 2,
  pages: [PAGE_ONE, PAGE_TWO],
};

function makeProject(change: Partial<VideoProject> = {}): VideoProject {
  return {
    id: "proj-1",
    workspaceId: "ws-1",
    sourceType: "site_page",
    ragProjectId: "rag-1",
    sourcePageId: "page-1",
    sourceUrl: "https://example.com/tools/invoice-estimator",
    sourceTitle: "Invoice Estimator Walkthrough",
    contentAngle: "tool_overview",
    status: "rendered",
    version: 3,
    longFormMediaId: "media-video-1",
    thumbnailMediaId: "media-thumb-1",
    durationMs: 225_000,
    localProjectPath: "/Users/test/Videos/proj-1.concat",
    youTubeDraftId: "draft-1",
    youTubePostId: "post-1",
    youTubeUrl: "https://youtube.com/watch?v=abc123",
    createdByUserId: "user-1",
    createdAt: "2026-12-10T12:00:00Z",
    updatedAt: "2026-12-10T13:00:00Z",
    ...change,
  };
}

function renderVideos(options: {
  projects?: VideoProject[];
  initialToolsPages?: ToolsPagesResponse;
  toolsPagesError?: string | null;
  role?: string;
  demo?: boolean;
  onCreateProject?: (input: CreateLongFormVideoInput) => Promise<CreateLongFormVideoResult>;
  onDeleteProject?: (projectId: string) => Promise<VideoActionResult>;
  onSearchToolsPages?: (input: SearchToolsPagesInput) => Promise<SearchToolsPagesResult>;
} = {}) {
  const pushed: string[] = [];
  let refreshCount = 0;
  const listeners = new Map<LiveEventName, Set<(body: unknown) => void>>();

  const router = {
    push: (href: string) => pushed.push(href),
    replace: () => {},
    refresh: () => {
      refreshCount += 1;
    },
    prefetch: () => {},
    back: () => {},
    forward: () => {},
  } as never;

  const live = {
    state: { kind: "live" as const },
    subscribe: (name: LiveEventName, listener: (body: unknown) => void) => {
      let set = listeners.get(name);
      if (!set) {
        set = new Set();
        listeners.set(name, set);
      }
      set.add(listener);
      return () => {
        listeners.get(name)?.delete(listener);
      };
    },
    reconnect: () => {},
  };

  const view = render(
    <AppRouterContext.Provider value={router}>
      <LiveContext.Provider value={live}>
        <ToastProvider>
          <VideosIndexClient
            projects={options.projects ?? [makeProject()]}
            initialToolsPages={options.initialToolsPages ?? INITIAL_TOOLS}
            toolsPagesError={options.toolsPagesError ?? null}
            role={options.role ?? "owner"}
            demo={options.demo ?? false}
            onCreateProject={
              options.onCreateProject ??
              (async () => ({ ok: true, projectId: "proj-new" }))
            }
            onDeleteProject={
              options.onDeleteProject ??
              (async () => ({ ok: true, message: "Video project deleted." }))
            }
            onSearchToolsPages={
              options.onSearchToolsPages ??
              (async (input) => ({
                ok: true,
                response: {
                  pathPrefix: input.pathPrefix || "/tools/",
                  totalCount: INITIAL_TOOLS.pages.length,
                  pages: INITIAL_TOOLS.pages,
                },
              }))
            }
          />
        </ToastProvider>
      </LiveContext.Provider>
    </AppRouterContext.Provider>,
  );

  return {
    ...view,
    pushed,
    getRefreshCount: () => refreshCount,
    subscribedEvents: () => [...listeners.keys()],
    emitLive: (name: LiveEventName, body: unknown = {}) => {
      for (const listener of listeners.get(name) ?? []) listener(body);
    },
  };
}

test("formatDurationMs formats milliseconds as mm:ss", () => {
  assert.equal(formatDurationMs(0), "00:00");
  assert.equal(formatDurationMs(65_000), "01:05");
  assert.equal(formatDurationMs(225_000), "03:45");
  assert.equal(formatDurationMs(3_661_000), "61:01");
});

test("launcher filters crawled pages locally and searches GeekAPI by path prefix and query", async () => {
  const searched: SearchToolsPagesInput[] = [];
  renderVideos({
    onSearchToolsPages: async (input) => {
      searched.push(input);
      return {
        ok: true,
        response: {
          pathPrefix: input.pathPrefix ?? "/tools/",
          totalCount: 1,
          pages: [PAGE_TWO],
        },
      };
    },
  });

  // Both pages start visible.
  screen.getByText("Invoice Estimator for Small Businesses");
  screen.getByText("Headline Scorer");

  // Client-side instant filter narrows the displayed list immediately.
  fireEvent.change(screen.getByLabelText("Filter crawled pages"), { target: { value: "headline" } });
  assert.equal(screen.queryByText("Invoice Estimator for Small Businesses"), null);
  screen.getByText("Headline Scorer");

  // Server search sends custom pathPrefix and query.
  fireEvent.change(screen.getByLabelText("Path prefix"), { target: { value: "/tools/marketing/" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Search pages" }));
  });

  assert.deepEqual(searched, [{ pathPrefix: "/tools/marketing/", search: "headline" }]);
  screen.getByText("Headline Scorer");
});

test("selecting a crawled page pre-fills title, creates a project with content angle, and navigates to /videos/[id]", async () => {
  const created: CreateLongFormVideoInput[] = [];
  const { pushed } = renderVideos({
    onCreateProject: async (input) => {
      created.push(input);
      return { ok: true, projectId: "proj-created-99" };
    },
  });

  // Pick the second page.
  fireEvent.click(screen.getByRole("button", { name: /Headline Scorer/ }));

  const titleInput = screen.getByLabelText("Video title") as HTMLInputElement;
  assert.equal(titleInput.value, "Headline Scorer");

  // Override title and pick content angle.
  fireEvent.change(titleInput, { target: { value: "Why Weak Headlines Cost Clicks" } });
  fireEvent.change(screen.getByLabelText("Content angle"), { target: { value: "problem" } });

  const autoCheckbox = screen.getByLabelText("Generate storyboard immediately") as HTMLInputElement;
  assert.equal(autoCheckbox.checked, true);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Create video project" }));
  });

  assert.deepEqual(created, [
    {
      ragProjectId: "rag-1",
      sourcePageId: "page-2",
      sourceUrl: "https://example.com/tools/marketing/headline-scorer",
      sourceTitle: "Why Weak Headlines Cost Clicks",
      contentAngle: "problem",
      autoGenerateStoryboard: true,
    },
  ]);
  assert.deepEqual(pushed, ["/videos/proj-created-99"]);
});

test("when immediate storyboard generation returns a soft warning, project still opens at /videos/[id]", async () => {
  const { pushed } = renderVideos({
    onCreateProject: async () => ({
      ok: true,
      projectId: "proj-soft-warn",
      storyboardError: "Storyboard generation hit the rate limit. Retry inside the studio.",
    }),
  });

  fireEvent.click(screen.getByRole("button", { name: /Invoice Estimator for Small Businesses/ }));

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Create video project" }));
  });

  assert.deepEqual(pushed, ["/videos/proj-soft-warn"]);
  screen.getByText(/Storyboard generation hit the rate limit/);
});

test("project list shows internal /videos/[id] link, status badge, angle badge, mm:ss duration, and YouTube link", () => {
  renderVideos({
    projects: [
      makeProject({
        id: "proj-rendered",
        sourceTitle: "Invoice Estimator Walkthrough",
        contentAngle: "tool_overview",
        status: "rendered",
        durationMs: 225_000,
        youTubeUrl: "https://youtube.com/watch?v=abc123",
      }),
      makeProject({
        id: "proj-demo",
        sourceTitle: "Demo Prize Video",
        contentAngle: "prize",
        status: "demo_preview_only",
        durationMs: null,
        youTubeUrl: null,
      }),
    ],
  });

  const renderedLink = screen.getByRole("link", { name: "Invoice Estimator Walkthrough" });
  assert.equal(renderedLink.getAttribute("href"), "/videos/proj-rendered");
  const renderedCard = renderedLink.closest("article") as HTMLElement;
  within(renderedCard).getByText("Rendered");
  within(renderedCard).getByText("Tool overview");
  within(renderedCard).getByText("03:45");

  const ytLink = within(renderedCard).getByRole("link", { name: "Published on YouTube" });
  assert.equal(ytLink.getAttribute("href"), "https://youtube.com/watch?v=abc123");
  assert.equal(ytLink.getAttribute("rel"), "noopener noreferrer");

  const demoLink = screen.getByRole("link", { name: "Demo Prize Video" });
  assert.equal(demoLink.getAttribute("href"), "/videos/proj-demo");
  const demoCard = demoLink.closest("article") as HTMLElement;
  within(demoCard).getByText("Demo preview only");
  within(demoCard).getByText("Prize");
});

test("deleting a video project requires two-step confirmation before calling onDeleteProject", async () => {
  const deleted: string[] = [];
  renderVideos({
    projects: [makeProject({ id: "proj-del-1", sourceTitle: "Delete Me Video" })],
    onDeleteProject: async (projectId) => {
      deleted.push(projectId);
      return { ok: true, message: "Video project deleted." };
    },
  });

  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  assert.deepEqual(deleted, []);

  // Cancel keeps it.
  fireEvent.click(screen.getByRole("button", { name: "Keep" }));
  assert.equal(screen.queryByRole("button", { name: "Confirm delete" }), null);

  // Confirm deletes it.
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
  });
  assert.deepEqual(deleted, ["proj-del-1"]);
});

test("blocks unsafe non-http(s) youTubeUrl hrefs on project cards", () => {
  renderVideos({
    projects: [
      makeProject({
        id: "proj-unsafe",
        sourceTitle: "Unsafe Link Project",
        youTubeUrl: "javascript:alert(1)",
      }),
    ],
  });

  screen.getByRole("link", { name: "Unsafe Link Project" });
  assert.equal(
    screen.queryByRole("link", { name: "Published on YouTube" }) === null,
    true,
    "expected unsafe javascript: youTubeUrl not to render a link",
  );
});

test("subscribes to video live events without JobProgress heartbeat churn and refreshes router", () => {
  const { subscribedEvents, emitLive, getRefreshCount } = renderVideos();

  const events = subscribedEvents();
  for (const name of [
    "ProjectUpdated",
    "ProjectRemoved",
    "JobQueued",
    "JobClaimed",
    "JobCompleted",
    "JobFailed",
    "JobCancelled",
    "Resync",
    "resync",
  ] as const) {
    assert.ok(events.includes(name), `expected live subscription for ${name}`);
  }
  assert.equal(
    events.includes("JobProgress"),
    false,
    "did not expect VideosIndexClient LiveRefresh to subscribe to JobProgress heartbeats",
  );

  assert.equal(getRefreshCount(), 0);
  act(() => {
    emitLive("ProjectUpdated", { projectId: "proj-1" });
  });
  assert.equal(getRefreshCount(), 1);
});

test("client guest sees read-only notice with create and delete controls hidden, and soft tools error preserves project list", () => {
  renderVideos({
    role: "client_guest",
    toolsPagesError: "No crawled tool pages are available yet.",
    projects: [makeProject({ id: "proj-visible", sourceTitle: "Still Visible Project" })],
  });

  screen.getByText(/read-only access/i);
  assert.equal(screen.queryByRole("button", { name: "Create video project" }), null);
  assert.equal(screen.queryByRole("button", { name: "Delete" }), null);

  // Projects list still renders despite toolsPagesError.
  const projectLink = screen.getByRole("link", { name: "Still Visible Project" });
  assert.equal(projectLink.getAttribute("href"), "/videos/proj-visible");
  const launcherAlert = screen.getByRole("alert");
  within(launcherAlert).getByText("No crawled tool pages are available yet.");
});

test("reviewer and unknown roles are read-only and cannot create or delete video projects", () => {
  for (const role of ["reviewer", "observer"] as const) {
    renderVideos({
      role,
      projects: [makeProject({ id: "proj-ro", sourceTitle: "Read Only Project" })],
    });

    screen.getByText(/read-only access/i);
    assert.equal(screen.queryByRole("button", { name: "Create video project" }), null);
    assert.equal(screen.queryByRole("button", { name: "Delete" }), null);
    cleanup();
  }
});

test("filtering out the selected page disables submission, empty server search clears stale title, and picker uses role group", async () => {
  const created: CreateLongFormVideoInput[] = [];
  renderVideos({
    onCreateProject: async (input) => {
      created.push(input);
      return { ok: true, projectId: "proj-should-not-create" };
    },
    onSearchToolsPages: async (input) => ({
      ok: true,
      response: {
        pathPrefix: input.pathPrefix ?? "/tools/",
        totalCount: 0,
        pages: [],
      },
    }),
  });

  // Picker container uses valid WAI-ARIA role="group" rather than role="listbox".
  screen.getByRole("group", { name: "Crawled tool pages" });
  assert.equal(screen.queryByRole("listbox", { name: "Crawled tool pages" }), null);

  // Page one is initially selected; filtering to "headline" hides page one.
  fireEvent.change(screen.getByLabelText("Filter crawled pages"), { target: { value: "headline" } });
  const createButton = screen.getByRole("button", { name: "Create video project" }) as HTMLButtonElement;
  assert.equal(createButton.disabled, true);
  assert.equal(created.length, 0);

  // Selecting the visible second page re-enables creation and updates the title.
  fireEvent.click(screen.getByRole("button", { name: /Headline Scorer/ }));
  assert.equal((screen.getByLabelText("Video title") as HTMLInputElement).value, "Headline Scorer");
  assert.equal(createButton.disabled, false);

  // An empty server search clears both selection and stale title override.
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Search pages" }));
  });
  assert.equal((screen.getByLabelText("Video title") as HTMLInputElement).value, "");
  assert.equal(createButton.disabled, true);
});
