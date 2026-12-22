"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createManualPost, listMediaFiles, type CreateManualPostResult } from "@/app/(app)/planner/actions";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { instantOf, isYouTubeVideo, networkOf, supportsFirstComment } from "@/lib/accounts";
import type { GeekSocialApp } from "@/lib/browser/app-bridge";
import { useHost } from "@/lib/browser/use-app";
import type { SocialAccount, YouTubeSettings } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import { accountPlatformWords, platformWords } from "@/lib/words";

type ManualPlatform = "linkedin" | "facebook" | "instagram" | "google_business" | "youtube";
type ManualPostType = "authority_post" | "graphic" | "short_video" | "video_long_form";

const PLATFORM_TYPES: Record<ManualPlatform, ManualPostType[]> = {
  linkedin: ["authority_post", "graphic", "short_video"],
  facebook: ["authority_post", "graphic", "short_video"],
  instagram: ["graphic", "short_video"],
  google_business: ["authority_post", "graphic"],
  youtube: ["short_video", "video_long_form"],
};

const FORMAT_LABELS: Record<ManualPostType, string> = {
  authority_post: "Text post",
  graphic: "Image / graphic",
  short_video: "Short video / Reel",
  video_long_form: "Long-form YouTube video",
};

const PLATFORMS: ManualPlatform[] = ["linkedin", "facebook", "instagram", "google_business", "youtube"];

const NEEDS_MEDIA = (postType: ManualPostType) => postType !== "authority_post";

const MEDIA_MATCHES = (file: MediaItem, postType: ManualPostType) => {
  const type = file.contentType.toLowerCase();
  if (postType === "graphic") return type.startsWith("image/");
  if (postType === "short_video" || postType === "video_long_form") return type.startsWith("video/");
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
  onListMedia?: typeof listMediaFiles;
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
  onListMedia = listMediaFiles,
}: NewPostDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const host = useHost();
  const [pending, startTransition] = useTransition();
  const [refreshingMedia, setRefreshingMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [allMedia, setAllMedia] = useState<MediaItem[]>(mediaFiles);
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaFilter, setMediaFilter] = useState<"source" | "all">("source");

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

  const refreshMedia = async () => {
    setRefreshingMedia(true);
    try {
      const answer = await onListMedia();
      if (answer.ok) {
        setAllMedia((current) => {
          const seen = new Set(answer.media.map((m) => m.mediaId));
          const extras = current.filter((m) => !seen.has(m.mediaId));
          return [...extras, ...answer.media];
        });
      }
    } finally {
      setRefreshingMedia(false);
    }
  };

  // Fetch the latest Media Server list when the modal opens so freshly uploaded files appear immediately.
  useEffect(() => {
    let active = true;
    void onListMedia()
      .then((answer) => {
        if (!active || !answer.ok) return;
        setAllMedia((current) => {
          const seen = new Set(answer.media.map((m) => m.mediaId));
          const extras = current.filter((m) => !seen.has(m.mediaId));
          return [...extras, ...answer.media];
        });
      })
      .catch(() => {
        // Keep SSR media list if refresh fails silently.
      });
    return () => {
      active = false;
    };
  }, [onListMedia]);

  const allCompatibleMedia = useMemo(
    () =>
      [...allMedia]
        .filter((file) => MEDIA_MATCHES(file, postType))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allMedia, postType],
  );

  const sourceCompatibleCount = useMemo(
    () => allCompatibleMedia.filter((file) => file.kind === "source").length,
    [allCompatibleMedia],
  );

  // Show user-uploaded ("source") files by default when any exist so AI-generated graphics do not bury them.
  const effectiveMediaFilter = mediaFilter === "source" && sourceCompatibleCount === 0 ? "all" : mediaFilter;

  const compatibleMedia = useMemo(() => {
    const query = mediaSearch.trim().toLowerCase();
    return allCompatibleMedia.filter((file) => {
      if (effectiveMediaFilter === "source" && file.kind !== "source" && file.mediaId !== mediaId) return false;
      if (query && !file.name.toLowerCase().includes(query) && file.mediaId !== mediaId) return false;
      return true;
    });
  }, [allCompatibleMedia, effectiveMediaFilter, mediaSearch, mediaId]);

  const handleUploadInline = async (app: GeekSocialApp) => {
    setProblem(null);
    setUploading(true);
    setUploadPercent(null);
    const stopProgress = app.onProgress((progress) => {
      if (progress.phase === "sending") setUploadPercent(progress.percent);
      else if (progress.phase === "confirming") setUploadPercent(100);
    });
    try {
      const picked = await app.chooseMedia();
      if (picked.kind === "cancelled") return;
      if (picked.kind === "refused") {
        setProblem(picked.why);
        return;
      }
      const chosen = picked.file;
      if (postType === "graphic" && !chosen.type.toLowerCase().startsWith("image/")) {
        setProblem("Choose an image file (PNG, JPEG, WebP, AVIF, or GIF) for an image post.");
        return;
      }
      if ((postType === "short_video" || postType === "video_long_form") && !chosen.type.toLowerCase().startsWith("video/")) {
        setProblem("Choose a video file for a video post.");
        return;
      }
      const reading = await askUploadTicket({ fileName: chosen.name, contentType: chosen.type, bytes: chosen.bytes });
      if (!reading.ok) {
        setProblem(reading.error);
        return;
      }
      const outcome = await app.upload(chosen.id, reading.ticket);
      if (outcome.kind === "uploaded") {
        const uploadedItem: MediaItem = {
          mediaId: outcome.mediaId,
          kind: "source",
          contentType: chosen.type,
          bytes: outcome.bytes,
          name: outcome.name,
          createdAt: new Date().toISOString(),
        };
        setAllMedia((current) => [uploadedItem, ...current.filter((item) => item.mediaId !== uploadedItem.mediaId)]);
        setMediaId(outcome.mediaId);
        toast.success(`Uploaded "${outcome.name}" and selected it.`);
      } else if (outcome.kind === "failed") {
        setProblem(outcome.why);
      } else {
        setProblem(outcome.why);
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      stopProgress();
      setUploading(false);
      setUploadPercent(null);
    }
  };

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
  const busy = pending || uploading;
  const canUploadHere = host.kind === "app";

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
          ? "Upload an image or choose one from Media Server."
          : "Upload a video or choose one from Media Server.",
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
        if (!busy) onClose();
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
            disabled={busy}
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
                disabled={busy}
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
                disabled={busy}
                onChange={(e) => handlePostTypeChange(e.target.value as ManualPostType)}
                className={fieldClass}
              >
                {PLATFORM_TYPES[platform].map((type) => (
                  <option key={type} value={type}>
                    {FORMAT_LABELS[type]}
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
              disabled={busy}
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
              disabled={busy}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Write your post caption..."
              className={fieldClass}
            />
          </div>

          {NEEDS_MEDIA(postType) ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="new-post-media" className={labelClass}>
                  {postType === "graphic" ? "Image file" : "Video file"}{" "}
                  <span className="font-normal text-soft">
                    ({compatibleMedia.length} of {allCompatibleMedia.length})
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || refreshingMedia}
                    onClick={() => void refreshMedia()}
                    className="text-xs font-semibold text-navy underline hover:text-orange disabled:opacity-50"
                  >
                    {refreshingMedia ? "Refreshing..." : "Refresh list"}
                  </button>
                  {canUploadHere ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUploadInline(host.app)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy hover:bg-slate-50 disabled:opacity-50"
                    >
                      {uploading
                        ? uploadPercent !== null
                          ? `Uploading ${uploadPercent}%`
                          : "Uploading..."
                        : postType === "graphic"
                          ? "Upload image"
                          : "Upload video"}
                    </button>
                  ) : null}
                </div>
              </div>

              {allCompatibleMedia.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      aria-label="Search media files"
                      value={mediaSearch}
                      disabled={busy}
                      onChange={(e) => setMediaSearch(e.target.value)}
                      placeholder="Filter by filename..."
                      className={`${fieldClass} flex-1 min-w-[160px]`}
                    />
                    {sourceCompatibleCount > 0 ? (
                      <div role="group" aria-label="Filter media source" className="flex shrink-0 overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setMediaFilter("source")}
                          aria-pressed={effectiveMediaFilter === "source"}
                          className={`px-2.5 py-1.5 ${effectiveMediaFilter === "source" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"}`}
                        >
                          My uploads ({sourceCompatibleCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setMediaFilter("all")}
                          aria-pressed={effectiveMediaFilter === "all"}
                          className={`border-l border-slate-300 px-2.5 py-1.5 ${effectiveMediaFilter === "all" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"}`}
                        >
                          All ({allCompatibleMedia.length})
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <select
                    id="new-post-media"
                    value={mediaId}
                    disabled={busy}
                    onChange={(e) => setMediaId(e.target.value)}
                    className={fieldClass}
                  >
                    <option value="">
                      {compatibleMedia.length === 0
                        ? "No files match your filter"
                        : `Choose a file (${compatibleMedia.length} shown, newest first)`}
                    </option>
                    {compatibleMedia.slice(0, 100).map((file) => (
                      <option key={file.mediaId} value={file.mediaId}>
                        {file.name} ({file.createdAt.slice(0, 10)})
                      </option>
                    ))}
                  </select>
                  {compatibleMedia.length > 100 ? (
                    <p className="text-xs text-soft">
                      Showing the newest 100 of {compatibleMedia.length} files. Type in the filter box above to narrow down.
                    </p>
                  ) : null}
                </div>
              ) : (
                <Notice tone="info">
                  No matching {postType === "graphic" ? "image" : "video"} is on the Media Server yet.{" "}
                  {canUploadHere ? (
                    "Click Upload above to add one right now."
                  ) : (
                    <Link href="/uploads" className="font-semibold underline">
                      Upload one on Media Server
                    </Link>
                  )}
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
                disabled={busy}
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
                  disabled={busy}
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
                disabled={busy}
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
                disabled={busy}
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
                      disabled={busy}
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
                      disabled={busy}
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
                    disabled={busy}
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
                    disabled={busy}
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
                    disabled={busy}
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
          <button type="button" disabled={busy} onClick={onClose} className={buttonClass.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClass.primary}>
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
