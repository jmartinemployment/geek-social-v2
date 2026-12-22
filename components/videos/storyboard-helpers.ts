import type { BadgeTone } from "@/components/ui";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import type {
  GuardrailIssue,
  VideoContentAngle,
  VideoProjectStatus,
  VideoScene,
  VideoSceneLayer,
  VideoVisualPreset,
} from "@/lib/geekapi/video/types";

export const STANDARD_FPS_OPTIONS = [24, 30, 60] as const;
export const NEUTRAL_COLOR_SWATCH = "#000000";
export const YOUTUBE_TITLE_TARGET = 100;

const DISALLOWED_DASH_RE = /[\u2014\u2013]/;
const DISALLOWED_ABBREV_RE = /\bsmbs?\b/i;

export function findVisualCopyHintError(fields: Array<{ label: string; value: string }>): string | null {
  for (const field of fields) {
    if (DISALLOWED_DASH_RE.test(field.value)) {
      return `${field.label} contains a long typographic dash. Replace it with a comma, period, or standard hyphen before generating.`;
    }
    if (DISALLOWED_ABBREV_RE.test(field.value)) {
      return `${field.label} uses a shorthand abbreviation. Write "small businesses" in full before generating.`;
    }
  }
  return null;
}

export interface SceneVisualDraft {
  open: boolean;
  prompt: string;
  overlayTitle: string;
  overlaySubtitle: string;
  useMascotReference: boolean;
  error: string | null;
}

export const VISUAL_PRESET_LABELS: Record<VideoVisualPreset, string> = {
  logo_intro: "Logo intro",
  mascot_explainer: "Mascot explainer",
  feature_callout: "Feature callout",
  comparison_card: "Comparison card",
  cta_outro: "Call to action outro",
};

export const ASSET_SLOT_OPTIONS = [
  { value: "", label: "None" },
  { value: "logo_light", label: "Light logo (logo_light)" },
  { value: "mascot_front", label: "Mascot front (mascot_front)" },
  { value: "mascot_left", label: "Mascot left (mascot_left)" },
  { value: "mascot_right", label: "Mascot right (mascot_right)" },
  { value: "mascot_greenscreen", label: "Mascot greenscreen (mascot_greenscreen)" },
  { value: "outro_card", label: "Outro card (outro_card)" },
] as const;

export const KNOWN_ASSET_SLOT_VALUES = new Set<string>(ASSET_SLOT_OPTIONS.map((option) => option.value));

export const CONTENT_ANGLE_LABELS: Record<VideoContentAngle, string> = {
  tool_overview: "Tool overview",
  problem: "Problem",
  prize: "Prize",
  news: "News",
};

export const PROJECT_STATUS_META: Record<VideoProjectStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  scripting: { label: "Scripting", tone: "busy" },
  storyboard_ready: { label: "Storyboard ready", tone: "busy" },
  queued: { label: "Queued", tone: "warn" },
  rendering: { label: "Rendering", tone: "busy" },
  rendered: { label: "Rendered", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  demo_preview_only: { label: "Demo preview only", tone: "warn" },
};

export interface EditableScene {
  sceneId: string;
  chapterTitle: string;
  visualPreset: VideoVisualPreset;
  narrationText: string;
  titleOverlay: string;
  assetSlot: string;
  originalBrandAssetLayer: VideoSceneLayer | null;
  manualMediaId: string;
  manualMediaKind: "image" | "video";
  originalManualMediaLayer: VideoSceneLayer | null;
  shortCandidate: boolean;
  shortHookHint: string;
  generatedVisualMediaId: string | null;
  estimatedDurationMs: number | null;
  extraLayers: VideoSceneLayer[];
}

export function createBlankScene(index: number, existingIds: Set<string> = new Set()): EditableScene {
  let candidateNum = index;
  while (existingIds.has(`scene-${candidateNum}`)) {
    candidateNum += 1;
  }
  return {
    sceneId: `scene-${candidateNum}`,
    chapterTitle: `Scene ${index}`,
    visualPreset: index === 1 ? "logo_intro" : "feature_callout",
    narrationText: "",
    titleOverlay: "",
    assetSlot: "",
    originalBrandAssetLayer: null,
    manualMediaId: "",
    manualMediaKind: "image",
    originalManualMediaLayer: null,
    shortCandidate: false,
    shortHookHint: "",
    generatedVisualMediaId: null,
    estimatedDurationMs: null,
    extraLayers: [],
  };
}

export function toEditableScene(scene: VideoScene): EditableScene {
  const layers = scene.layers ?? [];
  let brandAssetLayer: VideoSceneLayer | null = null;
  let manualMediaLayer: VideoSceneLayer | null = null;
  const extraLayers: VideoSceneLayer[] = [];

  for (const layer of layers) {
    if (!brandAssetLayer && layer.kind === "brand_asset" && layer.assetSlot) {
      brandAssetLayer = layer;
      continue;
    }
    if (!manualMediaLayer && (layer.kind === "image" || layer.kind === "video") && layer.mediaId) {
      manualMediaLayer = layer;
      continue;
    }
    extraLayers.push(layer);
  }

  return {
    sceneId: scene.sceneId,
    chapterTitle: scene.chapterTitle,
    visualPreset: scene.visualPreset,
    narrationText: scene.narrationText,
    titleOverlay: scene.titleOverlay ?? "",
    assetSlot: brandAssetLayer?.assetSlot ?? "",
    originalBrandAssetLayer: brandAssetLayer,
    manualMediaId: manualMediaLayer?.mediaId ?? "",
    manualMediaKind: manualMediaLayer?.kind === "video" ? "video" : "image",
    originalManualMediaLayer: manualMediaLayer,
    shortCandidate: Boolean(scene.shortCandidate),
    shortHookHint: scene.shortHookHint ?? "",
    generatedVisualMediaId: scene.generatedVisualMediaId ?? null,
    estimatedDurationMs: scene.estimatedDurationMs ?? null,
    extraLayers,
  };
}

export function toPayloadScene(scene: EditableScene, mediaById: Map<string, MediaItem>): VideoScene {
  const layers: VideoSceneLayer[] = [];

  const trimmedSlot = scene.assetSlot.trim();
  if (trimmedSlot) {
    if (scene.originalBrandAssetLayer && scene.originalBrandAssetLayer.assetSlot === trimmedSlot) {
      layers.push(scene.originalBrandAssetLayer);
    } else {
      layers.push({
        kind: "brand_asset",
        assetSlot: trimmedSlot,
        mediaId: null,
        text: null,
        props: null,
      });
    }
  }

  const trimmedMediaId = scene.manualMediaId.trim();
  if (trimmedMediaId) {
    const matched = mediaById.get(trimmedMediaId);
    const kind: "image" | "video" = matched
      ? matched.contentType.startsWith("video/")
        ? "video"
        : "image"
      : scene.manualMediaKind;
    if (
      scene.originalManualMediaLayer &&
      scene.originalManualMediaLayer.mediaId === trimmedMediaId &&
      scene.originalManualMediaLayer.kind === kind
    ) {
      layers.push(scene.originalManualMediaLayer);
    } else {
      layers.push({
        kind,
        assetSlot: null,
        mediaId: trimmedMediaId,
        text: null,
        props: null,
      });
    }
  }

  for (const extra of scene.extraLayers) {
    layers.push(extra);
  }

  const trimmedTitleOverlay = scene.titleOverlay.trim();
  const trimmedShortHook = scene.shortHookHint.trim();

  return {
    sceneId: scene.sceneId,
    chapterTitle: scene.chapterTitle.trim(),
    narrationText: scene.narrationText,
    visualPreset: scene.visualPreset,
    layers,
    titleOverlay: trimmedTitleOverlay ? trimmedTitleOverlay : null,
    generatedVisualMediaId: scene.generatedVisualMediaId,
    shortCandidate: scene.shortCandidate,
    shortHookHint: scene.shortCandidate && trimmedShortHook ? trimmedShortHook : null,
    estimatedDurationMs: scene.estimatedDurationMs,
  };
}

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function isWarningIssue(issue: GuardrailIssue): boolean {
  return issue.severity.toLowerCase() === "warning";
}
