"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useToast } from "@/components/Toaster";
import {
  Badge,
  ErrorNote,
  Notice,
  buttonClass,
  fieldClass,
  labelClass,
} from "@/components/ui";
import { canEditDrafts } from "@/lib/geekapi/team-types";
import type {
  CreateYouTubeDraftInput,
  VideoDraft,
  VideoProject,
  VideoStoryboard,
  YouTubePrivacy,
} from "@/lib/geekapi/video/types";

export type CreateYouTubeDraftActionResult =
  | { ok: true; draft: VideoDraft }
  | { ok: false; error: string; code?: string | null; status?: number };

export interface YouTubeDraftModalProps {
  project: VideoProject;
  storyboard: VideoStoryboard | null;
  role: string;
  demo?: boolean;
  onCreateYouTubeDraft: (
    projectId: string,
    input: CreateYouTubeDraftInput,
  ) => Promise<CreateYouTubeDraftActionResult>;
  onDraftCreated?: (draft: VideoDraft) => void;
}

const YOUTUBE_TITLE_LIMIT = 100;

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

function parseTagsInput(raw: string): string[] {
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

export function YouTubeDraftModal({
  project,
  storyboard,
  role,
  demo = false,
  onCreateYouTubeDraft,
  onDraftCreated,
}: YouTubeDraftModalProps) {
  const editable = canEditDrafts(role);
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [privacy, setPrivacy] = useState<YouTubePrivacy | "">("");
  const [madeForKids, setMadeForKids] = useState<boolean | null>(null);
  const [alteredContent, setAlteredContent] = useState<boolean | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdDraft, setCreatedDraft] = useState<VideoDraft | null>(null);
  const [submitting, startSubmit] = useTransition();

  const demoBlocked = demo || project.status === "demo_preview_only";
  const hasRenderedVideo = Boolean(project.longFormMediaId);
  const existingDraftId = createdDraft?.id ?? project.youTubeDraftId ?? null;
  const safeYouTubeUrl = safeHttpUrl(project.youTubeUrl);

  const triggerDisabledReason = useMemo(() => {
    if (demoBlocked) {
      return "Demo workspaces cannot create live YouTube publishing drafts.";
    }
    if (!hasRenderedVideo) {
      return "Render the long-form video before creating a YouTube draft.";
    }
    return null;
  }, [demoBlocked, hasRenderedVideo]);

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
    setTitle(storyboard?.title ?? project.sourceTitle);
    setDescription(storyboard?.description ?? "");
    setTagsText(storyboard ? storyboard.tags.join(", ") : "");
    setPrivacy("");
    setMadeForKids(null);
    setAlteredContent(null);
    setSubmitError(null);
    setCreatedDraft(null);
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
  };

  const trimmedTitle = title.trim();
  const titleTooLong = trimmedTitle.length > YOUTUBE_TITLE_LIMIT;

  const canSubmit =
    trimmedTitle.length > 0 &&
    !titleTooLong &&
    privacy !== "" &&
    madeForKids !== null &&
    alteredContent !== null &&
    !submitting;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      privacy === "" ||
      madeForKids === null ||
      alteredContent === null ||
      !trimmedTitle ||
      titleTooLong ||
      submitting
    ) {
      return;
    }

    const payload: CreateYouTubeDraftInput = {
      privacy,
      madeForKids,
      alteredContent,
      title: trimmedTitle,
      description,
      tags: parseTagsInput(tagsText),
      ...(project.thumbnailMediaId ? { thumbnailMediaId: project.thumbnailMediaId } : {}),
    };

    startSubmit(async () => {
      setSubmitError(null);
      const result = await onCreateYouTubeDraft(project.id, payload);
      if (!result.ok) {
        setSubmitError(result.error);
        return;
      }
      setCreatedDraft(result.draft);
      onDraftCreated?.(result.draft);
      toast.success("YouTube draft created.");
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        {editable ? (
          <button
            type="button"
            onClick={handleOpen}
            disabled={Boolean(triggerDisabledReason)}
            title={triggerDisabledReason ?? undefined}
            className={buttonClass.primary}
          >
            Create YouTube draft
          </button>
        ) : null}

        {existingDraftId ? (
          <Link href="/planner" className={`${buttonClass.secondary} no-underline`}>
            Open in Calendar to schedule
          </Link>
        ) : null}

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

      {editable && triggerDisabledReason ? (
        <p className="m-0 text-xs text-soft">{triggerDisabledReason}</p>
      ) : null}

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
            aria-labelledby="youtube-draft-modal-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-line bg-white shadow-xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line bg-slate-50/80 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="youtube-draft-modal-title"
                  className="m-0 font-heading text-lg font-bold text-navy"
                >
                  Create YouTube long-form draft
                </h2>
                <Badge tone="neutral">16:9 Long-Form</Badge>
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
              {createdDraft ? (
                <div className="space-y-4">
                  <Notice tone="good">
                    <p className="m-0 font-semibold">
                      YouTube long-form draft created and saved to your Calendar.
                    </p>
                    <p className="m-0 mt-1 text-xs">
                      Choose a connected YouTube account and publish time in the Calendar when you are ready to send it.
                    </p>
                  </Notice>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link href="/planner" className={`${buttonClass.primary} no-underline`}>
                      Open in Calendar to schedule
                    </Link>
                    <button
                      type="button"
                      onClick={handleClose}
                      className={buttonClass.secondary}
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <Notice tone="info">
                    <p className="m-0 font-semibold">YouTube API daily quota and review note</p>
                    <p className="m-0 mt-1 text-xs">
                      Each YouTube upload reserves 1,600 API quota units, plus 50 units best-effort for a custom thumbnail. Unverified Google Cloud API projects upload videos as Private until Google completes compliance review.
                    </p>
                  </Notice>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="yt-draft-title" className={labelClass}>
                        YouTube title
                      </label>
                      <span
                        className={`font-mono text-xs ${
                          title.length > YOUTUBE_TITLE_LIMIT ? "font-semibold text-status-bad" : "text-soft"
                        }`}
                      >
                        {title.length}/{YOUTUBE_TITLE_LIMIT} characters
                      </span>
                    </div>
                    <input
                      id="yt-draft-title"
                      type="text"
                      value={title}
                      onChange={(event) => setTitle(event.currentTarget.value)}
                      disabled={submitting}
                      aria-invalid={titleTooLong || undefined}
                      className={fieldClass}
                    />
                    {titleTooLong ? (
                      <p className="m-0 text-xs font-medium text-status-bad">
                        YouTube titles must be {YOUTUBE_TITLE_LIMIT} characters or fewer.
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="yt-draft-description" className={labelClass}>
                      Description
                    </label>
                    <textarea
                      id="yt-draft-description"
                      rows={4}
                      value={description}
                      onChange={(event) => setDescription(event.currentTarget.value)}
                      disabled={submitting}
                      className={fieldClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="yt-draft-tags" className={labelClass}>
                      Tags
                    </label>
                    <input
                      id="yt-draft-tags"
                      type="text"
                      value={tagsText}
                      onChange={(event) => setTagsText(event.currentTarget.value)}
                      disabled={submitting}
                      placeholder="comma, separated, tags"
                      className={fieldClass}
                    />
                  </div>

                  <div className="space-y-4 rounded-xl border border-line bg-ground p-4">
                    <p className="m-0 text-xs font-semibold uppercase tracking-wide text-soft">
                      Required YouTube disclosures (choose each explicitly)
                    </p>

                    <fieldset disabled={submitting} className="space-y-2">
                      <legend className={labelClass}>Privacy</legend>
                      <div className="flex flex-wrap gap-4">
                        {(
                          [
                            ["public", "Public"],
                            ["unlisted", "Unlisted"],
                            ["private", "Private"],
                          ] as const
                        ).map(([value, label]) => (
                          <label key={value} className="flex items-center gap-2 text-sm text-navy">
                            <input
                              type="radio"
                              name="yt-draft-privacy"
                              value={value}
                              checked={privacy === value}
                              onChange={() => setPrivacy(value)}
                              className="h-4 w-4 border-slate-300 text-orange focus:ring-orange/30"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <fieldset disabled={submitting} className="space-y-2">
                      <legend className={labelClass}>Audience (Made for kids)</legend>
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-4">
                        <label className="flex items-center gap-2 text-sm text-navy">
                          <input
                            type="radio"
                            name="yt-draft-made-for-kids"
                            value="false"
                            checked={madeForKids === false}
                            onChange={() => setMadeForKids(false)}
                            className="h-4 w-4 border-slate-300 text-orange focus:ring-orange/30"
                          />
                          No, not made for kids
                        </label>
                        <label className="flex items-center gap-2 text-sm text-navy">
                          <input
                            type="radio"
                            name="yt-draft-made-for-kids"
                            value="true"
                            checked={madeForKids === true}
                            onChange={() => setMadeForKids(true)}
                            className="h-4 w-4 border-slate-300 text-orange focus:ring-orange/30"
                          />
                          Yes, made for kids
                        </label>
                      </div>
                    </fieldset>

                    <fieldset disabled={submitting} className="space-y-2">
                      <legend className={labelClass}>Altered or synthetic content</legend>
                      <div className="flex flex-col gap-2">
                        <label className="flex items-center gap-2 text-sm text-navy">
                          <input
                            type="radio"
                            name="yt-draft-altered-content"
                            value="true"
                            checked={alteredContent === true}
                            onChange={() => setAlteredContent(true)}
                            className="h-4 w-4 border-slate-300 text-orange focus:ring-orange/30"
                          />
                          Yes, includes synthetic or altered content
                        </label>
                        <label className="flex items-center gap-2 text-sm text-navy">
                          <input
                            type="radio"
                            name="yt-draft-altered-content"
                            value="false"
                            checked={alteredContent === false}
                            onChange={() => setAlteredContent(false)}
                            className="h-4 w-4 border-slate-300 text-orange focus:ring-orange/30"
                          />
                          No, no synthetic or altered content
                        </label>
                      </div>
                    </fieldset>
                  </div>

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
                      {submitting ? "Creating draft..." : "Create YouTube draft"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
