"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createManualPost, type CreateManualPostResult } from "@/app/(app)/planner/actions";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { instantOf, isYouTubeVideo, networkOf, supportsFirstComment } from "@/lib/accounts";
import type { SocialAccount, YouTubeSettings } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import { accountPlatformWords, platformWords, postTypeWords } from "@/lib/words";

type ManualPlatform = "linkedin" | "facebook" | "instagram" | "google_business" | "youtube";
type ManualPostType = "authority_post" | "graphic" | "short_video" | "video_long_form";

const PLATFORM_TYPES: Record<ManualPlatform, ManualPostType[]> = {
  linkedin: ["authority_post", "graphic", "short_video"],
  facebook: ["authority_post", "graphic", "short_video"],
  instagram: ["graphic", "short_video"],
  google_business: ["authority_post", "graphic"],
  youtube: ["short_video", "video_long_form"],
};

const PLATFORMS: ManualPlatform[] = ["linkedin", "facebook", "instagram", "google_business", "youtube"];

const NEEDS_MEDIA = (postType: ManualPostType) => postType !== "authority_post";

const MEDIA_MATCHES = (file: MediaItem, postType: ManualPostType) => {
  if (postType === "graphic") return file.contentType.startsWith("image/");
  if (postType === "short_video" || postType === "video_long_form") return file.contentType.startsWith("video/");
  return false;
};

/** Default local datetime-local value: 15 minutes ahead, rounded up to the next 5 minutes. */
function defaultLocalTime(): string {
  const target = new Date(Date.now() + 15 * 60_000);
  target.setSeconds(0, 0);
  const rem = target.getMinutes() % 5;
  if (rem !== 0) target.setMinutes(target.getMinutes() + (5 - rem));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

function parseHashtags(raw: string): string[] | null {
  const items = raw
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
  return items.length > 0 ? items : null;
}

export interface NewPostDialogProps {
  accounts: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  onClose: () => void;
  onCreate?: typeof createManualPost;
}

/**
 * Modal composer to manually author a standalone post draft and optionally schedule it immediately
 * on a connected account without running an AI repurposing workflow.
 */
export function NewPostDialog({
  accounts,
  mediaFiles = [],
  onClose,
  onCreate = createManualPost,
}: NewPostDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const initialPlatform: ManualPlatform = useMemo(() => {
    const first = accounts?.find((a) => a.status === "connected");
    if (first) {
      const net = networkOf(first.platform);
      if (PLATFORMS.includes(net as ManualPlatform)) return net as ManualPlatform;
    }
    return "linkedin";
  }, [accounts]);

  const [platform, setPlatform] = useState<ManualPlatform>(initialPlatform);
  const [postType, setPostType] = useState<ManualPostType>(PLATFORM_TYPES[initialPlatform][0]);
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [firstCommentText, setFirstCommentText] = useState("");
  const [mediaId, setMediaId] = useState("");

  const matchingAccounts = useMemo(
    () => (accounts ?? []).filter((a) => networkOf(a.platform) === platform),
    [accounts, platform],
  );
  const [scheduleNow, setScheduleNow] = useState(matchingAccounts.length > 0);
  const [accountId, setAccountId] = useState(matchingAccounts[0]?.id ?? "");
  const [whenLocal, setWhenLocal] = useState(defaultLocalTime);

  const [youTubePrivacy, setYouTubePrivacy] = useState<YouTubeSettings["privacy"] | "">("");
  const [youTubeMadeForKids, setYouTubeMadeForKids] = useState<boolean | null>(null);
  const [youTubeAlteredContent, setYouTubeAlteredContent] = useState<boolean | null>(null);

  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // jsdom does not implement showModal; fallback stays visible.
      }
    }
  }, []);

  const compatibleMedia = useMemo(
    () => mediaFiles.filter((file) => MEDIA_MATCHES(file, postType)),
    [mediaFiles, postType],
  );

  const handlePlatformChange = (next: ManualPlatform) => {
    setPlatform(next);
    const allowed = PLATFORM_TYPES[next];
    if (!allowed.includes(postType)) {
      setPostType(allowed[0]);
      setMediaId("");
    }
    const nextAccounts = (accounts ?? []).filter((a) => networkOf(a.platform) === next);
    setAccountId(nextAccounts[0]?.id ?? "");
    if (nextAccounts.length === 0) setScheduleNow(false);
    setProblem(null);
  };

  const handlePostTypeChange = (next: ManualPostType) => {
    setPostType(next);
    if (next === "authority_post") setMediaId("");
    setProblem(null);
  };

  const isYt = isYouTubeVideo(postType, platform);
  const canFirstComment = supportsFirstComment(platform);
  const canHashtags = platform === "linkedin";

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);

    const trimmedBody = bodyText.trim();
    if (!trimmedBody) {
      setProblem("Post text is required.");
      return;
    }

    if (NEEDS_MEDIA(postType) && !mediaId) {
      setProblem(
        postType === "graphic"
          ? "Choose an image from Media Server, or upload one first."
          : "Choose a video from Media Server, or upload one first.",
      );
      return;
    }

    let schedulePayload: Parameters<typeof onCreate>[0]["schedule"] | undefined;
    if (scheduleNow) {
      if (!accountId) {
        setProblem(`Connect a ${platformWords(platform)} account first, or save as a draft instead.`);
        return;
      }
      const scheduledFor = instantOf(whenLocal);
      if (!scheduledFor) {
        setProblem("Choose a valid date and time.");
        return;
      }
      if (isYt) {
        if (!youTubePrivacy || youTubeMadeForKids === null || youTubeAlteredContent === null) {
          setProblem("Answer all three YouTube questions before scheduling.");
          return;
        }
      }
      schedulePayload = {
        accountId,
        scheduledFor: scheduledFor.toISOString(),
        ...(isYt && youTubePrivacy && youTubeMadeForKids !== null && youTubeAlteredContent !== null
          ? {
              youTube: {
                privacy: youTubePrivacy,
                madeForKids: youTubeMadeForKids,
                alteredContent: youTubeAlteredContent,
              },
            }
          : {}),
        ...(canFirstComment && firstCommentText.trim() ? { firstCommentText: firstCommentText.trim() } : {}),
      };
    }

    startTransition(async () => {
      const result: CreateManualPostResult = await onCreate({
        draft: {
          platform,
          postType,
          title: title.trim() || null,
          bodyText: trimmedBody,
          mediaId: NEEDS_MEDIA(postType) ? mediaId : null,
          hashtags: canHashtags ? parseHashtags(hashtagsRaw) : null,
          linkUrl: linkUrl.trim() || null,
          firstCommentText: canFirstComment && firstCommentText.trim() ? firstCommentText.trim() : null,
        },
        ...(schedulePayload ? { schedule: schedulePayload } : {}),
      });

      if (!result.ok) {
        setProblem(result.error);
        return;
      }

      toast.success(result.scheduled ? "Post created and scheduled." : "Draft saved to Calendar.");
      onClose();
    });
  };

  return (
    <dialog
      ref={dialogRef}
      open
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      className="fixed inset-0 z-[100] m-auto max-h-[92vh] w-[min(640px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-line bg-white p-0 shadow-2xl backdrop:bg-navy/50"
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="flex items-center justify-between border-b border-line bg-navy px-5 py-4 text-white">
          <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight">
            New post
          </h2>
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg px-2 py-1 text-sm font-semibold text-white/80 hover:bg-white/10 hover:text-white"
          >
            Close
          </button>
        </div>

        <div className="space-y-4 p-5">
          {problem ? <ErrorNote message={problem} /> : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-post-platform" className={labelClass}>
                Platform
              </label>
              <select
                id="new-post-platform"
                value={platform}
                disabled={pending}
                onChange={(e) => handlePlatformChange(e.target.value as ManualPlatform)}
                className={fieldClass}
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {platformWords(p)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="new-post-type" className={labelClass}>
                Format
              </label>
              <select
                id="new-post-type"
                value={postType}
                disabled={pending}
                onChange={(e) => handlePostTypeChange(e.target.value as ManualPostType)}
                className={fieldClass}
              >
                {PLATFORM_TYPES[platform].map((type) => (
                  <option key={type} value={type}>
                    {postTypeWords(type)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="new-post-title" className={labelClass}>
              Title {postType === "video_long_form" ? "(required for YouTube)" : "(optional)"}
            </label>
            <input
              id="new-post-title"
              type="text"
              maxLength={255}
              value={title}
              disabled={pending}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short internal label or YouTube title"
              className={fieldClass}
            />
          </div>

          <div>
            <div className="mb-1 flex items-baseline justify-between">
              <label htmlFor="new-post-body" className={labelClass}>
                Post text
              </label>
              <span className="text-xs text-soft">{bodyText.length} characters</span>
            </div>
            <textarea
              id="new-post-body"
              rows={5}
              required
              value={bodyText}
              disabled={pending}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Write your post caption..."
              className={fieldClass}
            />
          </div>

          {NEEDS_MEDIA(postType) ? (
            <div>
              <label htmlFor="new-post-media" className={labelClass}>
                {postType === "graphic" ? "Image file" : "Video file"}
              </label>
              {compatibleMedia.length > 0 ? (
                <select
                  id="new-post-media"
                  value={mediaId}
                  disabled={pending}
                  onChange={(e) => setMediaId(e.target.value)}
                  className={fieldClass}
                >
                  <option value="">Choose a file from Media Server</option>
                  {compatibleMedia.map((file) => (
                    <option key={file.mediaId} value={file.mediaId}>
                      {file.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Notice tone="info">
                  No matching {postType === "graphic" ? "image" : "video"} is on the Media Server yet.{" "}
                  <Link href="/uploads" className="font-semibold underline">
                    Upload one on Media Server
                  </Link>
                  .
                </Notice>
              )}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-post-link" className={labelClass}>
                Link URL (optional)
              </label>
              <input
                id="new-post-link"
                type="url"
                value={linkUrl}
                disabled={pending}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className={fieldClass}
              />
            </div>

            {canHashtags ? (
              <div>
                <label htmlFor="new-post-hashtags" className={labelClass}>
                  Hashtags (optional)
                </label>
                <input
                  id="new-post-hashtags"
                  type="text"
                  value={hashtagsRaw}
                  disabled={pending}
                  onChange={(e) => setHashtagsRaw(e.target.value)}
                  placeholder="#ai #automation"
                  className={fieldClass}
                />
              </div>
            ) : null}
          </div>

          {canFirstComment ? (
            <div>
              <label htmlFor="new-post-first-comment" className={labelClass}>
                First comment (optional)
              </label>
              <textarea
                id="new-post-first-comment"
                rows={2}
                value={firstCommentText}
                disabled={pending}
                onChange={(e) => setFirstCommentText(e.target.value)}
                placeholder="Optional follow-up comment posted right after publish"
                className={fieldClass}
              />
            </div>
          ) : null}

          <div className="space-y-3 rounded-xl border border-line bg-slate-50/70 p-4">
            <label className="flex items-center gap-2 text-sm font-semibold text-navy">
              <input
                type="checkbox"
                checked={scheduleNow}
                disabled={pending}
                onChange={(e) => setScheduleNow(e.target.checked)}
                className="h-4 w-4 accent-[#c83803]"
              />
              Schedule this post now
            </label>

            {scheduleNow ? (
              matchingAccounts.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="new-post-account" className={labelClass}>
                      Account
                    </label>
                    <select
                      id="new-post-account"
                      value={accountId}
                      disabled={pending}
                      onChange={(e) => setAccountId(e.target.value)}
                      className={fieldClass}
                    >
                      {matchingAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {accountPlatformWords(acc.platform)}: {acc.displayName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="new-post-when" className={labelClass}>
                      Date and time
                    </label>
                    <input
                      id="new-post-when"
                      type="datetime-local"
                      required
                      value={whenLocal}
                      disabled={pending}
                      onChange={(e) => setWhenLocal(e.target.value)}
                      className={fieldClass}
                    />
                  </div>
                </div>
              ) : (
                <Notice tone="warn">
                  No {platformWords(platform)} account is connected.{" "}
                  <Link href="/accounts" className="font-semibold underline">
                    Connect one on Accounts
                  </Link>
                  , or uncheck scheduling to save as a draft.
                </Notice>
              )
            ) : (
              <p className="text-xs text-soft">Saves immediately as an approved draft in Calendar → List.</p>
            )}

            {scheduleNow && isYt ? (
              <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="new-post-yt-privacy" className={labelClass}>
                    YouTube privacy
                  </label>
                  <select
                    id="new-post-yt-privacy"
                    value={youTubePrivacy}
                    disabled={pending}
                    onChange={(e) => setYouTubePrivacy(e.target.value as YouTubeSettings["privacy"] | "")}
                    className={fieldClass}
                  >
                    <option value="">Choose...</option>
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-post-yt-kids" className={labelClass}>
                    Made for kids?
                  </label>
                  <select
                    id="new-post-yt-kids"
                    value={youTubeMadeForKids === null ? "" : String(youTubeMadeForKids)}
                    disabled={pending}
                    onChange={(e) =>
                      setYouTubeMadeForKids(e.target.value === "" ? null : e.target.value === "true")
                    }
                    className={fieldClass}
                  >
                    <option value="">Choose...</option>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-post-yt-altered" className={labelClass}>
                    Altered content?
                  </label>
                  <select
                    id="new-post-yt-altered"
                    value={youTubeAlteredContent === null ? "" : String(youTubeAlteredContent)}
                    disabled={pending}
                    onChange={(e) =>
                      setYouTubeAlteredContent(e.target.value === "" ? null : e.target.value === "true")
                    }
                    className={fieldClass}
                  >
                    <option value="">Choose...</option>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50/70 px-5 py-3">
          <button type="button" disabled={pending} onClick={onClose} className={buttonClass.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? "Saving..." : scheduleNow ? "Schedule post" : "Save draft"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Convenience trigger button that opens NewPostDialog from Calendar List view or anywhere else. */
export function NewPostButton({
  accounts,
  mediaFiles = [],
  className = buttonClass.primary,
  label = "New post",
}: {
  accounts: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open ? (
        <NewPostDialog
          accounts={accounts}
          mediaFiles={mediaFiles}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
