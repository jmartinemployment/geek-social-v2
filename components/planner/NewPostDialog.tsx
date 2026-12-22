"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createManualPost, listMediaFiles, type CreateManualPostResult } from "@/app/(app)/planner/actions";
import { MediaPickerField } from "@/components/planner/MediaPickerField";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { instantOf, isYouTubeVideo, networkOf, supportsFirstComment } from "@/lib/accounts";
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

function sharedFormats(selected: ManualPlatform[]): ManualPostType[] {
  if (selected.length === 0) return [];
  return PLATFORM_TYPES[selected[0]].filter((type) =>
    selected.every((platform) => PLATFORM_TYPES[platform].includes(type)),
  );
}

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
 * Modal composer to manually author standalone post drafts for one or more platforms and optionally
 * schedule them immediately on connected accounts without running an AI repurposing workflow.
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
  const [pending, startTransition] = useTransition();
  const [refreshingMedia, setRefreshingMedia] = useState(false);
  const [allMedia, setAllMedia] = useState<MediaItem[]>(mediaFiles);

  const initialPlatform: ManualPlatform = useMemo(() => {
    const first = accounts?.find((a) => a.status === "connected");
    if (first) {
      const net = networkOf(first.platform);
      if (PLATFORMS.includes(net as ManualPlatform)) return net as ManualPlatform;
    }
    return "linkedin";
  }, [accounts]);

  const [selectedPlatforms, setSelectedPlatforms] = useState<ManualPlatform[]>([initialPlatform]);
  const [postType, setPostType] = useState<ManualPostType>(PLATFORM_TYPES[initialPlatform][0]);
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [firstCommentText, setFirstCommentText] = useState("");
  const [mediaId, setMediaId] = useState("");

  const accountsByPlatform = useMemo(() => {
    const map: Record<ManualPlatform, SocialAccount[]> = {
      linkedin: [],
      facebook: [],
      instagram: [],
      google_business: [],
      youtube: [],
    };
    for (const acc of accounts ?? []) {
      const net = networkOf(acc.platform);
      if (net && PLATFORMS.includes(net as ManualPlatform)) {
        map[net as ManualPlatform].push(acc);
      }
    }
    return map;
  }, [accounts]);

  const [accountByPlatform, setAccountByPlatform] = useState<Record<ManualPlatform, string>>(() => ({
    linkedin: accountsByPlatform.linkedin[0]?.id ?? "",
    facebook: accountsByPlatform.facebook[0]?.id ?? "",
    instagram: accountsByPlatform.instagram[0]?.id ?? "",
    google_business: accountsByPlatform.google_business[0]?.id ?? "",
    youtube: accountsByPlatform.youtube[0]?.id ?? "",
  }));

  const [scheduleNow, setScheduleNow] = useState(selectedPlatforms.some((p) => accountsByPlatform[p].length > 0));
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
        // jsdom fallback stays visible.
      }
    }
  }, []);

  const mergeMedia = (incoming: MediaItem[]) => {
    setAllMedia((current) => {
      const seen = new Set(incoming.map((m) => m.mediaId));
      return [...current.filter((m) => !seen.has(m.mediaId)), ...incoming];
    });
  };

  const refreshMedia = async () => {
    setRefreshingMedia(true);
    try {
      const answer = await onListMedia();
      if (answer.ok) mergeMedia(answer.media);
    } finally {
      setRefreshingMedia(false);
    }
  };

  useEffect(() => {
    let active = true;
    void onListMedia()
      .then((answer) => {
        if (active && answer.ok) mergeMedia(answer.media);
      })
      .catch(() => {
        // Keep initial SSR media list on silent refresh failure.
      });
    return () => {
      active = false;
    };
  }, [onListMedia]);

  const availableFormats = useMemo(() => sharedFormats(selectedPlatforms), [selectedPlatforms]);
  const hasYouTubeVideo = selectedPlatforms.some((p) => isYouTubeVideo(postType, p));
  const canFirstComment = selectedPlatforms.some((p) => supportsFirstComment(p));
  const canHashtags = selectedPlatforms.includes("linkedin");

  const togglePlatform = (platform: ManualPlatform) => {
    setProblem(null);
    const exists = selectedPlatforms.includes(platform);
    const next = exists
      ? selectedPlatforms.filter((p) => p !== platform)
      : PLATFORMS.filter((p) => p === platform || selectedPlatforms.includes(p));
    setSelectedPlatforms(next);
    const shared = sharedFormats(next);
    if (shared.length > 0 && !shared.includes(postType)) {
      setPostType(shared[0]);
      if (shared[0] === "authority_post") setMediaId("");
    }
    if (!next.some((p) => accountsByPlatform[p].length > 0)) setScheduleNow(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);

    if (selectedPlatforms.length === 0) return setProblem("Choose at least one platform.");
    if (availableFormats.length === 0 || !availableFormats.includes(postType)) {
      return setProblem("The selected platforms do not share a common format. Adjust your platform checkboxes.");
    }

    const trimmedBody = bodyText.trim();
    if (!trimmedBody) return setProblem("Post text is required.");
    if (NEEDS_MEDIA(postType) && !mediaId) {
      return setProblem(
        postType === "graphic"
          ? "Upload an image or choose one from Media Server."
          : "Upload a video or choose one from Media Server.",
      );
    }

    let scheduledForIso: string | undefined;
    if (scheduleNow) {
      const missingAccount = selectedPlatforms.find((p) => !accountByPlatform[p]);
      if (missingAccount) {
        return setProblem(`Connect a ${platformWords(missingAccount)} account first, uncheck it, or save as drafts instead.`);
      }
      const parsed = instantOf(whenLocal);
      if (!parsed) return setProblem("Choose a valid date and time.");
      scheduledForIso = parsed.toISOString();
      if (hasYouTubeVideo && (!youTubePrivacy || youTubeMadeForKids === null || youTubeAlteredContent === null)) {
        return setProblem("Answer all three YouTube questions before scheduling.");
      }
    }

    startTransition(async () => {
      const succeeded: ManualPlatform[] = [];
      const failures: string[] = [];

      for (const platform of selectedPlatforms) {
        const allowFirstComment = supportsFirstComment(platform);
        const allowHashtags = platform === "linkedin";
        const isYt = isYouTubeVideo(postType, platform);

        const result: CreateManualPostResult = await onCreate({
          draft: {
            platform,
            postType,
            title: title.trim() || null,
            bodyText: trimmedBody,
            mediaId: NEEDS_MEDIA(postType) ? mediaId : null,
            hashtags: allowHashtags ? parseHashtags(hashtagsRaw) : null,
            linkUrl: linkUrl.trim() || null,
            firstCommentText: allowFirstComment && firstCommentText.trim() ? firstCommentText.trim() : null,
          },
          ...(scheduleNow && scheduledForIso
            ? {
                schedule: {
                  accountId: accountByPlatform[platform],
                  scheduledFor: scheduledForIso,
                  ...(isYt && youTubePrivacy && youTubeMadeForKids !== null && youTubeAlteredContent !== null
                    ? { youTube: { privacy: youTubePrivacy, madeForKids: youTubeMadeForKids, alteredContent: youTubeAlteredContent } }
                    : {}),
                  ...(allowFirstComment && firstCommentText.trim() ? { firstCommentText: firstCommentText.trim() } : {}),
                },
              }
            : {}),
        });

        if (result.ok) succeeded.push(platform);
        else failures.push(`${platformWords(platform)}: ${result.error}`);
      }

      if (failures.length === 0) {
        const count = succeeded.length;
        toast.success(
          scheduleNow
            ? count === 1 ? "Post created and scheduled." : `Created and scheduled ${count} posts.`
            : count === 1 ? "Draft saved to Calendar." : `Saved ${count} drafts to Calendar.`,
        );
        onClose();
        return;
      }

      if (succeeded.length > 0) {
        setSelectedPlatforms((current) => current.filter((p) => !succeeded.includes(p)));
        toast.success(`Saved ${succeeded.map(platformWords).join(", ")}.`);
      }
      setProblem(failures.join(" | "));
    });
  };

  const submitLabel = pending
    ? "Saving..."
    : scheduleNow
      ? selectedPlatforms.length > 1 ? `Schedule ${selectedPlatforms.length} posts` : "Schedule post"
      : selectedPlatforms.length > 1 ? `Save ${selectedPlatforms.length} drafts` : "Save draft";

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
          <h2 id={titleId} className="font-heading text-lg font-bold tracking-tight">New post</h2>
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

          <fieldset className="space-y-2">
            <legend className={labelClass}>Platforms</legend>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((platform) => {
                const checked = selectedPlatforms.includes(platform);
                return (
                  <label
                    key={platform}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                      checked ? "border-navy bg-navy/5 text-navy" : "border-slate-300 bg-white text-slate-700 hover:border-slate-400"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={pending}
                      onChange={() => togglePlatform(platform)}
                      className="h-4 w-4 accent-orange"
                    />
                    {platformWords(platform)}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div>
            <label htmlFor="new-post-type" className={labelClass}>Format</label>
            {availableFormats.length > 0 ? (
              <select
                id="new-post-type"
                value={availableFormats.includes(postType) ? postType : availableFormats[0]}
                disabled={pending}
                onChange={(e) => {
                  const next = e.target.value as ManualPostType;
                  setPostType(next);
                  if (next === "authority_post") setMediaId("");
                  setProblem(null);
                }}
                className={fieldClass}
              >
                {availableFormats.map((type) => (
                  <option key={type} value={type}>{FORMAT_LABELS[type]}</option>
                ))}
              </select>
            ) : (
              <Notice tone="warn">
                {selectedPlatforms.length === 0
                  ? "Select at least one platform above."
                  : "These platforms do not share a common post format. Adjust your platform selection."}
              </Notice>
            )}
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
              <label htmlFor="new-post-body" className={labelClass}>Post text</label>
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

          {availableFormats.length > 0 && NEEDS_MEDIA(postType) ? (
            <MediaPickerField
              kind={postType === "graphic" ? "image" : "video"}
              allMedia={allMedia}
              onMediaAdded={(item) => setAllMedia((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])}
              value={mediaId}
              onChange={setMediaId}
              disabled={pending}
              refreshing={refreshingMedia}
              onRefresh={() => void refreshMedia()}
              onError={setProblem}
            />
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-post-link" className={labelClass}>Link URL (optional)</label>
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
                <label htmlFor="new-post-hashtags" className={labelClass}>Hashtags (LinkedIn, optional)</label>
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
                First comment (LinkedIn / Facebook, optional)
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
                className="h-4 w-4 accent-orange"
              />
              Schedule {selectedPlatforms.length > 1 ? "these posts" : "this post"} now
            </label>

            {scheduleNow ? (
              <div className="space-y-3">
                <div>
                  <label htmlFor="new-post-when" className={labelClass}>Date and time</label>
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

                {selectedPlatforms.map((platform) => {
                  const list = accountsByPlatform[platform];
                  return (
                    <div key={platform}>
                      <label htmlFor={`new-post-account-${platform}`} className={labelClass}>
                        {platformWords(platform)} account
                      </label>
                      {list.length > 0 ? (
                        <select
                          id={`new-post-account-${platform}`}
                          value={accountByPlatform[platform]}
                          disabled={pending}
                          onChange={(e) => setAccountByPlatform((current) => ({ ...current, [platform]: e.target.value }))}
                          className={fieldClass}
                        >
                          {list.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {accountPlatformWords(acc.platform)}: {acc.displayName}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Notice tone="warn">
                          No {platformWords(platform)} account is connected.{" "}
                          <Link href="/accounts" className="font-semibold underline">Connect one on Accounts</Link>.
                        </Notice>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-soft">Saves immediately as approved drafts in Calendar → List.</p>
            )}

            {scheduleNow && hasYouTubeVideo ? (
              <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="new-post-yt-privacy" className={labelClass}>YouTube privacy</label>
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
                  <label htmlFor="new-post-yt-kids" className={labelClass}>Made for kids?</label>
                  <select
                    id="new-post-yt-kids"
                    value={youTubeMadeForKids === null ? "" : String(youTubeMadeForKids)}
                    disabled={pending}
                    onChange={(e) => setYouTubeMadeForKids(e.target.value === "" ? null : e.target.value === "true")}
                    className={fieldClass}
                  >
                    <option value="">Choose...</option>
                    <option value="false">No</option>
                    <option value="true">Yes</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-post-yt-altered" className={labelClass}>Altered content?</label>
                  <select
                    id="new-post-yt-altered"
                    value={youTubeAlteredContent === null ? "" : String(youTubeAlteredContent)}
                    disabled={pending}
                    onChange={(e) => setYouTubeAlteredContent(e.target.value === "" ? null : e.target.value === "true")}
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
          <button type="button" disabled={pending} onClick={onClose} className={buttonClass.secondary}>Cancel</button>
          <button type="submit" disabled={pending} className={buttonClass.primary}>{submitLabel}</button>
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
      {open ? <NewPostDialog accounts={accounts} mediaFiles={mediaFiles} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
