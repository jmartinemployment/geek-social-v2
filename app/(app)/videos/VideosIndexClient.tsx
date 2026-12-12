"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import {
  Badge,
  ErrorNote,
  Notice,
  Panel,
  buttonClass,
  counted,
  fieldClass,
  labelClass,
  type BadgeTone,
} from "@/components/ui";
import type { LiveEventName } from "@/components/LiveProvider";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";
import {
  VIDEO_CONTENT_ANGLES,
  type ToolsPagesResponse,
  type VideoContentAngle,
  type VideoProject,
  type VideoProjectStatus,
  type VideoToolsPage,
} from "@/lib/geekapi/video/types";

export interface CreateLongFormVideoInput {
  ragProjectId: string | null;
  sourcePageId: string;
  sourceUrl: string;
  sourceTitle: string;
  contentAngle: VideoContentAngle;
  autoGenerateStoryboard: boolean;
}

export type CreateLongFormVideoResult =
  | { ok: true; projectId: string; storyboardError?: string }
  | { ok: false; error: string };

export interface SearchToolsPagesInput {
  pathPrefix?: string;
  search?: string;
}

export type SearchToolsPagesResult =
  | { ok: true; response: ToolsPagesResponse }
  | { ok: false; error: string };

export type VideoActionResult = { ok: true; message?: string } | { ok: false; error: string };

const VIDEO_LIVE_EVENTS: LiveEventName[] = [
  "ProjectUpdated",
  "ProjectRemoved",
  "JobQueued",
  "JobClaimed",
  "JobCompleted",
  "JobFailed",
  "JobCancelled",
  "Resync",
];

const PATH_PREFIX_PRESETS = ["/tools/", "/tools/marketing/", "/"] as const;

const CONTENT_ANGLE_LABELS: Record<VideoContentAngle, string> = {
  tool_overview: "Tool overview",
  problem: "Problem",
  prize: "Prize",
  news: "News",
};

const PROJECT_STATUS_META: Record<VideoProjectStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  scripting: { label: "Scripting", tone: "busy" },
  storyboard_ready: { label: "Storyboard ready", tone: "busy" },
  queued: { label: "Queued", tone: "warn" },
  rendering: { label: "Rendering", tone: "busy" },
  rendered: { label: "Rendered", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  demo_preview_only: { label: "Demo preview only", tone: "warn" },
};

export function formatDurationMs(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function displayUrlPath(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

function ProjectCard({
  project,
  editable,
  onDeleteProject,
}: {
  project: VideoProject;
  editable: boolean;
  onDeleteProject: (projectId: string) => Promise<VideoActionResult>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();
  const toast = useToast();

  const statusMeta = PROJECT_STATUS_META[project.status];
  const angleLabel = CONTENT_ANGLE_LABELS[project.contentAngle];
  const safeYouTubeUrl = safeHttpUrl(project.youTubeUrl);

  const handleConfirmDelete = () =>
    startDelete(async () => {
      setError(null);
      const answer = await onDeleteProject(project.id);
      if (answer.ok) {
        toast.success(answer.message ?? "Video project deleted.");
      } else {
        setError(answer.error);
      }
      setConfirming(false);
    });

  return (
    <article className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-white p-5 shadow-2xs transition-colors hover:border-slate-300">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
            <Badge tone="neutral">{angleLabel}</Badge>
            {project.durationMs != null ? (
              <Badge tone="neutral">{formatDurationMs(project.durationMs)}</Badge>
            ) : null}
          </div>
          {safeYouTubeUrl ? (
            <a
              href={safeYouTubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-full bg-status-good-bg px-2.5 py-0.5 text-xs font-semibold text-status-good ring-1 ring-inset ring-status-good/20 hover:underline"
            >
              Published on YouTube
            </a>
          ) : null}
        </div>

        <div className="space-y-1">
          <h3 className="font-heading text-base font-bold leading-snug text-navy">
            <Link
              href={`/videos/${project.id}`}
              className="underline-offset-4 hover:text-orange hover:underline"
            >
              {project.sourceTitle}
            </Link>
          </h3>
          {project.sourceUrl ? (
            <p className="m-0 break-all font-mono text-xs text-soft">{project.sourceUrl}</p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2 border-t border-line/80 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-soft">
            Updated <Time value={project.updatedAt} />
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/videos/${project.id}`} className={`${buttonClass.secondary} no-underline`}>
              Open studio
            </Link>

            {editable ? (
              confirming ? (
                <>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className={buttonClass.danger}
                  >
                    {deleting ? "Deleting..." : "Confirm delete"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    disabled={deleting}
                    className={buttonClass.quiet}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={deleting}
                  className={buttonClass.danger}
                >
                  Delete
                </button>
              )
            ) : null}
          </div>
        </div>

        {error ? <ErrorNote message={error} /> : null}
      </div>
    </article>
  );
}

export function VideosIndexClient({
  projects,
  initialToolsPages,
  toolsPagesError,
  role,
  demo,
  onCreateProject,
  onDeleteProject,
  onSearchToolsPages,
}: {
  projects: VideoProject[];
  initialToolsPages: ToolsPagesResponse;
  toolsPagesError: string | null;
  role: string;
  demo: boolean;
  onCreateProject: (input: CreateLongFormVideoInput) => Promise<CreateLongFormVideoResult>;
  onDeleteProject: (projectId: string) => Promise<VideoActionResult>;
  onSearchToolsPages: (input: SearchToolsPagesInput) => Promise<SearchToolsPagesResult>;
}) {
  const router = useRouter();
  const toast = useToast();
  const editable = canEditDrafts(role);

  const [pathPrefix, setPathPrefix] = useState(initialToolsPages.pathPrefix || "/tools/");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadedPages, setLoadedPages] = useState<VideoToolsPage[]>(initialToolsPages.pages);
  const [loadedTotal, setLoadedTotal] = useState(initialToolsPages.totalCount);
  const [loadedPrefix, setLoadedPrefix] = useState(initialToolsPages.pathPrefix || "/tools/");
  const [pickerError, setPickerError] = useState<string | null>(toolsPagesError);

  const [selectedPageId, setSelectedPageId] = useState<string>(
    initialToolsPages.pages[0]?.sitePageId ?? "",
  );
  const [titleOverride, setTitleOverride] = useState<string>(
    initialToolsPages.pages[0]?.title ?? "",
  );
  const [contentAngle, setContentAngle] = useState<VideoContentAngle>("tool_overview");
  const [autoGenerateStoryboard, setAutoGenerateStoryboard] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);

  const [searching, startSearch] = useTransition();
  const [creating, startCreate] = useTransition();

  const filteredPages = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return loadedPages;
    return loadedPages.filter(
      (page) =>
        page.title.toLowerCase().includes(query) ||
        page.url.toLowerCase().includes(query) ||
        page.section.toLowerCase().includes(query),
    );
  }, [loadedPages, searchQuery]);

  const selectedPage = useMemo(
    () => filteredPages.find((page) => page.sitePageId === selectedPageId) ?? null,
    [filteredPages, selectedPageId],
  );

  const handleSelectPage = (page: VideoToolsPage) => {
    setSelectedPageId(page.sitePageId);
    setTitleOverride(page.title);
    setCreateError(null);
  };

  const runServerSearch = (nextPrefix: string, nextSearch: string) => {
    startSearch(async () => {
      setPickerError(null);
      const answer = await onSearchToolsPages({
        pathPrefix: nextPrefix.trim() || "/tools/",
        search: nextSearch.trim() || undefined,
      });
      if (!answer.ok) {
        setPickerError(answer.error);
        return;
      }
      setLoadedPages(answer.response.pages);
      setLoadedTotal(answer.response.totalCount);
      setLoadedPrefix(answer.response.pathPrefix);
      if (answer.response.pages.length > 0) {
        const stillPresent = answer.response.pages.find(
          (page) => page.sitePageId === selectedPageId,
        );
        if (!stillPresent) {
          setSelectedPageId(answer.response.pages[0].sitePageId);
          setTitleOverride(answer.response.pages[0].title);
        }
      } else {
        setSelectedPageId("");
        setTitleOverride("");
      }
    });
  };

  const submitCreate = () => {
    if (!editable || !selectedPage) return;

    const trimmedTitle = titleOverride.trim();
    if (!trimmedTitle) {
      setCreateError("Enter a title for the video project.");
      return;
    }

    startCreate(async () => {
      setCreateError(null);
      const answer = await onCreateProject({
        ragProjectId: selectedPage.ragProjectId,
        sourcePageId: selectedPage.sitePageId,
        sourceUrl: selectedPage.url,
        sourceTitle: trimmedTitle,
        contentAngle,
        autoGenerateStoryboard,
      });
      if (!answer.ok) {
        setCreateError(answer.error);
        return;
      }
      if (answer.storyboardError) {
        toast.info(`Project created, but storyboard generation needs attention: ${answer.storyboardError}`);
      } else {
        toast.success("Video project created.");
      }
      router.push(`/videos/${answer.projectId}`);
    });
  };

  const handleCreateSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitCreate();
  };

  return (
    <div className="space-y-6">
      <LiveRefresh events={VIDEO_LIVE_EVENTS} />

      {demo ? (
        <Notice tone="info">
          Demo workspace mode is active. Video storyboards and previews work here, while live rendering and YouTube publishing stay disabled for demo accounts.
        </Notice>
      ) : null}

      <Panel
        title="Create long-form video from a crawled page"
        help={
          editable
            ? "Pick any crawled page under your chosen path prefix, select the angle, and open the storyboard studio directly inside this workspace."
            : undefined
        }
      >
        <div className="space-y-5">
          {!editable ? (
            <Notice tone="info">
              Signed in as {roleLabel(role)} with read-only access. You can browse video projects below, while editors, admins, and owners create or remove projects.
            </Notice>
          ) : null}

          {pickerError ? <ErrorNote message={pickerError} /> : null}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                <div className="space-y-1">
                  <label htmlFor="videos-path-prefix" className={labelClass}>
                    Path prefix
                  </label>
                  <input
                    id="videos-path-prefix"
                    type="text"
                    value={pathPrefix}
                    onChange={(event) => setPathPrefix(event.currentTarget.value)}
                    placeholder="/tools/"
                    className={`${fieldClass} font-mono text-sm`}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="videos-page-filter" className={labelClass}>
                    Filter crawled pages
                  </label>
                  <input
                    id="videos-page-filter"
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.currentTarget.value)}
                    placeholder="Filter by title, URL, or section"
                    className={fieldClass}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => runServerSearch(pathPrefix, searchQuery)}
                  disabled={searching}
                  className={buttonClass.secondary}
                >
                  {searching ? "Searching..." : "Search pages"}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>Quick prefixes:</span>
                  {PATH_PREFIX_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setPathPrefix(preset);
                        runServerSearch(preset, searchQuery);
                      }}
                      disabled={searching}
                      className={
                        loadedPrefix === preset
                          ? "rounded-md border border-navy bg-navy px-2 py-0.5 font-mono text-xs font-semibold text-white"
                          : "rounded-md border border-slate-300 bg-white px-2 py-0.5 font-mono text-xs text-navy hover:bg-slate-50"
                      }
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <span>
                  Showing {counted(filteredPages.length, "page")} of {loadedTotal} under{" "}
                  <code className="font-mono text-navy">{loadedPrefix}</code>
                </span>
              </div>

              {filteredPages.length === 0 ? (
                <Notice tone="info">
                  No crawled pages match the current filter. Adjust the search terms or query a broader path prefix.
                </Notice>
              ) : (
                <div
                  role="group"
                  aria-label="Crawled tool pages"
                  className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-line bg-ground p-2"
                >
                  {filteredPages.map((page) => {
                    const selected = page.sitePageId === selectedPageId;
                    return (
                      <button
                        key={page.sitePageId}
                        type="button"
                        onClick={() => handleSelectPage(page)}
                        aria-pressed={selected}
                        className={`flex w-full flex-col gap-1 rounded-lg border p-3 text-left transition-colors ${
                          selected
                            ? "border-orange bg-white ring-2 ring-orange/20"
                            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-navy">{page.title}</span>
                          <Badge tone={selected ? "busy" : "neutral"}>{page.section || "page"}</Badge>
                        </div>
                        <span className="break-all font-mono text-xs text-soft">
                          {displayUrlPath(page.url)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form
              onSubmit={handleCreateSubmit}
              className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-ground p-4"
            >
              <fieldset disabled={!editable || creating} className="space-y-4 disabled:opacity-75">
                <div className="space-y-1">
                  <label htmlFor="videos-source-title" className={labelClass}>
                    Video title
                  </label>
                  <input
                    id="videos-source-title"
                    type="text"
                    required
                    maxLength={160}
                    value={titleOverride}
                    onChange={(event) => setTitleOverride(event.currentTarget.value)}
                    placeholder="Select a crawled page to pre-fill the title"
                    className={fieldClass}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="videos-content-angle" className={labelClass}>
                    Content angle
                  </label>
                  <select
                    id="videos-content-angle"
                    value={contentAngle}
                    onChange={(event) => setContentAngle(event.currentTarget.value as VideoContentAngle)}
                    className={fieldClass}
                  >
                    {VIDEO_CONTENT_ANGLES.map((angle) => (
                      <option key={angle} value={angle}>
                        {CONTENT_ANGLE_LABELS[angle]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-start gap-2.5 text-sm text-navy">
                  <input
                    id="videos-auto-generate-storyboard"
                    type="checkbox"
                    checked={autoGenerateStoryboard}
                    aria-describedby="videos-auto-generate-storyboard-help"
                    onChange={(event) => setAutoGenerateStoryboard(event.currentTarget.checked)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange/30"
                  />
                  <div className="space-y-0.5">
                    <label
                      htmlFor="videos-auto-generate-storyboard"
                      className="block font-semibold text-navy"
                    >
                      Generate storyboard immediately
                    </label>
                    <p id="videos-auto-generate-storyboard-help" className="m-0 text-xs text-soft">
                      Drafts grounded scenes right after creating the project. If generation hits a rate limit, the project still opens so you can retry.
                    </p>
                  </div>
                </div>

                {selectedPage ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-soft">
                    <span className="font-semibold text-navy">Selected source:</span>{" "}
                    <span className="break-all font-mono">{selectedPage.url}</span>
                  </div>
                ) : (
                  <p className="m-0 text-xs text-soft">
                    Select a crawled page on the left to ground the storyboard.
                  </p>
                )}
              </fieldset>

              {createError ? <ErrorNote message={createError} /> : null}

              {editable ? (
                <button
                  type="button"
                  onClick={submitCreate}
                  disabled={creating || !selectedPage || !titleOverride.trim()}
                  className={buttonClass.primary}
                >
                  {creating ? "Creating video project..." : "Create video project"}
                </button>
              ) : null}
            </form>
          </div>
        </div>
      </Panel>

      <Panel
        title={`Video projects (${counted(projects.length, "project")})`}
        help="Project statuses and render milestones update live over your workspace stream with zero polling."
      >
        {projects.length === 0 ? (
          <Notice tone="info">
            No video projects exist in this workspace yet. Pick a crawled page above to create your first grounded long-form video.
          </Notice>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                editable={editable}
                onDeleteProject={onDeleteProject}
              />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
