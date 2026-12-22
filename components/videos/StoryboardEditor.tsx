"use client";

import { useMemo, useState, useTransition } from "react";
import type { LiveEventName } from "@/components/LiveProvider";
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
} from "@/components/ui";
import { FieldGuardrailIssues, GeneratedMediaPreview } from "@/components/videos/GeneratedMediaPreview";
import {
  ASSET_SLOT_OPTIONS,
  CONTENT_ANGLE_LABELS,
  KNOWN_ASSET_SLOT_VALUES,
  NEUTRAL_COLOR_SWATCH,
  PROJECT_STATUS_META,
  STANDARD_FPS_OPTIONS,
  VISUAL_PRESET_LABELS,
  YOUTUBE_TITLE_TARGET,
  createBlankScene,
  findVisualCopyHintError,
  isWarningIssue,
  parseTagsInput,
  toEditableScene,
  toPayloadScene,
  type EditableScene,
  type SceneVisualDraft,
} from "@/components/videos/storyboard-helpers";
import { isValidHexColor } from "@/lib/carousel-layout";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import { canEditDrafts, roleLabel } from "@/lib/geekapi/team-types";
import {
  VIDEO_VISUAL_PRESETS,
  type GenerateSceneVisualInput,
  type GenerateThumbnailInput,
  type GeneratedSceneVisual,
  type GeneratedThumbnail,
  type GuardrailIssue,
  type GuardrailReport,
  type TenantBrand,
  type UpsertVideoStoryboardInput,
  type VideoProject,
  type VideoStoryboard,
  type VideoVisualPreset,
} from "@/lib/geekapi/video/types";

export type GenerateStoryboardResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; error: string; code?: string | null; status?: number };

export type SaveStoryboardResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; conflict: boolean; error: string; code?: string | null; status?: number };

export type ReloadStoryboardResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; error: string; code?: string | null; status?: number };

export type GenerateSceneVisualResult =
  | { ok: true; visual: GeneratedSceneVisual }
  | { ok: false; conflict?: boolean; error: string; code?: string | null; status?: number };

export type GenerateThumbnailResult =
  | { ok: true; thumbnail: GeneratedThumbnail }
  | { ok: false; conflict?: boolean; error: string; code?: string | null; status?: number };

export interface StoryboardEditorProps {
  project: VideoProject;
  initialStoryboard: VideoStoryboard | null;
  brand: TenantBrand | null;
  workspaceMedia?: MediaItem[];
  role: string;
  demo?: boolean;
  storyboardLoadError?: string | null;
  onGenerateStoryboard: (projectId: string) => Promise<GenerateStoryboardResult>;
  onSaveStoryboard: (
    projectId: string,
    payload: UpsertVideoStoryboardInput,
  ) => Promise<SaveStoryboardResult>;
  onReloadStoryboard: (projectId: string) => Promise<ReloadStoryboardResult>;
  onGenerateSceneVisual?: (
    projectId: string,
    sceneId: string,
    input?: GenerateSceneVisualInput,
  ) => Promise<GenerateSceneVisualResult>;
  onGenerateThumbnail?: (
    projectId: string,
    input?: GenerateThumbnailInput,
  ) => Promise<GenerateThumbnailResult>;
  onStoryboardChange?: (storyboard: VideoStoryboard) => void;
  onThumbnailGenerated?: (thumbnailMediaId: string, projectVersion?: number) => void;
  disableLiveRefresh?: boolean;
}

const STORYBOARD_LIVE_EVENTS: LiveEventName[] = [
  "StoryboardUpdated",
  "Resync",
];

export function StoryboardEditor({
  project,
  initialStoryboard,
  brand,
  workspaceMedia = [],
  role,
  demo = false,
  storyboardLoadError = null,
  onGenerateStoryboard,
  onSaveStoryboard,
  onReloadStoryboard,
  onGenerateSceneVisual,
  onGenerateThumbnail,
  onStoryboardChange,
  onThumbnailGenerated,
  disableLiveRefresh = false,
}: StoryboardEditorProps) {
  const editable = canEditDrafts(role);
  const demoBlocked = demo || project.status === "demo_preview_only";
  const toast = useToast();

  const [savedVersion, setSavedVersion] = useState<number>(initialStoryboard?.version ?? 0);
  const [hasExistingStoryboard, setHasExistingStoryboard] = useState<boolean>(
    initialStoryboard !== null,
  );
  const [updatedAt, setUpdatedAt] = useState<string | null>(initialStoryboard?.updatedAt ?? null);
  const [guardrailReport, setGuardrailReport] = useState<GuardrailReport | null>(
    initialStoryboard?.guardrailReport ?? null,
  );

  const [title, setTitle] = useState<string>(initialStoryboard?.title ?? project.sourceTitle);
  const [description, setDescription] = useState<string>(initialStoryboard?.description ?? "");
  const [tagsText, setTagsText] = useState<string>(
    initialStoryboard ? initialStoryboard.tags.join(", ") : "",
  );
  const [voiceId, setVoiceId] = useState<string>(
    initialStoryboard?.voiceId ?? brand?.defaultVoiceId ?? "",
  );
  const [canvasColor, setCanvasColor] = useState<string>(
    initialStoryboard?.canvasColor ?? brand?.themeTokens?.canvasColor ?? "",
  );
  const [fps, setFps] = useState<number>(
    initialStoryboard?.fps ?? brand?.defaultFps ?? 30,
  );
  const [scenes, setScenes] = useState<EditableScene[]>(() =>
    initialStoryboard && initialStoryboard.scenes.length > 0
      ? initialStoryboard.scenes.map(toEditableScene)
      : [createBlankScene(1)],
  );

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(
    initialStoryboard === null ? storyboardLoadError : null,
  );
  const [prevPropLoadError, setPrevPropLoadError] = useState<string | null>(storyboardLoadError);
  const [prevPropStoryboard, setPrevPropStoryboard] = useState<VideoStoryboard | null>(
    initialStoryboard,
  );

  const [generating, startGenerate] = useTransition();
  const [saving, startSave] = useTransition();
  const [reloading, startReload] = useTransition();

  const [sceneVisualDrafts, setSceneVisualDrafts] = useState<Record<string, SceneVisualDraft>>({});
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);

  const [thumbnailMediaId, setThumbnailMediaId] = useState<string | null>(
    project.thumbnailMediaId ?? null,
  );
  const [prevPropThumbnailMediaId, setPrevPropThumbnailMediaId] = useState<string | null>(
    project.thumbnailMediaId ?? null,
  );
  const [thumbnailDrawerOpen, setThumbnailDrawerOpen] = useState<boolean>(false);
  const [thumbnailOverlayTitle, setThumbnailOverlayTitle] = useState<string>("");
  const [thumbnailOverlaySubtitle, setThumbnailOverlaySubtitle] = useState<string>("");
  const [thumbnailPrompt, setThumbnailPrompt] = useState<string>("");
  const [thumbnailUseMascot, setThumbnailUseMascot] = useState<boolean>(true);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [generatingThumbnail, setGeneratingThumbnail] = useState<boolean>(false);

  if ((project.thumbnailMediaId ?? null) !== prevPropThumbnailMediaId) {
    setPrevPropThumbnailMediaId(project.thumbnailMediaId ?? null);
    setThumbnailMediaId(project.thumbnailMediaId ?? null);
  }

  const shouldTrackLoadError = !hasExistingStoryboard && !hasUnsavedChanges;
  const blockedByLoadError = Boolean(loadError) && shouldTrackLoadError;

  const applyServerStoryboard = (board: VideoStoryboard) => {
    setSavedVersion(board.version);
    setHasExistingStoryboard(true);
    setUpdatedAt(board.updatedAt);
    setGuardrailReport(board.guardrailReport);
    setTitle(board.title);
    setDescription(board.description);
    setTagsText(board.tags.join(", "));
    setVoiceId(board.voiceId);
    setCanvasColor(board.canvasColor);
    setFps(board.fps);
    setScenes(
      board.scenes.length > 0 ? board.scenes.map(toEditableScene) : [createBlankScene(1)],
    );
    setHasUnsavedChanges(false);
    setConflictMessage(null);
    setActionError(null);
    setLoadError(null);
    setConfirmRegenerate(false);
    setSceneVisualDrafts({});
  };

  if (storyboardLoadError !== prevPropLoadError) {
    setPrevPropLoadError(storyboardLoadError);
    if (!storyboardLoadError || shouldTrackLoadError) {
      setLoadError(storyboardLoadError);
    }
  }

  if (initialStoryboard !== prevPropStoryboard) {
    setPrevPropStoryboard(initialStoryboard);
    if (
      !hasUnsavedChanges &&
      !conflictMessage &&
      initialStoryboard &&
      (!hasExistingStoryboard || initialStoryboard.version > savedVersion)
    ) {
      applyServerStoryboard(initialStoryboard);
    }
  }

  const mediaById = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const item of workspaceMedia) {
      map.set(item.mediaId, item);
    }
    return map;
  }, [workspaceMedia]);

  const fpsOptions = useMemo(
    () =>
      STANDARD_FPS_OPTIONS.includes(fps as 24 | 30 | 60)
        ? [...STANDARD_FPS_OPTIONS]
        : [...STANDARD_FPS_OPTIONS, fps].sort((a, b) => a - b),
    [fps],
  );

  const parsedTags = useMemo(() => parseTagsInput(tagsText), [tagsText]);

  const issuesByField = useMemo(() => {
    const map = new Map<string, GuardrailIssue[]>();
    const unmapped: GuardrailIssue[] = [];
    const knownTopFields = new Set(["title", "description", "tags"]);
    const knownSceneFields = new Set([
      "chapterTitle",
      "narrationText",
      "titleOverlay",
      "shortHookHint",
    ]);

    for (const issue of guardrailReport?.issues ?? []) {
      const field = issue.field;
      if (field === "tags" || /^tags\[\d+\]$/.test(field)) {
        const list = map.get("tags") ?? [];
        list.push(issue);
        map.set("tags", list);
        continue;
      }
      if (knownTopFields.has(field)) {
        const list = map.get(field) ?? [];
        list.push(issue);
        map.set(field, list);
        continue;
      }

      const sceneMatch = /^scenes\[(\d+)\]\.(\w+)$/.exec(field);
      if (sceneMatch) {
        const idx = Number.parseInt(sceneMatch[1], 10);
        const prop = sceneMatch[2];
        if (idx >= 0 && idx < scenes.length && knownSceneFields.has(prop)) {
          const list = map.get(field) ?? [];
          list.push(issue);
          map.set(field, list);
          continue;
        }
      }

      const layerMatch = /^scenes\[(\d+)\]\.layers\[\d+\]/.exec(field);
      if (layerMatch) {
        const idx = Number.parseInt(layerMatch[1], 10);
        if (idx >= 0 && idx < scenes.length) {
          const key = `scenes[${idx}].layers`;
          const list = map.get(key) ?? [];
          list.push(issue);
          map.set(key, list);
          continue;
        }
      }

      unmapped.push(issue);
    }

    return { map, unmapped };
  }, [guardrailReport, scenes.length]);

  const markDirty = () => {
    setHasUnsavedChanges(true);
    setActionError(null);
  };

  const updateScene = (index: number, patch: Partial<EditableScene>) => {
    setScenes((prev) =>
      prev.map((scene, idx) => (idx === index ? { ...scene, ...patch } : scene)),
    );
    markDirty();
  };

  const handleAddScene = () => {
    if (!editable) return;
    setScenes((prev) => {
      const ids = new Set(prev.map((scene) => scene.sceneId));
      return [...prev, createBlankScene(prev.length + 1, ids)];
    });
    markDirty();
  };

  const handleMoveScene = (index: number, delta: -1 | 1) => {
    if (!editable) return;
    const target = index + delta;
    if (target < 0 || target >= scenes.length) return;
    setScenes((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    markDirty();
  };

  const handleRemoveScene = (index: number) => {
    if (!editable || scenes.length <= 1) return;
    setScenes((prev) => prev.filter((_, idx) => idx !== index));
    markDirty();
  };

  const runGenerate = () => {
    if (!editable) return;
    startGenerate(async () => {
      setActionError(null);
      setConfirmRegenerate(false);
      const result = await onGenerateStoryboard(project.id);
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      applyServerStoryboard(result.storyboard);
      onStoryboardChange?.(result.storyboard);
      toast.success("Grounded storyboard generated.");
    });
  };

  const handleGenerateClick = () => {
    if (!editable || blockedByLoadError) return;
    if (hasExistingStoryboard && !confirmRegenerate) {
      setConfirmRegenerate(true);
      return;
    }
    runGenerate();
  };

  const handleSaveSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editable || blockedByLoadError) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setActionError("Enter a YouTube title before saving the storyboard.");
      return;
    }

    const payload: UpsertVideoStoryboardInput = {
      expectedVersion: savedVersion,
      title: trimmedTitle,
      description,
      tags: parsedTags,
      ...(voiceId.trim() ? { voiceId: voiceId.trim() } : {}),
      ...(canvasColor.trim() ? { canvasColor: canvasColor.trim() } : {}),
      aspectRatio: "16:9",
      fps,
      scenes: scenes.map((scene) => toPayloadScene(scene, mediaById)),
    };

    startSave(async () => {
      setActionError(null);
      const result = await onSaveStoryboard(project.id, payload);
      if (!result.ok) {
        if (result.conflict) {
          setConflictMessage(result.error);
        } else {
          setActionError(result.error);
        }
        return;
      }

      applyServerStoryboard(result.storyboard);
      onStoryboardChange?.(result.storyboard);
      if (result.storyboard.guardrailReport.errorCount > 0) {
        toast.info("Storyboard saved with blocker guardrail issues to resolve before rendering.");
      } else {
        toast.success("Storyboard saved.");
      }
    });
  };

  const handleReloadLatest = () => {
    startReload(async () => {
      setActionError(null);
      const result = await onReloadStoryboard(project.id);
      if (!result.ok) {
        if (result.status === 404 || result.code === "not_found") {
          setLoadError(null);
          setHasExistingStoryboard(false);
          return;
        }
        if (loadError) {
          setLoadError(result.error);
        } else {
          setActionError(result.error);
        }
        return;
      }
      applyServerStoryboard(result.storyboard);
      onStoryboardChange?.(result.storyboard);
      toast.info("Loaded the latest storyboard version.");
    });
  };

  const updateSceneVisualDraft = (sceneId: string, patch: Partial<SceneVisualDraft>) => {
    setSceneVisualDrafts((prev) => {
      const existing = prev[sceneId] ?? {
        open: false,
        prompt: "",
        overlayTitle: "",
        overlaySubtitle: "",
        useMascotReference: true,
        error: null,
      };
      return {
        ...prev,
        [sceneId]: { ...existing, ...patch },
      };
    });
  };

  const handleToggleSceneVisualDrawer = (scene: EditableScene) => {
    if (!editable || demoBlocked || !onGenerateSceneVisual) return;
    setSceneVisualDrafts((prev) => {
      const existing = prev[scene.sceneId];
      if (existing?.open) {
        return {
          ...prev,
          [scene.sceneId]: { ...existing, open: false, error: null },
        };
      }
      const defaultOverlayTitle = scene.titleOverlay.trim() || scene.chapterTitle.trim();
      return {
        ...prev,
        [scene.sceneId]: {
          open: true,
          prompt: existing?.prompt ?? "",
          overlayTitle:
            existing && existing.overlayTitle.trim().length > 0
              ? existing.overlayTitle
              : defaultOverlayTitle,
          overlaySubtitle: existing?.overlaySubtitle ?? "",
          useMascotReference: existing?.useMascotReference ?? true,
          error: null,
        },
      };
    });
  };

  const handleClearSceneArt = (index: number) => {
    if (!editable) return;
    updateScene(index, { generatedVisualMediaId: null });
    toast.info("Cleared custom scene art. Save the storyboard to keep brand-kit motion graphics.");
  };

  const handleGenerateSceneVisual = async (scene: EditableScene) => {
    if (
      !editable ||
      demoBlocked ||
      !onGenerateSceneVisual ||
      generatingSceneId !== null ||
      generatingThumbnail
    ) {
      return;
    }

    const draft = sceneVisualDrafts[scene.sceneId] ?? {
      open: true,
      prompt: "",
      overlayTitle: scene.titleOverlay.trim() || scene.chapterTitle.trim(),
      overlaySubtitle: "",
      useMascotReference: true,
      error: null,
    };

    const copyHintError = findVisualCopyHintError([
      { label: "Creative prompt", value: draft.prompt },
      { label: "Overlay title", value: draft.overlayTitle },
      { label: "Overlay subtitle", value: draft.overlaySubtitle },
    ]);
    if (copyHintError) {
      updateSceneVisualDraft(scene.sceneId, { error: copyHintError });
      return;
    }

    const payload: GenerateSceneVisualInput = {
      ...(draft.prompt.trim() ? { prompt: draft.prompt.trim() } : {}),
      ...(draft.overlayTitle.trim() ? { overlayTitle: draft.overlayTitle.trim() } : {}),
      ...(draft.overlaySubtitle.trim() ? { overlaySubtitle: draft.overlaySubtitle.trim() } : {}),
      useMascotReference: draft.useMascotReference,
    };

    updateSceneVisualDraft(scene.sceneId, { error: null });
    setGeneratingSceneId(scene.sceneId);
    try {
      const result = await onGenerateSceneVisual(project.id, scene.sceneId, payload);
      if (!result.ok) {
        if (result.conflict || result.status === 409 || result.code === "conflict") {
          setConflictMessage(result.error);
        }
        updateSceneVisualDraft(scene.sceneId, { error: result.error });
        return;
      }

      setScenes((prev) =>
        prev.map((item) =>
          item.sceneId === result.visual.sceneId
            ? { ...item, generatedVisualMediaId: result.visual.mediaId }
            : item,
        ),
      );
      setSavedVersion((prev) => Math.max(prev, result.visual.storyboardVersion));
      setUpdatedAt(result.visual.updatedAt);
      updateSceneVisualDraft(scene.sceneId, { open: false, error: null });
      toast.success("Mascot scene art generated.");
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Could not generate mascot scene art. Please try again.";
      updateSceneVisualDraft(scene.sceneId, { error: message });
    } finally {
      setGeneratingSceneId(null);
    }
  };

  const handleToggleThumbnailDrawer = () => {
    if (!editable || demoBlocked || !onGenerateThumbnail) return;
    setThumbnailError(null);
    if (thumbnailDrawerOpen) {
      setThumbnailDrawerOpen(false);
      return;
    }
    if (thumbnailOverlayTitle.trim().length === 0) {
      setThumbnailOverlayTitle(title.trim() || project.sourceTitle);
    }
    setThumbnailDrawerOpen(true);
  };

  const handleGenerateThumbnail = async () => {
    if (
      !editable ||
      demoBlocked ||
      !onGenerateThumbnail ||
      generatingThumbnail ||
      generatingSceneId !== null
    ) {
      return;
    }

    const copyHintError = findVisualCopyHintError([
      { label: "Overlay title", value: thumbnailOverlayTitle },
      { label: "Overlay subtitle", value: thumbnailOverlaySubtitle },
      { label: "Creative direction prompt", value: thumbnailPrompt },
    ]);
    if (copyHintError) {
      setThumbnailError(copyHintError);
      return;
    }

    const payload: GenerateThumbnailInput = {
      ...(thumbnailPrompt.trim() ? { prompt: thumbnailPrompt.trim() } : {}),
      ...(thumbnailOverlayTitle.trim() ? { overlayTitle: thumbnailOverlayTitle.trim() } : {}),
      ...(thumbnailOverlaySubtitle.trim()
        ? { overlaySubtitle: thumbnailOverlaySubtitle.trim() }
        : {}),
      useMascotReference: thumbnailUseMascot,
    };

    setThumbnailError(null);
    setGeneratingThumbnail(true);
    try {
      const result = await onGenerateThumbnail(project.id, payload);
      if (!result.ok) {
        setThumbnailError(result.error);
        return;
      }

      setThumbnailMediaId(result.thumbnail.thumbnailMediaId);
      onThumbnailGenerated?.(
        result.thumbnail.thumbnailMediaId,
        result.thumbnail.projectVersion,
      );
      setThumbnailDrawerOpen(false);
      setThumbnailError(null);
      toast.success("YouTube thumbnail generated.");
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Could not generate the YouTube thumbnail. Please try again.";
      setThumbnailError(message);
    } finally {
      setGeneratingThumbnail(false);
    }
  };

  const statusMeta = PROJECT_STATUS_META[project.status];
  const angleLabel = CONTENT_ANGLE_LABELS[project.contentAngle];
  const swatchValue = isValidHexColor(canvasColor) ? canvasColor : NEUTRAL_COLOR_SWATCH;
  const anyVisualGenerating = generatingSceneId !== null || generatingThumbnail;
  const busy = generating || saving || reloading;

  return (
    <div className="space-y-6">
      {disableLiveRefresh ? null : (
        <LiveRefresh
          events={STORYBOARD_LIVE_EVENTS}
          matches={(body) => {
            if (!body || typeof body !== "object" || !("projectId" in body)) return true;
            const incomingId = (body as { projectId?: unknown }).projectId;
            return typeof incomingId === "string" && incomingId === project.id;
          }}
        />
      )}

      {demo ? (
        <Notice tone="info">
          Demo workspace mode is active. You can generate and edit storyboards here, while live rendering and YouTube publishing stay disabled for demo accounts.
        </Notice>
      ) : null}

      {blockedByLoadError && loadError ? (
        <ErrorNote message={loadError}>
          <div className="mt-3">
            <button
              type="button"
              onClick={handleReloadLatest}
              disabled={reloading}
              className={buttonClass.secondary}
            >
              {reloading ? "Retrying..." : "Retry"}
            </button>
          </div>
        </ErrorNote>
      ) : null}

      {conflictMessage ? (
        <div
          role="alert"
          data-testid="storyboard-conflict-banner"
          className="rounded-xl border border-status-wait/40 border-l-[4px] border-l-status-wait bg-status-wait-bg p-4 text-sm text-[#744200]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="m-0 font-semibold text-navy">
                Storyboard conflict detected (HTTP 409).
              </p>
              <p className="m-0">
                This storyboard was updated elsewhere since you opened it. Your unsaved edits are still intact below. Reload the latest version to merge your changes.
              </p>
              <p className="m-0 text-xs opacity-90">{conflictMessage}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReloadLatest}
                disabled={reloading}
                className={buttonClass.primary}
              >
                {reloading ? "Reloading..." : "Reload latest"}
              </button>
              <button
                type="button"
                onClick={() => setConflictMessage(null)}
                disabled={reloading}
                className={buttonClass.secondary}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {guardrailReport &&
      (guardrailReport.errorCount > 0 || guardrailReport.warningCount > 0) ? (
        guardrailReport.errorCount > 0 ? (
          <div
            role="alert"
            data-testid="guardrail-summary"
            className="rounded-xl border border-status-bad/30 border-l-[4px] border-l-status-bad bg-status-bad-bg p-4 text-sm text-status-bad"
          >
            <p className="m-0 font-semibold">
              Brand Brain guardrails found{" "}
              {counted(guardrailReport.errorCount, "blocker error")}
              {guardrailReport.warningCount > 0
                ? ` and ${counted(guardrailReport.warningCount, "warning")}`
                : ""}
              .
            </p>
            <p className="m-0 mt-1 text-xs">
              Blocker guardrail errors prevent rendering until resolved. Review the inline feedback highlighted under each field below and save again.
            </p>
            {issuesByField.unmapped.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                {issuesByField.unmapped.map((issue, idx) => (
                  <li key={`${issue.field}-${issue.code}-${idx}`}>
                    <span className="font-mono">{issue.field}</span>: {issue.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <div data-testid="guardrail-summary">
            <Notice tone="warn">
              <p className="m-0 font-semibold">
                Brand Brain guardrails noted{" "}
                {counted(guardrailReport.warningCount, "warning")}.
              </p>
              <p className="m-0 mt-1 text-xs">
                Warnings do not block rendering, though reviewing the highlighted notes below keeps your script consistent with workspace copy rules.
              </p>
              {issuesByField.unmapped.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                  {issuesByField.unmapped.map((issue, idx) => (
                    <li key={`${issue.field}-${issue.code}-${idx}`}>
                      <span className="font-mono">{issue.field}</span>: {issue.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Notice>
          </div>
        )
      ) : null}

      <form onSubmit={handleSaveSubmit} className="space-y-6">
        <Panel
          title={project.sourceTitle}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
              <Badge tone="neutral">{angleLabel}</Badge>
              <Badge tone="neutral">
                {hasExistingStoryboard ? `v${savedVersion}` : "Not saved yet"}
              </Badge>
              {hasUnsavedChanges ? <Badge tone="warn">Unsaved changes</Badge> : null}
            </div>
          }
          help={
            editable
              ? "Every save runs Brand Brain copy guardrails immediately and checks optimistic concurrency so concurrent edits never overwrite each other silently."
              : "Only workspace editors, admins, and owners can generate and save storyboards."
          }
        >
          <div className="space-y-4">
            {!editable ? (
              <Notice tone="info">
                Signed in as {roleLabel(role)} with read-only access. You can inspect this storyboard, while editors, admins, and owners generate or save changes.
              </Notice>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                {project.sourceUrl ? (
                  <p className="m-0 break-all font-mono text-xs text-soft">
                    Source: {project.sourceUrl}
                  </p>
                ) : null}
                {updatedAt ? (
                  <p className="m-0 text-xs text-soft">
                    Storyboard updated <Time value={updatedAt} />
                  </p>
                ) : null}
              </div>

              {editable ? (
                <div className="flex flex-wrap items-center gap-2">
                  {onGenerateThumbnail ? (
                    <button
                      type="button"
                      onClick={handleToggleThumbnailDrawer}
                      disabled={busy || anyVisualGenerating || blockedByLoadError || demoBlocked}
                      title={
                        demoBlocked
                          ? "Demo workspaces cannot generate custom thumbnails."
                          : undefined
                      }
                      aria-expanded={thumbnailDrawerOpen}
                      className={buttonClass.secondary}
                    >
                      {thumbnailDrawerOpen ? "Hide thumbnail generator" : "Generate thumbnail"}
                    </button>
                  ) : null}

                  {confirmRegenerate ? (
                    <>
                      <button
                        type="button"
                        onClick={runGenerate}
                        disabled={busy || anyVisualGenerating}
                        className={buttonClass.danger}
                      >
                        {generating ? "Generating..." : "Confirm regenerate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRegenerate(false)}
                        disabled={busy || anyVisualGenerating}
                        className={buttonClass.quiet}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGenerateClick}
                      disabled={busy || anyVisualGenerating || blockedByLoadError}
                      className={buttonClass.secondary}
                    >
                      {generating ? "Generating storyboard..." : "Generate grounded storyboard"}
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={busy || anyVisualGenerating || blockedByLoadError}
                    className={buttonClass.primary}
                  >
                    {saving ? "Saving storyboard..." : "Save storyboard"}
                  </button>
                </div>
              ) : null}
            </div>

            {thumbnailMediaId ? (
              <div
                data-testid="storyboard-thumbnail-section"
                className="flex flex-col gap-3 rounded-xl border border-line bg-ground p-3.5 sm:flex-row sm:items-center"
              >
                <div className="w-full sm:w-56 sm:shrink-0">
                  <GeneratedMediaPreview
                    mediaId={thumbnailMediaId}
                    alt={`YouTube thumbnail for ${project.sourceTitle}`}
                    width={640}
                    height={360}
                    testId="project-thumbnail-preview"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="m-0 text-sm font-semibold text-navy">YouTube thumbnail preview</p>
                    <Badge tone="good">1280x720 attached</Badge>
                  </div>
                  <p className="m-0 text-xs text-soft">
                    This custom thumbnail is linked to the project for render previews and YouTube draft uploads.
                  </p>
                </div>
              </div>
            ) : null}

            {editable && !demoBlocked && onGenerateThumbnail && thumbnailDrawerOpen ? (
              <div
                data-testid="thumbnail-generator-drawer"
                className="space-y-4 rounded-xl border border-line bg-ground p-4"
              >
                <div className="space-y-1">
                  <h3 className="m-0 font-heading text-sm font-bold text-navy">
                    Generate 1280x720 YouTube thumbnail
                  </h3>
                  <p className="m-0 text-xs text-soft">
                    Create a widescreen thumbnail with crisp headline overlays and optional workspace mascot reference.
                  </p>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor="thumbnail-overlay-title" className={labelClass}>
                      Thumbnail overlay title
                    </label>
                    <input
                      id="thumbnail-overlay-title"
                      type="text"
                      maxLength={200}
                      value={thumbnailOverlayTitle}
                      onChange={(event) => {
                        setThumbnailOverlayTitle(event.currentTarget.value);
                        setThumbnailError(null);
                      }}
                      disabled={generatingThumbnail}
                      placeholder="Headline text rendered on the thumbnail"
                      className={fieldClass}
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="thumbnail-overlay-subtitle" className={labelClass}>
                      Thumbnail overlay subtitle
                    </label>
                    <input
                      id="thumbnail-overlay-subtitle"
                      type="text"
                      maxLength={300}
                      value={thumbnailOverlaySubtitle}
                      onChange={(event) => {
                        setThumbnailOverlaySubtitle(event.currentTarget.value);
                        setThumbnailError(null);
                      }}
                      disabled={generatingThumbnail}
                      placeholder="Optional supporting line"
                      className={fieldClass}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="thumbnail-prompt" className={labelClass}>
                    Thumbnail creative direction prompt
                  </label>
                  <textarea
                    id="thumbnail-prompt"
                    rows={2}
                    maxLength={4000}
                    value={thumbnailPrompt}
                    onChange={(event) => {
                      setThumbnailPrompt(event.currentTarget.value);
                      setThumbnailError(null);
                    }}
                    disabled={generatingThumbnail}
                    placeholder="Optional scene composition, lighting, or expression guidance."
                    className={fieldClass}
                  />
                </div>

                <div className="flex items-start gap-2.5 text-sm text-navy">
                  <input
                    id="thumbnail-use-mascot"
                    type="checkbox"
                    checked={thumbnailUseMascot}
                    onChange={(event) => setThumbnailUseMascot(event.currentTarget.checked)}
                    disabled={generatingThumbnail}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange/30"
                  />
                  <div className="space-y-0.5">
                    <label htmlFor="thumbnail-use-mascot" className="block font-semibold text-navy">
                      Use workspace mascot reference
                    </label>
                    <p className="m-0 text-xs text-soft">
                      Uses your brand kit mascot image as a visual reference when available.
                    </p>
                  </div>
                </div>

                {thumbnailError ? <ErrorNote message={thumbnailError} /> : null}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateThumbnail()}
                    disabled={generatingThumbnail || generatingSceneId !== null}
                    className={buttonClass.primary}
                  >
                    {generatingThumbnail ? "Generating thumbnail..." : "Create thumbnail"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setThumbnailDrawerOpen(false);
                      setThumbnailError(null);
                    }}
                    disabled={generatingThumbnail}
                    className={buttonClass.quiet}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {!hasExistingStoryboard && !blockedByLoadError ? (
              <Notice tone="info">
                No storyboard has been saved for this project yet. Generate a grounded storyboard from the crawled source page or author your scenes manually below.
              </Notice>
            ) : null}

            {actionError ? <ErrorNote message={actionError} /> : null}
          </div>
        </Panel>

        <fieldset
          disabled={!editable || busy || blockedByLoadError}
          className="space-y-6 disabled:opacity-75"
        >
          <Panel title="Video metadata and render defaults">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="storyboard-title" className={labelClass}>
                    YouTube title
                  </label>
                  <span
                    className={`font-mono text-xs ${
                      title.length > YOUTUBE_TITLE_TARGET ? "font-semibold text-status-bad" : "text-soft"
                    }`}
                  >
                    {title.length}/{YOUTUBE_TITLE_TARGET}
                  </span>
                </div>
                <input
                  id="storyboard-title"
                  type="text"
                  required
                  maxLength={300}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.currentTarget.value);
                    markDirty();
                  }}
                  placeholder="Enter a clear, descriptive video title"
                  className={fieldClass}
                />
                <FieldGuardrailIssues
                  fieldKey="title"
                  issues={issuesByField.map.get("title") ?? []}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="storyboard-description" className={labelClass}>
                  Description
                </label>
                <textarea
                  id="storyboard-description"
                  rows={4}
                  value={description}
                  onChange={(event) => {
                    setDescription(event.currentTarget.value);
                    markDirty();
                  }}
                  placeholder="Summarize what viewers will learn and include your main call to action."
                  className={fieldClass}
                />
                <FieldGuardrailIssues
                  fieldKey="description"
                  issues={issuesByField.map.get("description") ?? []}
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 md:col-span-2">
                  <label htmlFor="storyboard-tags" className={labelClass}>
                    Tags
                  </label>
                  <input
                    id="storyboard-tags"
                    type="text"
                    value={tagsText}
                    onChange={(event) => {
                      setTagsText(event.currentTarget.value);
                      markDirty();
                    }}
                    placeholder="Comma-separated keywords for YouTube discovery"
                    className={fieldClass}
                  />
                  {parsedTags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {parsedTags.map((tag) => (
                        <Badge key={tag} tone="neutral">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                  <FieldGuardrailIssues
                    fieldKey="tags"
                    issues={issuesByField.map.get("tags") ?? []}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="storyboard-voice-id" className={labelClass}>
                    Voice ID
                  </label>
                  <input
                    id="storyboard-voice-id"
                    type="text"
                    maxLength={80}
                    value={voiceId}
                    onChange={(event) => {
                      setVoiceId(event.currentTarget.value);
                      markDirty();
                    }}
                    placeholder="Workspace default voice"
                    className={`${fieldClass} font-mono text-sm`}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="storyboard-fps" className={labelClass}>
                    Frame rate (FPS)
                  </label>
                  <select
                    id="storyboard-fps"
                    value={String(fps)}
                    onChange={(event) => {
                      setFps(Number.parseInt(event.currentTarget.value, 10));
                      markDirty();
                    }}
                    className={fieldClass}
                  >
                    {fpsOptions.map((option) => (
                      <option key={option} value={String(option)}>
                        {option} fps
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 md:col-span-2">
                  <label htmlFor="storyboard-canvas-color" className={labelClass}>
                    Canvas color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Canvas color swatch"
                      value={swatchValue}
                      onChange={(event) => {
                        setCanvasColor(event.currentTarget.value.toUpperCase());
                        markDirty();
                      }}
                      className="h-10 w-12 cursor-pointer rounded-[3px] border border-slate-300 bg-white p-1"
                    />
                    <input
                      id="storyboard-canvas-color"
                      type="text"
                      maxLength={7}
                      value={canvasColor}
                      onChange={(event) => {
                        setCanvasColor(event.currentTarget.value.toUpperCase());
                        markDirty();
                      }}
                      placeholder="#RRGGBB"
                      className={`${fieldClass} font-mono`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </Panel>

          <Panel
            title={`Ordered scenes (${counted(scenes.length, "scene")})`}
            actions={
              editable ? (
                <button
                  type="button"
                  onClick={handleAddScene}
                  disabled={busy}
                  className={buttonClass.secondary}
                >
                  Add scene
                </button>
              ) : undefined
            }
            help="Scenes render in top-to-bottom order for the 16:9 video. Mark standout moments as Short candidates to feed vertical repurposing."
          >
            <div className="space-y-4">
              {scenes.map((scene, index) => {
                const slotOptions = KNOWN_ASSET_SLOT_VALUES.has(scene.assetSlot)
                  ? ASSET_SLOT_OPTIONS
                  : [
                      ...ASSET_SLOT_OPTIONS,
                      { value: scene.assetSlot, label: `Custom (${scene.assetSlot})` },
                    ];
                const selectedWorkspaceMedia = mediaById.has(scene.manualMediaId)
                  ? scene.manualMediaId
                  : "";
                const sceneLayerIssues = issuesByField.map.get(`scenes[${index}].layers`) ?? [];
                const visualDraft = sceneVisualDrafts[scene.sceneId];
                const isGeneratingThisScene = generatingSceneId === scene.sceneId;

                return (
                  <article
                    key={scene.sceneId}
                    data-testid={`scene-card-${index}`}
                    className="space-y-4 rounded-xl border border-line bg-ground p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/80 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="busy">Scene {index + 1}</Badge>
                        <span className="font-mono text-xs text-soft">{scene.sceneId}</span>
                        {scene.shortCandidate ? <Badge tone="good">Short candidate</Badge> : null}
                      </div>

                      {editable ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleMoveScene(index, -1)}
                            disabled={busy || index === 0}
                            className={buttonClass.secondary}
                          >
                            Move up
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveScene(index, 1)}
                            disabled={busy || index === scenes.length - 1}
                            className={buttonClass.secondary}
                          >
                            Move down
                          </button>
                          {scenes.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveScene(index)}
                              disabled={busy}
                              className={buttonClass.danger}
                            >
                              Remove scene
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-chapter`}
                          className={labelClass}
                        >
                          Chapter title
                        </label>
                        <input
                          id={`scene-${scene.sceneId}-chapter`}
                          type="text"
                          maxLength={140}
                          value={scene.chapterTitle}
                          onChange={(event) =>
                            updateScene(index, { chapterTitle: event.currentTarget.value })
                          }
                          placeholder="Chapter heading for this scene"
                          className={fieldClass}
                        />
                        <FieldGuardrailIssues
                          fieldKey={`scenes[${index}].chapterTitle`}
                          issues={issuesByField.map.get(`scenes[${index}].chapterTitle`) ?? []}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-preset`}
                          className={labelClass}
                        >
                          Visual preset
                        </label>
                        <select
                          id={`scene-${scene.sceneId}-preset`}
                          value={scene.visualPreset}
                          onChange={(event) =>
                            updateScene(index, {
                              visualPreset: event.currentTarget.value as VideoVisualPreset,
                            })
                          }
                          className={fieldClass}
                        >
                          {VIDEO_VISUAL_PRESETS.map((preset) => (
                            <option key={preset} value={preset}>
                              {VISUAL_PRESET_LABELS[preset]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`scene-${scene.sceneId}-narration`}
                        className={labelClass}
                      >
                        Narration
                      </label>
                      <textarea
                        id={`scene-${scene.sceneId}-narration`}
                        rows={3}
                        value={scene.narrationText}
                        onChange={(event) =>
                          updateScene(index, { narrationText: event.currentTarget.value })
                        }
                        placeholder="Write spoken narration in complete sentences."
                        className={fieldClass}
                      />
                      <FieldGuardrailIssues
                        fieldKey={`scenes[${index}].narrationText`}
                        issues={issuesByField.map.get(`scenes[${index}].narrationText`) ?? []}
                      />
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-overlay`}
                          className={labelClass}
                        >
                          Title overlay
                        </label>
                        <input
                          id={`scene-${scene.sceneId}-overlay`}
                          type="text"
                          maxLength={140}
                          value={scene.titleOverlay}
                          onChange={(event) =>
                            updateScene(index, { titleOverlay: event.currentTarget.value })
                          }
                          placeholder="Optional on-screen headline"
                          className={fieldClass}
                        />
                        <FieldGuardrailIssues
                          fieldKey={`scenes[${index}].titleOverlay`}
                          issues={issuesByField.map.get(`scenes[${index}].titleOverlay`) ?? []}
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-asset-slot`}
                          className={labelClass}
                        >
                          Brand asset slot
                        </label>
                        <select
                          id={`scene-${scene.sceneId}-asset-slot`}
                          value={scene.assetSlot}
                          onChange={(event) =>
                            updateScene(index, { assetSlot: event.currentTarget.value })
                          }
                          className={fieldClass}
                        >
                          {slotOptions.map((option) => (
                            <option key={option.value || "none"} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-media-select`}
                          className={labelClass}
                        >
                          Workspace media clip or image
                        </label>
                        <select
                          id={`scene-${scene.sceneId}-media-select`}
                          value={selectedWorkspaceMedia}
                          onChange={(event) => {
                            const nextId = event.currentTarget.value;
                            const chosen = mediaById.get(nextId);
                            updateScene(index, {
                              manualMediaId: nextId,
                              manualMediaKind: chosen?.contentType.startsWith("video/")
                                ? "video"
                                : "image",
                            });
                          }}
                          className={fieldClass}
                        >
                          <option value="">None selected</option>
                          {workspaceMedia.map((item) => (
                            <option key={item.mediaId} value={item.mediaId}>
                              {item.name} ({item.contentType.startsWith("video/") ? "video" : "image"})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`scene-${scene.sceneId}-media-id`}
                          className={labelClass}
                        >
                          Manual media ID
                        </label>
                        <input
                          id={`scene-${scene.sceneId}-media-id`}
                          type="text"
                          maxLength={80}
                          value={scene.manualMediaId}
                          onChange={(event) =>
                            updateScene(index, { manualMediaId: event.currentTarget.value })
                          }
                          placeholder="Optional workspace media UUID"
                          className={`${fieldClass} font-mono text-sm`}
                        />
                      </div>
                    </div>

                    <div
                      data-testid={`scene-visual-section-${scene.sceneId}`}
                      className="space-y-3 rounded-lg border border-slate-200 bg-white p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-navy">Mascot scene art</span>
                          {scene.generatedVisualMediaId ? (
                            <Badge tone="good">Custom art attached</Badge>
                          ) : (
                            <Badge tone="neutral">Brand-kit motion graphics</Badge>
                          )}
                        </div>

                        {editable ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {scene.generatedVisualMediaId ? (
                              <button
                                type="button"
                                onClick={() => handleClearSceneArt(index)}
                                disabled={busy || anyVisualGenerating}
                                className={buttonClass.secondary}
                              >
                                Clear art
                              </button>
                            ) : null}

                            {onGenerateSceneVisual ? (
                              <button
                                type="button"
                                onClick={() => handleToggleSceneVisualDrawer(scene)}
                                disabled={
                                  busy ||
                                  anyVisualGenerating ||
                                  blockedByLoadError ||
                                  demoBlocked ||
                                  !hasExistingStoryboard
                                }
                                title={
                                  demoBlocked
                                    ? "Demo workspaces cannot generate mascot scene art."
                                    : !hasExistingStoryboard
                                      ? "Save the storyboard first before generating scene art."
                                      : undefined
                                }
                                aria-expanded={Boolean(visualDraft?.open)}
                                className={buttonClass.secondary}
                              >
                                {visualDraft?.open
                                  ? "Hide art generator"
                                  : "Generate mascot scene art"}
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>

                      {editable && demoBlocked && onGenerateSceneVisual ? (
                        <p className="m-0 text-xs text-soft">
                          Demo workspaces are preview-only and cannot generate custom scene art.
                        </p>
                      ) : null}

                      {scene.generatedVisualMediaId ? (
                        <div className="max-w-sm">
                          <GeneratedMediaPreview
                            mediaId={scene.generatedVisualMediaId}
                            alt={`Generated scene visual for ${scene.chapterTitle || scene.sceneId}`}
                            width={640}
                            height={360}
                            testId={`scene-visual-preview-${scene.sceneId}`}
                          />
                        </div>
                      ) : null}

                      {editable && !demoBlocked && onGenerateSceneVisual && visualDraft?.open ? (
                        <div
                          data-testid={`scene-visual-drawer-${scene.sceneId}`}
                          className="space-y-3 rounded-lg border border-line bg-ground p-3.5"
                        >
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1">
                              <label
                                htmlFor={`scene-${scene.sceneId}-visual-overlay-title`}
                                className={labelClass}
                              >
                                Scene overlay title
                              </label>
                              <input
                                id={`scene-${scene.sceneId}-visual-overlay-title`}
                                type="text"
                                maxLength={200}
                                value={visualDraft.overlayTitle}
                                onChange={(event) =>
                                  updateSceneVisualDraft(scene.sceneId, {
                                    overlayTitle: event.currentTarget.value,
                                    error: null,
                                  })
                                }
                                disabled={isGeneratingThisScene}
                                placeholder="Optional crisp SVG headline"
                                className={fieldClass}
                              />
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor={`scene-${scene.sceneId}-visual-overlay-subtitle`}
                                className={labelClass}
                              >
                                Scene overlay subtitle
                              </label>
                              <input
                                id={`scene-${scene.sceneId}-visual-overlay-subtitle`}
                                type="text"
                                maxLength={300}
                                value={visualDraft.overlaySubtitle}
                                onChange={(event) =>
                                  updateSceneVisualDraft(scene.sceneId, {
                                    overlaySubtitle: event.currentTarget.value,
                                    error: null,
                                  })
                                }
                                disabled={isGeneratingThisScene}
                                placeholder="Optional supporting subtitle"
                                className={fieldClass}
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor={`scene-${scene.sceneId}-visual-prompt`}
                              className={labelClass}
                            >
                              Creative prompt
                            </label>
                            <textarea
                              id={`scene-${scene.sceneId}-visual-prompt`}
                              rows={2}
                              maxLength={4000}
                              value={visualDraft.prompt}
                              onChange={(event) =>
                                updateSceneVisualDraft(scene.sceneId, {
                                  prompt: event.currentTarget.value,
                                  error: null,
                                })
                              }
                              disabled={isGeneratingThisScene}
                              placeholder="Optional art direction for this scene."
                              className={fieldClass}
                            />
                          </div>

                          <div className="flex items-start gap-2.5 text-sm text-navy">
                            <input
                              id={`scene-${scene.sceneId}-visual-use-mascot`}
                              type="checkbox"
                              checked={visualDraft.useMascotReference}
                              onChange={(event) =>
                                updateSceneVisualDraft(scene.sceneId, {
                                  useMascotReference: event.currentTarget.checked,
                                })
                              }
                              disabled={isGeneratingThisScene}
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange/30"
                            />
                            <div className="space-y-0.5">
                              <label
                                htmlFor={`scene-${scene.sceneId}-visual-use-mascot`}
                                className="block font-semibold text-navy"
                              >
                                Use workspace mascot reference
                              </label>
                              <p className="m-0 text-xs text-soft">
                                Keeps character styling consistent with your workspace mascot asset.
                              </p>
                            </div>
                          </div>

                          {visualDraft.error ? <ErrorNote message={visualDraft.error} /> : null}

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleGenerateSceneVisual(scene)}
                              disabled={anyVisualGenerating || busy}
                              className={buttonClass.primary}
                            >
                              {isGeneratingThisScene
                                ? "Generating scene art..."
                                : "Generate scene art"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSceneVisualDraft(scene.sceneId, { open: false, error: null })
                              }
                              disabled={isGeneratingThisScene}
                              className={buttonClass.quiet}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex items-start gap-2.5 text-sm text-navy">
                        <input
                          id={`scene-${scene.sceneId}-short-candidate`}
                          type="checkbox"
                          checked={scene.shortCandidate}
                          onChange={(event) =>
                            updateScene(index, { shortCandidate: event.currentTarget.checked })
                          }
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange/30"
                        />
                        <div className="space-y-0.5">
                          <label
                            htmlFor={`scene-${scene.sceneId}-short-candidate`}
                            className="block font-semibold text-navy"
                          >
                            Candidate for vertical Short
                          </label>
                          <p className="m-0 text-xs text-soft">
                            Marks this scene as a strong standalone hook for 9:16 social repurposing.
                          </p>
                        </div>
                      </div>

                      {scene.shortCandidate ? (
                        <div className="space-y-1">
                          <label
                            htmlFor={`scene-${scene.sceneId}-short-hook`}
                            className={labelClass}
                          >
                            Short hook hint
                          </label>
                          <input
                            id={`scene-${scene.sceneId}-short-hook`}
                            type="text"
                            maxLength={140}
                            value={scene.shortHookHint}
                            onChange={(event) =>
                              updateScene(index, { shortHookHint: event.currentTarget.value })
                            }
                            placeholder="Opening hook line for vertical Short viewers"
                            className={fieldClass}
                          />
                          <FieldGuardrailIssues
                            fieldKey={`scenes[${index}].shortHookHint`}
                            issues={
                              issuesByField.map.get(`scenes[${index}].shortHookHint`) ?? []
                            }
                          />
                        </div>
                      ) : null}
                    </div>

                    {sceneLayerIssues.length > 0 ? (
                      <FieldGuardrailIssues
                        fieldKey={`scenes[${index}].layers`}
                        issues={sceneLayerIssues}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          </Panel>
        </fieldset>

        {editable ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-5 py-4 shadow-2xs">
            <div className="text-xs text-soft">
              {hasUnsavedChanges
                ? "You have unsaved storyboard changes. Save to run Brand Brain copy guardrails."
                : hasExistingStoryboard
                  ? `All changes saved at version v${savedVersion}.`
                  : "Save this storyboard to validate copy guardrails and prepare for rendering."}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy || anyVisualGenerating || blockedByLoadError}
                className={buttonClass.primary}
              >
                {saving ? "Saving storyboard..." : "Save storyboard"}
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
