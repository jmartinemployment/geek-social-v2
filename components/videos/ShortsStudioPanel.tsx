"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useLiveEvent, type LiveEventName } from "@/components/LiveProvider";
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
import type { RenderJobActionResult } from "@/components/videos/RenderProgressPanel";
import {
  ShortDraftsModal,
  type CreateShortDraftsActionResult,
} from "@/components/videos/ShortDraftsModal";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";
import {
  RENDER_JOB_STATUSES,
  VIDEO_SHORT_STATUSES,
  type CreateShortDraftsInput,
  type PlanVideoShortsInput,
  type PlannedShortsResult,
  type RenderJob,
  type RenderJobStatus,
  type UpdateVideoShortInput,
  type VideoProject,
  type VideoShort,
  type VideoShortCropMode,
  type VideoShortStatus,
  type VideoStoryboard,
} from "@/lib/geekapi/video/types";

export type { CreateShortDraftsActionResult };

export type PlanShortsActionResult =
  | { ok: true; result: PlannedShortsResult }
  | { ok: false; error: string; code?: string | null; status?: number };

export type UpdateShortActionResult =
  | { ok: true; short: VideoShort }
  | { ok: false; conflict: boolean; error: string; code?: string | null; status?: number };

export type DeleteShortActionResult =
  | { ok: true; deleted: boolean }
  | { ok: false; error: string; code?: string | null; status?: number };

export interface ShortsStudioPanelProps {
  project: VideoProject;
  storyboard: VideoStoryboard | null;
  initialShorts: VideoShort[];
  initialJobs: RenderJob[];
  jobsLoadError?: string | null;
  shortsLoadError?: string | null;
  role: string;
  demo?: boolean;
  onPlanShorts: (
    projectId: string,
    input?: PlanVideoShortsInput,
  ) => Promise<PlanShortsActionResult>;
  onUpdateShort: (
    projectId: string,
    shortId: string,
    input: UpdateVideoShortInput,
  ) => Promise<UpdateShortActionResult>;
  onDeleteShort: (
    projectId: string,
    shortId: string,
  ) => Promise<DeleteShortActionResult>;
  onRenderShort: (
    projectId: string,
    shortId: string,
    scenePadMs?: number,
  ) => Promise<RenderJobActionResult>;
  onCancelJob: (
    projectId: string,
    jobId: string,
  ) => Promise<RenderJobActionResult>;
  onCreateShortDrafts?: (
    projectId: string,
    shortId: string,
    input?: CreateShortDraftsInput,
  ) => Promise<CreateShortDraftsActionResult>;
  renderSendToPlannerButton?: (short: VideoShort) => React.ReactNode;
  onShortsChange?: (shorts: VideoShort[]) => void;
  onDirtyChange?: (hasDirtyShorts: boolean) => void;
}

export const CAPTION_STYLE_OPTIONS = [
  { value: "word_highlight", label: "Word highlight" },
  { value: "bold_boxed", label: "Bold boxed" },
  { value: "clean_lower_third", label: "Clean lower third" },
  { value: "none", label: "None" },
] as const;

const NATIVE_CROP_OPTIONS: ReadonlyArray<{ value: VideoShortCropMode; label: string }> = [
  { value: "native_vertical", label: "Native vertical (9:16)" },
];

const VIDEO_CROP_OPTIONS: ReadonlyArray<{ value: VideoShortCropMode; label: string }> = [
  { value: "center_reframe", label: "Center reframe" },
  { value: "branded_split", label: "Branded split" },
];

const SHORT_STATUS_META: Record<VideoShortStatus, { label: string; tone: BadgeTone }> = {
  planned: { label: "Planned", tone: "neutral" },
  queued: { label: "Queued", tone: "warn" },
  rendering: { label: "Rendering", tone: "busy" },
  rendered: { label: "Rendered", tone: "good" },
  source_changed: { label: "Source changed", tone: "warn" },
  failed: { label: "Failed", tone: "bad" },
};

const JOB_STATUS_META: Record<RenderJobStatus, { label: string; tone: BadgeTone }> = {
  queued: { label: "Queued", tone: "warn" },
  claimed: { label: "Claimed", tone: "busy" },
  generating_speech: { label: "Generating speech", tone: "busy" },
  assembling: { label: "Assembling", tone: "busy" },
  exporting: { label: "Exporting", tone: "busy" },
  uploading: { label: "Uploading", tone: "busy" },
  ready: { label: "Ready", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const ACTIVE_JOB_STATUSES = new Set<RenderJobStatus>([
  "queued",
  "claimed",
  "generating_speech",
  "assembling",
  "exporting",
  "uploading",
]);

const KNOWN_JOB_STATUSES = new Set<string>(RENDER_JOB_STATUSES);
const KNOWN_SHORT_STATUSES = new Set<string>(VIDEO_SHORT_STATUSES);

const DEFAULT_SCENE_PAD_MS = 300;
const MIN_SCENE_PAD_MS = 0;
const MAX_SCENE_PAD_MS = 60000;

const EM_DASH_PATTERN = /\u2014/;
const EN_DASH_PATTERN = /\u2013/;
const ABBREVIATED_BUSINESS_PATTERN = /\bsmbs?\b/i;

interface ShortFormDraft {
  title: string;
  hookText: string;
  sceneIds: string[];
  cropMode: VideoShortCropMode;
  captionStyle: string;
  ctaText: string;
  baseUpdatedAt: string;
  dirty: boolean;
}

interface ShortJobDisplay {
  id: string;
  videoShortId: string;
  status: RenderJobStatus;
  progressPct: number;
  outputMediaId: string | null;
  thumbnailMediaId: string | null;
  localProjectPath: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

interface ParsedShortEvent {
  projectId: string | null;
  shortId: string | null;
  jobId: string | null;
  jobType: string | null;
  status: string | null;
  progressPct: number | null;
  outputMediaId: string | null;
  localProjectPath: string | null;
  errorMessage: string | null;
}

function toShortDraft(short: VideoShort): ShortFormDraft {
  return {
    title: short.title,
    hookText: short.hookText,
    sceneIds: [...short.sceneIds],
    cropMode: short.cropMode,
    captionStyle: short.captionStyle || "word_highlight",
    ctaText: short.ctaText ?? "",
    baseUpdatedAt: short.updatedAt,
    dirty: false,
  };
}

function buildDraftMap(
  shorts: VideoShort[],
  previous?: Record<string, ShortFormDraft>,
): Record<string, ShortFormDraft> {
  const next: Record<string, ShortFormDraft> = {};
  for (const short of shorts) {
    const existing = previous?.[short.id];
    if (existing?.dirty) {
      next[short.id] = existing;
    } else {
      next[short.id] = toShortDraft(short);
    }
  }
  return next;
}

function toShortJobDisplay(job: RenderJob): ShortJobDisplay | null {
  if (!job.videoShortId || job.jobType === "preview_frame") return null;
  return {
    id: job.id,
    videoShortId: job.videoShortId,
    status: job.status,
    progressPct: job.progressPct,
    outputMediaId: job.outputMediaId ?? null,
    thumbnailMediaId: job.thumbnailMediaId ?? null,
    localProjectPath: job.localProjectPath ?? null,
    errorMessage: job.errorMessage ?? null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    completedAt: job.completedAt ?? null,
  };
}

function sortJobsNewestFirst(items: ShortJobDisplay[]): ShortJobDisplay[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function parseShortEvent(body: unknown): ParsedShortEvent | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const str = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : null;
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, Math.min(100, Math.round(value)))
      : null;

  return {
    projectId: str(record.projectId),
    shortId: str(record.shortId),
    jobId: str(record.jobId),
    jobType: str(record.jobType),
    status: str(record.status),
    progressPct: num(record.progressPct),
    outputMediaId: str(record.outputMediaId),
    localProjectPath: str(record.localProjectPath),
    errorMessage: str(record.errorMessage),
  };
}

function isRenderJobStatus(value: string | null): value is RenderJobStatus {
  return value !== null && KNOWN_JOB_STATUSES.has(value);
}

function isVideoShortStatus(value: string | null): value is VideoShortStatus {
  return value !== null && KNOWN_SHORT_STATUSES.has(value);
}

function defaultJobStatusForEvent(eventName: LiveEventName): RenderJobStatus | null {
  switch (eventName) {
    case "JobQueued":
      return "queued";
    case "JobClaimed":
      return "claimed";
    case "JobCompleted":
      return "ready";
    case "JobFailed":
      return "failed";
    case "JobCancelled":
      return "cancelled";
    default:
      return null;
  }
}

function clampScenePadMs(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_SCENE_PAD_MS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_SCENE_PAD_MS;
  return Math.max(MIN_SCENE_PAD_MS, Math.min(MAX_SCENE_PAD_MS, parsed));
}

function detectCopyHints(values: string[]): string[] {
  let hasEmDash = false;
  let hasEnDash = false;
  let hasAbbreviation = false;

  for (const value of values) {
    if (EM_DASH_PATTERN.test(value)) hasEmDash = true;
    if (EN_DASH_PATTERN.test(value)) hasEnDash = true;
    if (ABBREVIATED_BUSINESS_PATTERN.test(value)) hasAbbreviation = true;
  }

  const hints: string[] = [];
  if (hasEmDash) {
    hints.push("Avoid em dashes in Short copy. Use commas, colons, or separate sentences instead.");
  }
  if (hasEnDash) {
    hints.push("Avoid en dashes in Short copy. Use hyphens or full words instead.");
  }
  if (hasAbbreviation) {
    hints.push('Write "small businesses" in full rather than using the abbreviation.');
  }
  return hints;
}

function mergePlannedShorts(
  existing: VideoShort[],
  incoming: VideoShort[],
  replaceExistingPlanned: boolean,
): VideoShort[] {
  const incomingIds = new Set(incoming.map((item) => item.id));
  const kept = existing.filter((item) => {
    if (incomingIds.has(item.id)) return false;
    if (replaceExistingPlanned && item.status === "planned") return false;
    return true;
  });
  return [...kept, ...incoming];
}

export function ShortsStudioPanel({
  project,
  storyboard,
  initialShorts,
  initialJobs,
  jobsLoadError = null,
  shortsLoadError = null,
  role,
  demo = false,
  onPlanShorts,
  onUpdateShort,
  onDeleteShort,
  onRenderShort,
  onCancelJob,
  onCreateShortDrafts,
  renderSendToPlannerButton,
  onShortsChange,
  onDirtyChange,
}: ShortsStudioPanelProps) {
  const router = useRouter();
  const toast = useToast();
  const editable = canEditDrafts(role);

  const [shorts, setShorts] = useState<VideoShort[]>(initialShorts);
  const [draftsById, setDraftsById] = useState<Record<string, ShortFormDraft>>(() =>
    buildDraftMap(initialShorts),
  );
  const [jobs, setJobs] = useState<ShortJobDisplay[]>(() =>
    sortJobsNewestFirst(
      initialJobs
        .map(toShortJobDisplay)
        .filter((item): item is ShortJobDisplay => item !== null),
    ),
  );
  const [prevPropShorts, setPrevPropShorts] = useState<VideoShort[]>(initialShorts);
  const [prevPropJobs, setPrevPropJobs] = useState<RenderJob[]>(initialJobs);
  const [prevSyncedShorts, setPrevSyncedShorts] = useState<VideoShort[]>(initialShorts);

  const [planCaptionStyle, setPlanCaptionStyle] = useState<string>("word_highlight");
  const [replaceExistingPlanned, setReplaceExistingPlanned] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [demoServerRefusal, setDemoServerRefusal] = useState(false);

  const [scenePadById, setScenePadById] = useState<Record<string, string>>({});
  const [conflictById, setConflictById] = useState<Record<string, string>>({});
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [activeSavingId, setActiveSavingId] = useState<string | null>(null);
  const [activeDeletingId, setActiveDeletingId] = useState<string | null>(null);
  const [activeRenderingId, setActiveRenderingId] = useState<string | null>(null);
  const [activeCancellingJobId, setActiveCancellingJobId] = useState<string | null>(null);

  const [planning, startPlan] = useTransition();
  const [saving, startSave] = useTransition();
  const [deleting, startDelete] = useTransition();
  const [rendering, startRender] = useTransition();
  const [cancelling, startCancel] = useTransition();

  if (initialShorts !== prevPropShorts) {
    setPrevPropShorts(initialShorts);
    const transientEmptyFailure =
      initialShorts.length === 0 && shorts.length > 0 && Boolean(shortsLoadError);
    if (!transientEmptyFailure) {
      setShorts(initialShorts);
      setDraftsById((prev) => buildDraftMap(initialShorts, prev));
    }
  }

  if (initialJobs !== prevPropJobs) {
    setPrevPropJobs(initialJobs);
    const transientEmptyJobsFailure =
      initialJobs.length === 0 && jobs.length > 0 && Boolean(jobsLoadError);
    if (!transientEmptyJobsFailure) {
      setJobs(
        sortJobsNewestFirst(
          initialJobs
            .map(toShortJobDisplay)
            .filter((item): item is ShortJobDisplay => item !== null),
        ),
      );
    }
  }

  if (shorts !== prevSyncedShorts) {
    setPrevSyncedShorts(shorts);
    setDraftsById((prev) => buildDraftMap(shorts, prev));
  }

  const hasDirtyShorts = useMemo(
    () => shorts.some((short) => Boolean(draftsById[short.id]?.dirty)),
    [shorts, draftsById],
  );

  useEffect(() => {
    onDirtyChange?.(hasDirtyShorts);
  }, [hasDirtyShorts, onDirtyChange]);

  useEffect(() => {
    onShortsChange?.(shorts);
  }, [shorts, onShortsChange]);

  const applyShortJobEvent = useCallback(
    (eventName: LiveEventName, rawBody: unknown) => {
      const parsed = parseShortEvent(rawBody);
      if (!parsed || !parsed.projectId || parsed.projectId !== project.id) return;
      if (!parsed.shortId) return;
      if (
        parsed.jobType &&
        parsed.jobType !== "short_repurpose"
      ) {
        return;
      }

      const targetShortId = parsed.shortId;
      const resolvedStatus = isRenderJobStatus(parsed.status)
        ? parsed.status
        : defaultJobStatusForEvent(eventName);

      if (parsed.jobId && resolvedStatus) {
        const nowIso = new Date().toISOString();
        setJobs((prev) => {
          const idx = prev.findIndex((item) => item.id === parsed.jobId);
          if (idx >= 0) {
            const current = prev[idx];
            const updated: ShortJobDisplay = {
              ...current,
              status: resolvedStatus,
              progressPct:
                parsed.progressPct !== null
                  ? parsed.progressPct
                  : resolvedStatus === "ready"
                    ? 100
                    : current.progressPct,
              outputMediaId: parsed.outputMediaId ?? current.outputMediaId,
              localProjectPath: parsed.localProjectPath ?? current.localProjectPath,
              errorMessage:
                resolvedStatus === "failed"
                  ? (parsed.errorMessage ?? current.errorMessage)
                  : current.errorMessage,
              updatedAt: nowIso,
              completedAt:
                resolvedStatus === "ready" ||
                resolvedStatus === "failed" ||
                resolvedStatus === "cancelled"
                  ? nowIso
                  : current.completedAt,
            };
            const next = [...prev];
            next[idx] = updated;
            return next;
          }

          const synthetic: ShortJobDisplay = {
            id: parsed.jobId!,
            videoShortId: targetShortId,
            status: resolvedStatus,
            progressPct:
              parsed.progressPct !== null
                ? parsed.progressPct
                : resolvedStatus === "ready"
                  ? 100
                  : 0,
            outputMediaId: parsed.outputMediaId,
            thumbnailMediaId: null,
            localProjectPath: parsed.localProjectPath,
            errorMessage: parsed.errorMessage,
            createdAt: nowIso,
            updatedAt: nowIso,
            completedAt:
              resolvedStatus === "ready" ||
              resolvedStatus === "failed" ||
              resolvedStatus === "cancelled"
                ? nowIso
                : null,
          };
          return [synthetic, ...prev];
        });
      }

      setShorts((prev) => {
        let changed = false;
        const next = prev.map((short) => {
          if (short.id !== targetShortId) return short;
          let nextStatus: VideoShortStatus = short.status;
          if (eventName === "JobQueued") {
            nextStatus = "queued";
          } else if (eventName === "JobClaimed" || eventName === "JobProgress") {
            nextStatus = "rendering";
          } else if (eventName === "JobCompleted") {
            nextStatus = "rendered";
          } else if (eventName === "JobFailed") {
            nextStatus = "failed";
          } else if (eventName === "JobCancelled") {
            nextStatus = short.outputMediaId ? "rendered" : "planned";
          }
          const nextOutputMediaId =
            eventName === "JobCompleted" && parsed.outputMediaId
              ? parsed.outputMediaId
              : short.outputMediaId;
          const nextLocalProjectPath =
            parsed.localProjectPath ?? short.localProjectPath;
          if (
            nextStatus === short.status &&
            nextOutputMediaId === short.outputMediaId &&
            nextLocalProjectPath === short.localProjectPath
          ) {
            return short;
          }
          changed = true;
          return {
            ...short,
            status: nextStatus,
            outputMediaId: nextOutputMediaId,
            localProjectPath: nextLocalProjectPath,
          };
        });
        return changed ? next : prev;
      });
    },
    [project.id],
  );

  const handleShortUpdatedEvent = useCallback(
    (rawBody: unknown) => {
      const parsed = parseShortEvent(rawBody);
      if (!parsed || parsed.projectId !== project.id || !parsed.shortId) return;
      const targetShortId = parsed.shortId;
      const nextStatus = isVideoShortStatus(parsed.status) ? parsed.status : undefined;
      if (!nextStatus && !parsed.outputMediaId && !parsed.localProjectPath) return;

      setShorts((prev) => {
        let changed = false;
        const next = prev.map((short) => {
          if (short.id !== targetShortId) return short;
          const updated: VideoShort = {
            ...short,
            ...(nextStatus ? { status: nextStatus } : {}),
            ...(parsed.outputMediaId ? { outputMediaId: parsed.outputMediaId } : {}),
            ...(parsed.localProjectPath ? { localProjectPath: parsed.localProjectPath } : {}),
          };
          if (
            updated.status === short.status &&
            updated.outputMediaId === short.outputMediaId &&
            updated.localProjectPath === short.localProjectPath
          ) {
            return short;
          }
          changed = true;
          return updated;
        });
        return changed ? next : prev;
      });
    },
    [project.id],
  );

  const handleShortRemovedEvent = useCallback(
    (rawBody: unknown) => {
      const parsed = parseShortEvent(rawBody);
      if (!parsed || parsed.projectId !== project.id || !parsed.shortId) return;
      const targetShortId = parsed.shortId;

      setShorts((prev) => {
        const next = prev.filter((short) => short.id !== targetShortId);
        return next.length !== prev.length ? next : prev;
      });
      setDraftsById((prev) => {
        if (!(targetShortId in prev)) return prev;
        const next = { ...prev };
        delete next[targetShortId];
        return next;
      });
    },
    [project.id],
  );

  useLiveEvent("JobQueued", (body) => applyShortJobEvent("JobQueued", body));
  useLiveEvent("JobClaimed", (body) => applyShortJobEvent("JobClaimed", body));
  useLiveEvent("JobProgress", (body) => applyShortJobEvent("JobProgress", body));
  useLiveEvent("JobCompleted", (body) => applyShortJobEvent("JobCompleted", body));
  useLiveEvent("JobFailed", (body) => applyShortJobEvent("JobFailed", body));
  useLiveEvent("JobCancelled", (body) => applyShortJobEvent("JobCancelled", body));
  useLiveEvent("ShortUpdated", handleShortUpdatedEvent);
  useLiveEvent("ShortRemoved", handleShortRemovedEvent);

  const scenes = useMemo(() => storyboard?.scenes ?? [], [storyboard]);
  const candidateScenes = useMemo(
    () => scenes.filter((scene) => Boolean(scene.shortCandidate)),
    [scenes],
  );

  const demoBlocked = demo || project.status === "demo_preview_only" || demoServerRefusal;
  const blockerErrorCount = storyboard?.guardrailReport.errorCount ?? 0;

  const renderedCount = useMemo(
    () => shorts.filter((short) => Boolean(short.outputMediaId) && short.status !== "source_changed").length,
    [shorts],
  );
  const sourceChangedCount = useMemo(
    () => shorts.filter((short) => short.status === "source_changed").length,
    [shorts],
  );

  const planDisabledReason = useMemo(() => {
    if (!editable) {
      return "Read-only role. Editors, admins, and owners can plan native 9:16 Shorts.";
    }
    if (!storyboard || scenes.length === 0) {
      return "Generate or save a storyboard with at least one scene before planning native 9:16 Shorts.";
    }
    return null;
  }, [editable, storyboard, scenes.length]);

  const updateDraft = (short: VideoShort, patch: Partial<ShortFormDraft>) => {
    setDraftsById((prev) => {
      const current = prev[short.id] ?? toShortDraft(short);
      return {
        ...prev,
        [short.id]: {
          ...current,
          ...patch,
          dirty: true,
        },
      };
    });
    setErrorById((prev) => {
      if (!(short.id in prev)) return prev;
      const next = { ...prev };
      delete next[short.id];
      return next;
    });
  };

  const toggleSceneSelection = (short: VideoShort, sceneId: string) => {
    const current = draftsById[short.id] ?? toShortDraft(short);
    const exists = current.sceneIds.includes(sceneId);
    const nextSceneIds = exists
      ? current.sceneIds.filter((id) => id !== sceneId)
      : [...current.sceneIds, sceneId];
    updateDraft(short, { sceneIds: nextSceneIds });
  };

  const handlePlanShorts = () => {
    if (!editable || planDisabledReason || planning) return;
    const captionStyle = planCaptionStyle;
    const shouldReplace = replaceExistingPlanned;
    startPlan(async () => {
      setPlanError(null);
      const result = await onPlanShorts(project.id, {
        captionStyle,
        replaceExistingPlanned: shouldReplace,
      });
      if (!result.ok) {
        setPlanError(result.error);
        return;
      }
      const incomingShorts = result.result.shorts;
      setShorts((prev) => mergePlannedShorts(prev, incomingShorts, shouldReplace));
      toast.success(
        `Planned ${counted(incomingShorts.length, "native 9:16 Short")}.`,
      );
    });
  };

  const handleSaveShort = (short: VideoShort) => {
    if (!editable || saving) return;
    const draft = draftsById[short.id] ?? toShortDraft(short);
    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      setErrorById((prev) => ({
        ...prev,
        [short.id]: "Enter a Short title before saving.",
      }));
      return;
    }
    if (short.sourceMode === "native_scenes" && draft.sceneIds.length === 0) {
      setErrorById((prev) => ({
        ...prev,
        [short.id]: "Select at least one storyboard scene before saving this native 9:16 Short.",
      }));
      return;
    }

    const payload: UpdateVideoShortInput = {
      title: trimmedTitle,
      hookText: draft.hookText.trim(),
      sceneIds: draft.sceneIds,
      cropMode: draft.cropMode,
      captionStyle: draft.captionStyle,
      ctaText: draft.ctaText.trim(),
      expectedUpdatedAt: draft.baseUpdatedAt,
    };

    setActiveSavingId(short.id);
    startSave(async () => {
      try {
        setErrorById((prev) => {
          if (!(short.id in prev)) return prev;
          const next = { ...prev };
          delete next[short.id];
          return next;
        });
        const result = await onUpdateShort(project.id, short.id, payload);
        if (!result.ok) {
          if (result.conflict) {
            setConflictById((prev) => ({
              ...prev,
              [short.id]:
                result.error ||
                "This Short was updated elsewhere before your save completed.",
            }));
          } else {
            setErrorById((prev) => ({
              ...prev,
              [short.id]: result.error,
            }));
          }
          return;
        }

        const updatedShort = result.short;
        setConflictById((prev) => {
          if (!(short.id in prev)) return prev;
          const next = { ...prev };
          delete next[short.id];
          return next;
        });
        setShorts((prev) =>
          prev.map((item) => (item.id === updatedShort.id ? updatedShort : item)),
        );
        setDraftsById((prev) => ({
          ...prev,
          [updatedShort.id]: toShortDraft(updatedShort),
        }));
        toast.success("Short saved.");
      } finally {
        setActiveSavingId(null);
      }
    });
  };

  const handleReloadConflictShort = (short: VideoShort) => {
    setDraftsById((prev) => ({
      ...prev,
      [short.id]: toShortDraft(short),
    }));
    setConflictById((prev) => {
      if (!(short.id in prev)) return prev;
      const next = { ...prev };
      delete next[short.id];
      return next;
    });
    setErrorById((prev) => {
      if (!(short.id in prev)) return prev;
      const next = { ...prev };
      delete next[short.id];
      return next;
    });
    router.refresh();
    toast.info("Reloaded the latest Short version.");
  };

  const handleDeleteShort = (short: VideoShort) => {
    if (!editable || deleting) return;
    setActiveDeletingId(short.id);
    startDelete(async () => {
      try {
        const result = await onDeleteShort(project.id, short.id);
        if (!result.ok) {
          setErrorById((prev) => ({
            ...prev,
            [short.id]: result.error,
          }));
          return;
        }
        setConfirmDeleteId(null);
        setShorts((prev) => prev.filter((item) => item.id !== short.id));
        setDraftsById((prev) => {
          const next = { ...prev };
          delete next[short.id];
          return next;
        });
        toast.info("Short deleted.");
      } finally {
        setActiveDeletingId(null);
      }
    });
  };

  const handleRenderShort = (short: VideoShort) => {
    if (!editable || rendering) return;
    const clampedPad = clampScenePadMs(scenePadById[short.id]);
    setScenePadById((prev) => ({
      ...prev,
      [short.id]: String(clampedPad),
    }));
    setActiveRenderingId(short.id);
    startRender(async () => {
      try {
        setErrorById((prev) => {
          if (!(short.id in prev)) return prev;
          const next = { ...prev };
          delete next[short.id];
          return next;
        });
        const result = await onRenderShort(project.id, short.id, clampedPad);
        if (!result.ok) {
          if (result.code === "demo_preview_only") {
            setDemoServerRefusal(true);
          }
          setErrorById((prev) => ({
            ...prev,
            [short.id]: result.error,
          }));
          return;
        }
        const displayJob = toShortJobDisplay(result.job);
        if (displayJob) {
          setJobs((prev) =>
            sortJobsNewestFirst([
              displayJob,
              ...prev.filter((item) => item.id !== displayJob.id),
            ]),
          );
        }
        setShorts((prev) =>
          prev.map((item) =>
            item.id === short.id ? { ...item, status: "queued" as const } : item,
          ),
        );
        toast.success("9:16 Short render queued for your render worker.");
      } finally {
        setActiveRenderingId(null);
      }
    });
  };

  const handleCancelShortJob = (shortId: string, jobId: string) => {
    if (!editable || cancelling) return;
    setActiveCancellingJobId(jobId);
    startCancel(async () => {
      try {
        const result = await onCancelJob(project.id, jobId);
        if (!result.ok) {
          setErrorById((prev) => ({
            ...prev,
            [shortId]: result.error,
          }));
          return;
        }
        const cancelledItem = toShortJobDisplay(result.job);
        if (cancelledItem) {
          setJobs((prev) =>
            prev.map((item) => (item.id === cancelledItem.id ? cancelledItem : item)),
          );
        }
        setShorts((prev) =>
          prev.map((item) =>
            item.id === shortId
              ? { ...item, status: item.outputMediaId ? ("rendered" as const) : ("planned" as const) }
              : item,
          ),
        );
        toast.info("Short render job cancelled.");
      } finally {
        setActiveCancellingJobId(null);
      }
    });
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Shorts planner"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{counted(shorts.length, "Short")}</Badge>
            {renderedCount > 0 ? <Badge tone="good">{renderedCount} rendered</Badge> : null}
            {sourceChangedCount > 0 ? (
              <Badge tone="warn">
                {sourceChangedCount} {sourceChangedCount === 1 ? "Short needs" : "Shorts need"} re-render
              </Badge>
            ) : null}
          </div>
        }
        help="Plan vertical 9:16 Shorts directly from storyboard scenes, customize hooks and captions, and monitor live renders with zero polling."
      >
        <div className="space-y-5">
          {demoBlocked ? (
            <div data-testid="shorts-demo-preview-banner">
              <Notice tone="warn">
                Demo workspaces preview sample renders only and cannot queue Mac or VPS render jobs.
              </Notice>
            </div>
          ) : null}

          {!editable ? (
            <Notice tone="info">
              Signed in as {roleLabel(role)} with read-only access. You can inspect planned Shorts and preview rendered 9:16 videos, while editors, admins, and owners plan, edit, delete, or render Shorts.
            </Notice>
          ) : null}

          {shortsLoadError ? (
            <ErrorNote message={`Shorts could not be loaded: ${shortsLoadError}`} />
          ) : null}
          {planError ? <ErrorNote message={planError} /> : null}

          <section aria-label="Storyboard Short candidate scenes" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="m-0 font-heading text-sm font-bold text-navy">
                Storyboard Short candidate scenes
              </h3>
              <Badge tone={candidateScenes.length > 0 ? "busy" : "neutral"}>
                {counted(candidateScenes.length, "candidate scene")}
              </Badge>
            </div>

            {candidateScenes.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {candidateScenes.map((scene) => (
                  <li
                    key={scene.sceneId}
                    className="rounded-lg border border-line bg-ground px-3.5 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-navy">
                        {scene.chapterTitle}
                      </span>
                      <Badge tone="busy">Short candidate</Badge>
                    </div>
                    {scene.shortHookHint ? (
                      <p className="mt-1 mb-0 text-xs text-soft">{scene.shortHookHint}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-xs text-soft">
                {scenes.length > 0
                  ? "No storyboard scenes are marked as Short candidates yet. You can still plan native 9:16 Shorts from your storyboard scenes below."
                  : "Add scenes in the Long-Form Studio storyboard before planning native 9:16 Shorts."}
              </p>
            )}
          </section>

          <div className="space-y-3 rounded-xl border border-line bg-ground p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="plan-default-caption-style" className={labelClass}>
                  Default caption style
                </label>
                <select
                  id="plan-default-caption-style"
                  value={planCaptionStyle}
                  onChange={(event) => setPlanCaptionStyle(event.target.value)}
                  disabled={!editable || planning}
                  className={fieldClass}
                >
                  {CAPTION_STYLE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-sm font-medium text-navy">
                  <input
                    type="checkbox"
                    checked={replaceExistingPlanned}
                    onChange={(event) => setReplaceExistingPlanned(event.target.checked)}
                    disabled={!editable || planning}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Replace existing planned Shorts</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePlanShorts}
                disabled={Boolean(planDisabledReason) || planning}
                title={planDisabledReason ?? undefined}
                className={buttonClass.primary}
              >
                {planning ? "Planning Shorts..." : "Plan native 9:16 Shorts"}
              </button>
              {planDisabledReason ? (
                <p className="m-0 text-xs text-soft">{planDisabledReason}</p>
              ) : (
                <p className="m-0 text-xs text-soft">
                  Creates vertical 9:16 Short plans grouped from your storyboard scenes.
                </p>
              )}
            </div>
          </div>
        </div>
      </Panel>

      {shorts.length === 0 ? (
        <Panel title="Planned and rendered Shorts">
          <p className="m-0 text-sm text-soft">
            No 9:16 Shorts have been planned for this project yet. Use the planner above to generate Short plans from your storyboard scenes.
          </p>
        </Panel>
      ) : (
        <div className="space-y-5">
          {shorts.map((short, index) => {
            const draft = draftsById[short.id] ?? toShortDraft(short);
            const shortJobs = jobs.filter((job) => job.videoShortId === short.id);
            const activeShortJob =
              shortJobs.find((job) => ACTIVE_JOB_STATUSES.has(job.status)) ?? null;
            const latestShortJob = shortJobs[0] ?? null;

            const statusMeta = SHORT_STATUS_META[short.status];
            const copyHints = detectCopyHints([draft.title, draft.hookText, draft.ctaText]);
            const cropOptions =
              short.sourceMode === "video_crop" ? VIDEO_CROP_OPTIONS : NATIVE_CROP_OPTIONS;
            const cropOptionsWithCurrent = cropOptions.some(
              (option) => option.value === draft.cropMode,
            )
              ? cropOptions
              : [
                  ...cropOptions,
                  { value: draft.cropMode, label: draft.cropMode.replace(/_/g, " ") },
                ];
            const captionOptionsWithCurrent: ReadonlyArray<{ value: string; label: string }> =
              CAPTION_STYLE_OPTIONS.some((option) => option.value === draft.captionStyle)
                ? CAPTION_STYLE_OPTIONS
                : [
                    ...CAPTION_STYLE_OPTIONS,
                    { value: draft.captionStyle, label: draft.captionStyle.replace(/_/g, " ") },
                  ];

            const noScenesSelected =
              short.sourceMode === "native_scenes" && draft.sceneIds.length === 0;

            let renderDisabledReason: string | null = null;
            if (demoBlocked) {
              renderDisabledReason =
                "Demo workspaces preview sample renders only and cannot queue Mac or VPS render jobs.";
            } else if (blockerErrorCount > 0) {
              renderDisabledReason =
                "Resolve all blocker guardrail errors on the storyboard before rendering this 9:16 Short.";
            } else if (noScenesSelected) {
              renderDisabledReason =
                "Select at least one storyboard scene before rendering this 9:16 Short.";
            } else if (activeShortJob) {
              renderDisabledReason = "A render job for this Short is already in progress.";
            }

            const videoSrc = short.outputMediaId
              ? `/api/videos/media/${encodeURIComponent(short.outputMediaId)}`
              : null;
            const thumbnailSrc = short.thumbnailMediaId
              ? `/api/videos/media/${encodeURIComponent(short.thumbnailMediaId)}`
              : null;

            const isSavingThis = saving && activeSavingId === short.id;
            const isDeletingThis = deleting && activeDeletingId === short.id;
            const isRenderingThis = rendering && activeRenderingId === short.id;
            const isCancellingThis =
              cancelling && activeShortJob !== null && activeCancellingJobId === activeShortJob.id;

            const scenePadValue = scenePadById[short.id] ?? String(DEFAULT_SCENE_PAD_MS);
            const conflictMessage = conflictById[short.id] ?? null;
            const cardError = errorById[short.id] ?? null;

            return (
              <div key={short.id} data-testid={`short-card-${short.id}`}>
                <Panel
                  title={short.title || `Short ${index + 1}`}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      <Badge tone="neutral">
                        {short.sourceMode === "video_crop" ? "Video crop" : "Native 9:16 scenes"}
                      </Badge>
                      {draft.dirty ? <Badge tone="warn">Unsaved changes</Badge> : null}
                      {renderSendToPlannerButton ? (
                        renderSendToPlannerButton(short)
                      ) : onCreateShortDrafts ? (
                        <ShortDraftsModal
                          project={project}
                          short={short}
                          role={role}
                          demo={demoBlocked}
                          onCreateShortDrafts={onCreateShortDrafts}
                        />
                      ) : null}
                    </div>
                  }
                  help={
                    <span>
                      Last updated <Time value={short.updatedAt} />.
                    </span>
                  }
                >
                  <div className="space-y-5">
                    {short.status === "source_changed" ? (
                      <div data-testid={`short-source-changed-${short.id}`}>
                        <Notice tone="warn">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="m-0 font-medium">
                              The long-form video was re-exported after this Short was rendered. Re-render this 9:16 Short to pick up the latest edits.
                            </p>
                            {editable ? (
                              <button
                                type="button"
                                onClick={() => handleRenderShort(short)}
                                disabled={Boolean(renderDisabledReason) || isRenderingThis}
                                title={renderDisabledReason ?? undefined}
                                className={buttonClass.primary}
                              >
                                {isRenderingThis ? "Queueing render..." : "Re-render 9:16 Short"}
                              </button>
                            ) : null}
                          </div>
                        </Notice>
                      </div>
                    ) : null}

                    {conflictMessage ? (
                      <div data-testid={`short-conflict-banner-${short.id}`}>
                        <ErrorNote message={conflictMessage}>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleReloadConflictShort(short)}
                              className={buttonClass.secondary}
                            >
                              Reload latest
                            </button>
                            <span className="text-xs">
                              Your edits remain on screen until you reload the latest saved version.
                            </span>
                          </div>
                        </ErrorNote>
                      </div>
                    ) : null}

                    {cardError ? <ErrorNote message={cardError} /> : null}

                    {copyHints.length > 0 ? (
                      <div data-testid={`short-copy-hints-${short.id}`}>
                        <Notice tone="warn">
                          <ul className="m-0 list-disc space-y-1 pl-5">
                            {copyHints.map((hint) => (
                              <li key={hint}>{hint}</li>
                            ))}
                          </ul>
                        </Notice>
                      </div>
                    ) : null}

                    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                      <div className="space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <label htmlFor={`short-title-${short.id}`} className={labelClass}>
                              Short title
                            </label>
                            <input
                              id={`short-title-${short.id}`}
                              type="text"
                              value={draft.title}
                              onChange={(event) =>
                                updateDraft(short, { title: event.target.value })
                              }
                              disabled={!editable || isSavingThis}
                              required
                              className={fieldClass}
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor={`short-hook-${short.id}`} className={labelClass}>
                              Hook overlay
                            </label>
                            <input
                              id={`short-hook-${short.id}`}
                              type="text"
                              value={draft.hookText}
                              onChange={(event) =>
                                updateDraft(short, { hookText: event.target.value })
                              }
                              disabled={!editable || isSavingThis}
                              className={fieldClass}
                            />
                          </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <label htmlFor={`short-crop-${short.id}`} className={labelClass}>
                              Crop mode
                            </label>
                            <select
                              id={`short-crop-${short.id}`}
                              value={draft.cropMode}
                              onChange={(event) =>
                                updateDraft(short, {
                                  cropMode: event.target.value as VideoShortCropMode,
                                })
                              }
                              disabled={!editable || isSavingThis}
                              className={fieldClass}
                            >
                              {cropOptionsWithCurrent.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label htmlFor={`short-caption-${short.id}`} className={labelClass}>
                              Caption style
                            </label>
                            <select
                              id={`short-caption-${short.id}`}
                              value={draft.captionStyle}
                              onChange={(event) =>
                                updateDraft(short, { captionStyle: event.target.value })
                              }
                              disabled={!editable || isSavingThis}
                              className={fieldClass}
                            >
                              {captionOptionsWithCurrent.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor={`short-cta-${short.id}`} className={labelClass}>
                            Call to action (optional)
                          </label>
                          <input
                            id={`short-cta-${short.id}`}
                            type="text"
                            value={draft.ctaText}
                            onChange={(event) =>
                              updateDraft(short, { ctaText: event.target.value })
                            }
                            disabled={!editable || isSavingThis}
                            placeholder="Add a clear next step for viewers."
                            className={fieldClass}
                          />
                        </div>

                        {short.sourceMode === "native_scenes" && scenes.length > 0 ? (
                          <fieldset className="space-y-2 rounded-xl border border-line bg-ground p-3.5">
                            <legend className="px-1 text-sm font-semibold text-navy">
                              Storyboard scenes
                            </legend>
                            <div className="space-y-2">
                              {scenes.map((scene) => {
                                const checked = draft.sceneIds.includes(scene.sceneId);
                                return (
                                  <label
                                    key={scene.sceneId}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line/80 bg-white px-3 py-2 text-sm text-navy"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleSceneSelection(short, scene.sceneId)}
                                        disabled={!editable || isSavingThis}
                                        className="h-4 w-4 rounded border-slate-300"
                                      />
                                      <span className="font-medium">{scene.chapterTitle}</span>
                                    </span>
                                    {scene.shortCandidate ? (
                                      <Badge tone="busy">Short candidate</Badge>
                                    ) : null}
                                  </label>
                                );
                              })}
                            </div>
                            {noScenesSelected ? (
                              <p className="m-0 text-xs font-medium text-status-bad">
                                Select at least one storyboard scene for a native 9:16 Short.
                              </p>
                            ) : null}
                          </fieldset>
                        ) : null}

                        {editable ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => handleSaveShort(short)}
                                disabled={isSavingThis || noScenesSelected}
                                className={buttonClass.primary}
                              >
                                {isSavingThis ? "Saving Short..." : "Save Short"}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {confirmDeleteId === short.id ? (
                                <>
                                  <span className="text-xs font-semibold text-status-bad">
                                    Delete this Short?
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShort(short)}
                                    disabled={isDeletingThis || Boolean(activeShortJob)}
                                    className={buttonClass.danger}
                                  >
                                    {isDeletingThis ? "Deleting..." : "Confirm delete"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    disabled={isDeletingThis}
                                    className={buttonClass.secondary}
                                  >
                                    Keep
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(short.id)}
                                  disabled={Boolean(activeShortJob) || isDeletingThis}
                                  title={
                                    activeShortJob
                                      ? "Cancel or wait for the active Short render job before deleting."
                                      : undefined
                                  }
                                  className={buttonClass.danger}
                                >
                                  Delete Short
                                </button>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-3 rounded-xl border border-line bg-ground p-4">
                          <h3 className="m-0 font-heading text-sm font-bold text-navy">
                            9:16 Render controls
                          </h3>

                          <div className="space-y-1.5">
                            <label htmlFor={`short-pad-${short.id}`} className={labelClass}>
                              Scene padding (ms)
                            </label>
                            <input
                              id={`short-pad-${short.id}`}
                              type="number"
                              min={MIN_SCENE_PAD_MS}
                              max={MAX_SCENE_PAD_MS}
                              step={50}
                              value={scenePadValue}
                              onChange={(event) =>
                                setScenePadById((prev) => ({
                                  ...prev,
                                  [short.id]: event.target.value,
                                }))
                              }
                              disabled={!editable || isRenderingThis}
                              className={fieldClass}
                            />
                            <p className="m-0 text-xs text-soft">
                              Between 0 and 60000 milliseconds of breathing room added per scene.
                            </p>
                          </div>

                          {editable ? (
                            <div className="space-y-2">
                              <button
                                type="button"
                                onClick={() => handleRenderShort(short)}
                                disabled={Boolean(renderDisabledReason) || isRenderingThis}
                                title={renderDisabledReason ?? undefined}
                                className={buttonClass.primary}
                              >
                                {isRenderingThis ? "Queueing render..." : "Render 9:16 Short"}
                              </button>
                              {renderDisabledReason ? (
                                <p className="m-0 text-xs text-soft">{renderDisabledReason}</p>
                              ) : draft.dirty ? (
                                <p className="m-0 text-xs text-soft">
                                  Save your Short edits before rendering to include your latest changes.
                                </p>
                              ) : null}
                            </div>
                          ) : null}

                          {activeShortJob ? (
                            <section
                              aria-label={`Active Short render for ${short.title}`}
                              className="space-y-3 rounded-xl border border-brand-ocean-blue/25 bg-sky-50/40 p-3.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <Badge tone={JOB_STATUS_META[activeShortJob.status].tone}>
                                  {JOB_STATUS_META[activeShortJob.status].label}
                                </Badge>
                                <span className="font-mono text-xs font-semibold text-navy">
                                  {activeShortJob.progressPct}%
                                </span>
                              </div>

                              <div
                                role="progressbar"
                                aria-label={`Render progress for ${short.title}`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={activeShortJob.progressPct}
                                className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
                              >
                                <div
                                  className="h-full rounded-full bg-orange transition-all duration-300"
                                  style={{ width: `${activeShortJob.progressPct}%` }}
                                />
                              </div>

                              {editable ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCancelShortJob(short.id, activeShortJob.id)
                                  }
                                  disabled={isCancellingThis}
                                  className={buttonClass.danger}
                                >
                                  {isCancellingThis ? "Cancelling..." : "Cancel render"}
                                </button>
                              ) : null}
                            </section>
                          ) : null}

                          {!activeShortJob && latestShortJob?.status === "failed" ? (
                            <ErrorNote
                              message={
                                latestShortJob.errorMessage?.trim() ||
                                "The most recent 9:16 Short render failed without returning an error detail."
                              }
                            />
                          ) : null}
                        </div>

                        {videoSrc ? (
                          <section
                            aria-label={`Rendered 9:16 preview for ${short.title}`}
                            className="space-y-3 rounded-xl border border-line bg-white p-4"
                          >
                            <h3 className="m-0 font-heading text-sm font-bold text-navy">
                              Rendered 9:16 MP4 preview
                            </h3>
                            <div className="flex flex-wrap items-start gap-4">
                              <video
                                controls
                                preload="metadata"
                                src={videoSrc}
                                poster={thumbnailSrc ?? undefined}
                                className="aspect-[9/16] w-full max-w-[260px] rounded-xl border border-line bg-slate-950"
                              >
                                Your browser does not support embedded MP4 playback.
                              </video>

                              {thumbnailSrc ? (
                                <div className="space-y-1.5">
                                  <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
                                    Thumbnail preview
                                  </h4>
                                  <div className="overflow-hidden rounded-xl border border-line bg-ground">
                                    <Image
                                      src={thumbnailSrc}
                                      alt={`Rendered 9:16 Short thumbnail for ${short.title}`}
                                      width={270}
                                      height={480}
                                      unoptimized
                                      className="aspect-[9/16] h-auto w-full max-w-[120px] object-cover"
                                    />
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </section>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Panel>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
