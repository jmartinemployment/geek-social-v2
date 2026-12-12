"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useToast } from "@/components/Toaster";
import {
  Badge,
  ErrorNote,
  Notice,
  buttonClass,
  counted,
  fieldClass,
  labelClass,
} from "@/components/ui";
import { canEditDrafts } from "@/lib/geekapi/team-types";
import {
  SHORT_DRAFT_PLATFORMS,
  type CreateShortDraftsInput,
  type ShortDraftPlatform,
  type VideoDraft,
  type VideoProject,
  type VideoShort,
} from "@/lib/geekapi/video/types";
import { platformWords, postTypeWords } from "@/lib/words";

export type CreateShortDraftsActionResult =
  | { ok: true; drafts: VideoDraft[] }
  | { ok: false; error: string; code?: string | null; status?: number };

export interface ShortDraftsModalProps {
  project: VideoProject;
  short: VideoShort;
  role: string;
  demo?: boolean;
  onCreateShortDrafts: (
    projectId: string,
    shortId: string,
    input?: CreateShortDraftsInput,
  ) => Promise<CreateShortDraftsActionResult>;
  onDraftsCreated?: (drafts: VideoDraft[]) => void;
}

interface PlatformOptionMeta {
  platform: ShortDraftPlatform;
  label: string;
  postTypeLabel: string;
  description: string;
  captionPlaceholder: string;
  captionLimit: number;
  requires: "video" | "thumbnail";
  missingMediaReason: string;
}

const PLATFORM_OPTIONS: ReadonlyArray<PlatformOptionMeta> = [
  {
    platform: "linkedin",
    label: "LinkedIn",
    postTypeLabel: "Short video",
    description:
      "Vertical 9:16 short video (4 MB chunked upload) with the YouTube link in the first comment.",
    captionPlaceholder:
      "Leave blank to generate a grounded LinkedIn caption from your Short automatically.",
    captionLimit: 3000,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for LinkedIn.",
  },
  {
    platform: "facebook",
    label: "Facebook",
    postTypeLabel: "Reel (short video)",
    description:
      "Facebook Reel with the plain-text YouTube watch URL in the caption and first comment.",
    captionPlaceholder:
      "Leave blank to generate a grounded Facebook Reel caption from your Short automatically.",
    captionLimit: 3000,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for Facebook Reels.",
  },
  {
    platform: "instagram",
    label: "Instagram",
    postTypeLabel: "Reel (short video)",
    description:
      "Instagram Reel with no clickable link attached and a bio link callout instead.",
    captionPlaceholder:
      "Leave blank to generate a grounded Instagram Reel caption from your Short automatically.",
    captionLimit: 2200,
    requires: "video",
    missingMediaReason:
      "Render this 9:16 Short first so an exported MP4 is available for Instagram Reels.",
  },
  {
    platform: "google_business",
    label: "Google Business Profile",
    postTypeLabel: "Thumbnail graphic",
    description:
      "Branded thumbnail graphic post with a YouTube LEARN_MORE call-to-action button.",
    captionPlaceholder:
      "Leave blank to generate a grounded Google Business Profile update from your Short automatically.",
    captionLimit: 1500,
    requires: "thumbnail",
    missingMediaReason:
      "Generate a Short thumbnail or project thumbnail before creating a Google Business Profile draft.",
  },
];

const EM_DASH_PATTERN = /\u2014/;
const EN_DASH_PATTERN = /\u2013/;
const ABBREVIATED_BUSINESS_PATTERN = /\bsmbs?\b/i;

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

function detectCopyViolations(value: string): string[] {
  const warnings: string[] = [];
  if (EM_DASH_PATTERN.test(value)) {
    warnings.push(
      "Avoid em dashes in draft copy. Use commas, colons, or separate sentences instead.",
    );
  }
  if (EN_DASH_PATTERN.test(value)) {
    warnings.push("Avoid en dashes in draft copy. Use hyphens or full words instead.");
  }
  if (ABBREVIATED_BUSINESS_PATTERN.test(value)) {
    warnings.push('Write "small businesses" in full rather than using the abbreviation.');
  }
  return warnings;
}

function formatCreatedDraftPostType(platform: string, postType: string): string {
  if (postType === "short_video" && (platform === "facebook" || platform === "instagram")) {
    return "Reel (short video)";
  }
  if (postType === "short_video") {
    return "Short video";
  }
  if (postType === "graphic" && platform === "google_business") {
    return "Thumbnail graphic";
  }
  return postTypeWords(postType);
}

export function ShortDraftsModal({
  project,
  short,
  role,
  demo = false,
  onCreateShortDrafts,
  onDraftsCreated,
}: ShortDraftsModalProps) {
  const editable = canEditDrafts(role);
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<ShortDraftPlatform[]>([]);
  const [ctaText, setCtaText] = useState("");
  const [captionsExpanded, setCaptionsExpanded] = useState(false);
  const [captions, setCaptions] = useState<Partial<Record<ShortDraftPlatform, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [demoServerRefusal, setDemoServerRefusal] = useState(false);
  const [createdDrafts, setCreatedDrafts] = useState<VideoDraft[] | null>(null);
  const [submitting, startSubmit] = useTransition();

  const demoBlocked = demo || project.status === "demo_preview_only" || demoServerRefusal;
  const hasVideo = Boolean(short.outputMediaId);
  const hasThumbnail = Boolean(short.thumbnailMediaId || project.thumbnailMediaId);
  const safeYouTubeUrl = safeHttpUrl(project.youTubeUrl);

  const eligiblePlatforms = useMemo(
    () =>
      SHORT_DRAFT_PLATFORMS.filter((platform) =>
        platform === "google_business" ? hasThumbnail : hasVideo,
      ),
    [hasVideo, hasThumbnail],
  );

  const eligibleSet = useMemo(() => new Set<ShortDraftPlatform>(eligiblePlatforms), [eligiblePlatforms]);

  const triggerDisabledReason = useMemo(() => {
    if (demoBlocked) {
      return "Demo workspaces cannot create live Planner drafts.";
    }
    if (eligiblePlatforms.length === 0) {
      return "Render this 9:16 Short or generate a thumbnail before sending drafts to the Planner.";
    }
    return null;
  }, [demoBlocked, eligiblePlatforms.length]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting]);

  const handleOpen = () => {
    if (!editable || triggerDisabledReason) return;
    setSelectedPlatforms([...eligiblePlatforms]);
    setCtaText(short.ctaText ?? "");
    setCaptions({});
    setCaptionsExpanded(false);
    setSubmitError(null);
    setCreatedDrafts(null);
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
  };

  const togglePlatform = (platform: ShortDraftPlatform) => {
    if (!eligibleSet.has(platform) || submitting) return;
    setSelectedPlatforms((prev) => {
      const exists = prev.includes(platform);
      if (exists) {
        return prev.filter((item) => item !== platform);
      }
      const nextSet = new Set<ShortDraftPlatform>([...prev, platform]);
      return SHORT_DRAFT_PLATFORMS.filter((item) => nextSet.has(item));
    });
  };

  const selectedEligiblePlatforms = useMemo(
    () => selectedPlatforms.filter((platform) => eligibleSet.has(platform)),
    [selectedPlatforms, eligibleSet],
  );

  const ctaViolations = useMemo(() => detectCopyViolations(ctaText), [ctaText]);

  const captionViolationsByPlatform = useMemo(() => {
    const map: Partial<Record<ShortDraftPlatform, string[]>> = {};
    for (const platform of selectedEligiblePlatforms) {
      const value = captions[platform] ?? "";
      if (value) {
        const issues = detectCopyViolations(value);
        if (issues.length > 0) {
          map[platform] = issues;
        }
      }
    }
    return map;
  }, [captions, selectedEligiblePlatforms]);

  const activeCopyViolations = useMemo(() => {
    const unique = new Set<string>(ctaViolations);
    for (const issues of Object.values(captionViolationsByPlatform)) {
      if (!issues) continue;
      for (const issue of issues) {
        unique.add(issue);
      }
    }
    return Array.from(unique);
  }, [ctaViolations, captionViolationsByPlatform]);

  const customizedCaptionCount = useMemo(
    () =>
      selectedEligiblePlatforms.filter((platform) => Boolean((captions[platform] ?? "").trim()))
        .length,
    [captions, selectedEligiblePlatforms],
  );

  const hasCopyViolations = activeCopyViolations.length > 0;
  const canSubmit =
    !demoBlocked &&
    selectedEligiblePlatforms.length > 0 &&
    !hasCopyViolations &&
    !submitting;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;

    const trimmedCta = ctaText.trim();
    const nonEmptyCaptions: Partial<Record<ShortDraftPlatform, string>> = {};
    for (const platform of selectedEligiblePlatforms) {
      const trimmedCaption = (captions[platform] ?? "").trim();
      if (trimmedCaption) {
        nonEmptyCaptions[platform] = trimmedCaption;
      }
    }

    const payload: CreateShortDraftsInput = {
      platforms: selectedEligiblePlatforms,
      ...(trimmedCta ? { ctaText: trimmedCta } : {}),
      ...(Object.keys(nonEmptyCaptions).length > 0 ? { captions: nonEmptyCaptions } : {}),
    };

    startSubmit(async () => {
      setSubmitError(null);
      try {
        const result = await onCreateShortDrafts(project.id, short.id, payload);
        if (!result.ok) {
          if (result.code === "demo_preview_only") {
            setDemoServerRefusal(true);
            setSubmitError(
              result.error || "Demo workspaces cannot create live Planner drafts.",
            );
            return;
          }
          if (result.status === 400 || result.code === "copy_guardrail_blocked") {
            setSubmitError(
              result.error ||
                "Copy guardrails blocked one or more draft fields. Update your copy and try again.",
            );
            return;
          }
          if (result.status === 409) {
            setSubmitError(
              result.error ||
                "Required media is missing for one or more selected platforms. Render this Short or uncheck platforms without media.",
            );
            return;
          }
          setSubmitError(
            result.error || "Could not create Planner drafts for this Short.",
          );
          return;
        }

        setCreatedDrafts(result.drafts);
        onDraftsCreated?.(result.drafts);
        toast.success(`Created ${counted(result.drafts.length, "Planner draft")}.`);
      } catch (err) {
        setSubmitError(
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while creating Planner drafts.",
        );
      }
    });
  };

  if (!editable) return null;

  const modalTitleId = `short-drafts-modal-title-${short.id}`;
  const ctaFieldId = `short-drafts-cta-${short.id}`;
  const anyCreatedAwaitingYouTube = Boolean(
    createdDrafts?.some((draft) => Boolean(draft.awaitingYouTubeUrl)),
  );

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        disabled={Boolean(triggerDisabledReason)}
        title={triggerDisabledReason ?? undefined}
        className={buttonClass.primary}
      >
        Send to Planner
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) handleClose();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={modalTitleId}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-line bg-white shadow-xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line bg-slate-50/80 px-5 py-4">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id={modalTitleId}
                    className="m-0 font-heading text-lg font-bold text-navy"
                  >
                    Send Short to Planner
                  </h2>
                  <Badge tone="neutral">9:16 Multi-Platform</Badge>
                </div>
                <p className="m-0 truncate text-xs text-soft">{short.title}</p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className={buttonClass.secondary}
              >
                Close
              </button>
            </div>

            <div className="space-y-5 p-5">
              {createdDrafts ? (
                <div className="space-y-4" data-testid="short-drafts-success-summary">
                  <Notice tone="good">
                    <p className="m-0 font-semibold">
                      Created {counted(createdDrafts.length, "Planner draft")} for {short.title}.
                    </p>
                    <p className="m-0 mt-1 text-xs">
                      {anyCreatedAwaitingYouTube
                        ? "Drafts marked Awaiting YouTube URL will receive the YouTube watch link and unlock automatically once the parent YouTube video publishes."
                        : "All created drafts are ready to review and schedule in your Planner."}
                    </p>
                  </Notice>

                  <ul className="m-0 list-none space-y-2.5 p-0">
                    {createdDrafts.map((draft) => {
                      const draftSafeLink = safeHttpUrl(draft.linkUrl);
                      return (
                        <li
                          key={draft.id}
                          data-testid={`created-short-draft-${draft.platform}`}
                          className="rounded-xl border border-line bg-ground p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone="neutral">{platformWords(draft.platform)}</Badge>
                              <span className="text-sm font-semibold text-navy">
                                {formatCreatedDraftPostType(draft.platform, draft.postType)}
                              </span>
                            </div>
                            {draft.awaitingYouTubeUrl ? (
                              <Badge tone="warn">Awaiting YouTube URL</Badge>
                            ) : (
                              <Badge tone="good">Ready to schedule</Badge>
                            )}
                          </div>
                          {draft.bodyText ? (
                            <p className="mt-2 mb-0 line-clamp-2 text-xs text-soft">
                              {draft.bodyText}
                            </p>
                          ) : null}
                          {draftSafeLink ? (
                            <p className="mt-1.5 mb-0 text-xs text-soft">
                              Link attached:{" "}
                              <span className="font-mono text-navy">{draftSafeLink}</span>
                            </p>
                          ) : draft.platform === "instagram" ? (
                            <p className="mt-1.5 mb-0 text-xs text-soft">
                              No link attached. Uses a bio link callout for Instagram Reels.
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
                    <button
                      type="button"
                      onClick={handleClose}
                      className={buttonClass.secondary}
                    >
                      Done
                    </button>
                    <Link
                      href="/planner?view=list"
                      className={`${buttonClass.primary} no-underline`}
                    >
                      Open Planner
                    </Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  {demoBlocked ? (
                    <div data-testid="short-drafts-demo-banner">
                      <Notice tone="warn">
                        Demo workspaces preview sample assets only and cannot create live Planner drafts.
                      </Notice>
                    </div>
                  ) : null}

                  {safeYouTubeUrl ? (
                    <div data-testid="short-drafts-youtube-ready-notice">
                      <Notice tone="good">
                        <p className="m-0 font-semibold">YouTube watch URL ready</p>
                        <p className="m-0 mt-1 text-xs">
                          <a
                            href={safeYouTubeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-semibold underline break-all"
                          >
                            {safeYouTubeUrl}
                          </a>{" "}
                          will be injected immediately into the LinkedIn first comment, the Facebook plain-text caption and first comment, and the Google Business Profile LEARN_MORE button.
                        </p>
                      </Notice>
                    </div>
                  ) : (
                    <div data-testid="short-drafts-awaiting-youtube-notice">
                      <Notice tone="warn">
                        <p className="m-0 font-semibold">Parent YouTube video not published yet</p>
                        <p className="m-0 mt-1 text-xs">
                          LinkedIn, Facebook, and Google Business Profile drafts will be created with Awaiting YouTube URL enabled. They will automatically receive the YouTube link and unlock in the Planner once the parent YouTube video publishes. Instagram Reels do not require a URL and are ready immediately.
                        </p>
                      </Notice>
                    </div>
                  )}

                  <fieldset disabled={submitting} className="space-y-2.5">
                    <legend className={labelClass}>Target platforms</legend>
                    <p className="m-0 text-xs text-soft">
                      Choose which platform drafts to create from this Short. All eligible platforms are selected by default.
                    </p>
                    <div className="space-y-2.5">
                      {PLATFORM_OPTIONS.map((option) => {
                        const eligible = eligibleSet.has(option.platform);
                        const checked =
                          eligible && selectedEligiblePlatforms.includes(option.platform);
                        return (
                          <label
                            key={option.platform}
                            data-testid={`platform-option-${option.platform}`}
                            className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                              eligible
                                ? checked
                                  ? "border-navy/35 bg-slate-50/70"
                                  : "border-line bg-white hover:bg-slate-50/50"
                                : "cursor-not-allowed border-line/70 bg-ground/70 opacity-75"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!eligible || submitting}
                              onChange={() => togglePlatform(option.platform)}
                              aria-label={option.label}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange focus:ring-orange/30"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-navy">
                                  {option.label}
                                </span>
                                <Badge tone="neutral">{option.postTypeLabel}</Badge>
                                {!eligible ? <Badge tone="warn">Unavailable</Badge> : null}
                              </div>
                              <p className="m-0 text-xs text-soft">{option.description}</p>
                              {!eligible ? (
                                <p className="m-0 text-xs font-medium text-status-wait">
                                  {option.missingMediaReason}
                                </p>
                              ) : null}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                    {selectedEligiblePlatforms.length === 0 ? (
                      <p className="m-0 text-xs font-medium text-status-bad">
                        Select at least one eligible platform to create Planner drafts.
                      </p>
                    ) : null}
                  </fieldset>

                  <div className="space-y-1.5">
                    <label htmlFor={ctaFieldId} className={labelClass}>
                      Shared call to action (optional)
                    </label>
                    <input
                      id={ctaFieldId}
                      type="text"
                      value={ctaText}
                      onChange={(event) => setCtaText(event.currentTarget.value)}
                      disabled={submitting}
                      aria-invalid={ctaViolations.length > 0 || undefined}
                      placeholder="Leave blank to let the platform draft generator write a call to action."
                      className={fieldClass}
                    />
                    <p className="m-0 text-xs text-soft">
                      Pre-filled from this Short when available. Clear this field to generate grounded platform calls to action automatically.
                    </p>
                    {ctaViolations.length > 0 ? (
                      <ul
                        data-testid="short-drafts-cta-copy-warning"
                        className="m-0 list-disc space-y-0.5 pl-5 text-xs font-medium text-status-bad"
                      >
                        {ctaViolations.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>

                  <div className="rounded-xl border border-line bg-ground p-3.5">
                    <button
                      type="button"
                      onClick={() => setCaptionsExpanded((prev) => !prev)}
                      aria-expanded={captionsExpanded}
                      className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-navy"
                    >
                      <span>Customize per-platform captions (optional)</span>
                      <span className="flex items-center gap-2">
                        {Object.keys(captionViolationsByPlatform).length > 0 ? (
                          <Badge tone="warn">Copy warning</Badge>
                        ) : null}
                        {customizedCaptionCount > 0 ? (
                          <Badge tone="busy">{customizedCaptionCount} customized</Badge>
                        ) : null}
                        <span className="text-xs font-medium text-soft">
                          {captionsExpanded ? "Hide" : "Expand"}
                        </span>
                      </span>
                    </button>

                    {captionsExpanded ? (
                      <div className="mt-3.5 space-y-4 border-t border-line pt-3.5">
                        {selectedEligiblePlatforms.length === 0 ? (
                          <p className="m-0 text-xs text-soft">
                            Select at least one platform above to customize its caption.
                          </p>
                        ) : (
                          PLATFORM_OPTIONS.filter((option) =>
                            selectedEligiblePlatforms.includes(option.platform),
                          ).map((option) => {
                            const fieldId = `short-drafts-caption-${short.id}-${option.platform}`;
                            const value = captions[option.platform] ?? "";
                            const violations = captionViolationsByPlatform[option.platform] ?? [];
                            return (
                              <div key={option.platform} className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label htmlFor={fieldId} className={labelClass}>
                                    {option.label} caption override
                                  </label>
                                  <span className="font-mono text-xs text-soft">
                                    {value.trim().length}/{option.captionLimit} characters
                                  </span>
                                </div>
                                <textarea
                                  id={fieldId}
                                  rows={3}
                                  value={value}
                                  onChange={(event) => {
                                    const nextValue = event.currentTarget.value;
                                    setCaptions((prev) => ({
                                      ...prev,
                                      [option.platform]: nextValue,
                                    }));
                                  }}
                                  disabled={submitting}
                                  aria-invalid={violations.length > 0 || undefined}
                                  placeholder={option.captionPlaceholder}
                                  className={fieldClass}
                                />
                                {violations.length > 0 ? (
                                  <ul
                                    data-testid={`short-drafts-caption-warning-${option.platform}`}
                                    className="m-0 list-disc space-y-0.5 pl-5 text-xs font-medium text-status-bad"
                                  >
                                    {violations.map((warning) => (
                                      <li key={warning}>{warning}</li>
                                    ))}
                                  </ul>
                                ) : null}
                              </div>
                            );
                          })
                        )}
                      </div>
                    ) : null}
                  </div>

                  {hasCopyViolations ? (
                    <div data-testid="short-drafts-copy-guardrail-warning">
                      <Notice tone="warn">
                        <p className="m-0 font-semibold">
                          Fix copy guardrail warnings before creating Planner drafts.
                        </p>
                        <ul className="mt-1.5 mb-0 list-disc space-y-0.5 pl-5 text-xs">
                          {activeCopyViolations.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      </Notice>
                    </div>
                  ) : null}

                  {submitError ? <ErrorNote message={submitError} /> : null}

                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
                    <button
                      type="button"
                      onClick={handleClose}
                      disabled={submitting}
                      className={buttonClass.secondary}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!canSubmit}
                      className={buttonClass.primary}
                    >
                      {submitting
                        ? "Creating drafts..."
                        : selectedEligiblePlatforms.length > 0
                          ? `Create ${counted(selectedEligiblePlatforms.length, "Planner draft")}`
                          : "Create Planner drafts"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
