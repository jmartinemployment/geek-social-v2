"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createManualPost, listMediaFiles, listSmartQueues, type CreateManualPostResult } from "@/app/(app)/planner/actions";
import { MediaPickerField, type MediaPickerKind } from "@/components/planner/MediaPickerField";
import { UtmParamsField } from "@/components/planner/UtmParamsField";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { REEL_LEAD_MINUTES, instantOf, isReel, isYouTubeVideo, networkOf, supportsFirstComment } from "@/lib/accounts";
import type { SocialAccount, UtmParams, YouTubeSettings } from "@/lib/geekapi/publishing/types";
import type { SmartQueue } from "@/lib/geekapi/publishing/strategy-queues-types";
import type { MediaItem } from "@/lib/geekapi/runs/types";
import { normalizeUtmParams } from "@/lib/utm";
import { accountPlatformWords, platformWords } from "@/lib/words";

export type ManualPlatform = "linkedin" | "facebook" | "instagram" | "threads" | "google_business" | "youtube";
export type ManualPostType =
  | "authority_post"
  | "graphic"
  | "carousel_images"
  | "carousel_pdf"
  | "short_video"
  | "video_long_form";
export type DeliveryMode = "now" | "schedule" | "queue" | "draft";

const PLATFORM_TYPES: Record<ManualPlatform, ManualPostType[]> = {
  linkedin: ["authority_post", "graphic", "carousel_pdf", "short_video"],
  facebook: ["authority_post", "graphic", "carousel_images", "short_video"],
  instagram: ["graphic", "carousel_images", "short_video"],
  threads: ["authority_post", "graphic", "carousel_images", "short_video"],
  google_business: ["graphic"],
  youtube: ["short_video", "video_long_form"],
};

const FORMAT_LABELS: Record<ManualPostType, string> = {
  authority_post: "Text post (no media)",
  graphic: "Image / graphic (.jpg, .png, .webp, .gif, .avif)",
  carousel_images: "Multi-image carousel (2 to 10 images: .jpg, .png, .webp for IG/FB/Threads)",
  carousel_pdf: "PDF carousel (.pdf for LinkedIn)",
  short_video: "Short video / Reel (.mp4, .mov, .webm)",
  video_long_form: "Long-form YouTube video (.mp4, .mov, .webm)",
};

const QUICK_MEDIA_TYPES: readonly {
  type: ManualPostType;
  label: string;
  hint: string;
  preferredPlatforms: readonly ManualPlatform[];
}[] = [
  { type: "authority_post", label: "Text", hint: ".txt or type", preferredPlatforms: ["linkedin", "facebook", "threads"] },
  { type: "graphic", label: "Image", hint: ".jpg .png .webp .gif", preferredPlatforms: ["linkedin", "facebook", "instagram", "threads", "google_business"] },
  { type: "carousel_images", label: "Carousel", hint: "2-10 images (IG/FB/TH)", preferredPlatforms: ["instagram", "threads", "facebook"] },
  { type: "carousel_pdf", label: "PDF", hint: ".pdf (LinkedIn)", preferredPlatforms: ["linkedin"] },
  { type: "short_video", label: "Video / Reel", hint: ".mp4 .mov .webm", preferredPlatforms: ["instagram", "facebook", "threads", "linkedin", "youtube"] },
];

const CHAR_LIMITS: Record<ManualPlatform, number> = {
  linkedin: 3000,
  instagram: 2200,
  threads: 500,
  facebook: 63206,
  google_business: 1500,
  youtube: 5000,
};

const PLATFORMS: ManualPlatform[] = ["linkedin", "facebook", "instagram", "threads", "google_business", "youtube"];
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;

const NEEDS_SINGLE_MEDIA = (postType: ManualPostType) =>
  postType === "graphic" || postType === "carousel_pdf" || postType === "short_video" || postType === "video_long_form";

function pickerKindFor(postType: ManualPostType): MediaPickerKind | null {
  switch (postType) {
    case "graphic":
      return "image";
    case "carousel_images":
      return "multi_image";
    case "carousel_pdf":
      return "pdf";
    case "short_video":
    case "video_long_form":
      return "video";
    default:
      return null;
  }
}

export function sharedFormats(selected: ManualPlatform[]): ManualPostType[] {
  if (selected.length === 0) return [];
  return PLATFORM_TYPES[selected[0]].filter((type) =>
    selected.every((platform) => PLATFORM_TYPES[platform].includes(type)),
  );
}

export function defaultLocalTime(leadMinutes = 15): string {
  const target = new Date(Date.now() + leadMinutes * 60_000);
  target.setSeconds(0, 0);
  const rem = target.getMinutes() % 5;
  if (rem !== 0) target.setMinutes(target.getMinutes() + (5 - rem));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

function isBeforeReelLead(target: Date): boolean {
  return target.getTime() - Date.now() < REEL_LEAD_MINUTES * 60_000;
}

function parseHashtags(raw: string): string[] | null {
  const items = raw
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
  return items.length > 0 ? items : null;
}

export function stripUrls(text: string): string {
  return text
    .replace(URL_PATTERN, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function hasUrl(text: string): boolean {
  URL_PATTERN.lastIndex = 0;
  return URL_PATTERN.test(text);
}

function inferDefaultsFromMedia(
  initialMedia: MediaItem | null | undefined,
  initialPostType: ManualPostType | undefined,
  accounts: SocialAccount[] | null,
): { platforms: ManualPlatform[]; postType: ManualPostType; mediaId: string } {
  const connected = new Set<ManualPlatform>();
  for (const acc of accounts ?? []) {
    if (acc.status !== "connected") continue;
    const net = networkOf(acc.platform);
    if (net && PLATFORMS.includes(net as ManualPlatform)) connected.add(net as ManualPlatform);
  }

  const pickFirst = (candidates: ManualPlatform[]): ManualPlatform =>
    candidates.find((p) => connected.has(p)) ?? candidates[0];

  if (initialMedia) {
    const ct = initialMedia.contentType.toLowerCase();
    if (ct === "application/pdf") {
      return {
        platforms: ["linkedin"],
        postType: initialPostType ?? "carousel_pdf",
        mediaId: initialMedia.mediaId,
      };
    }
    if (ct.startsWith("video/")) {
      const target = pickFirst(["instagram", "facebook", "linkedin", "youtube"]);
      const type = initialPostType && PLATFORM_TYPES[target].includes(initialPostType) ? initialPostType : "short_video";
      return {
        platforms: [target],
        postType: type,
        mediaId: initialMedia.mediaId,
      };
    }
    if (ct.startsWith("image/")) {
      const target = pickFirst(["linkedin", "facebook", "instagram", "google_business"]);
      const type = initialPostType && PLATFORM_TYPES[target].includes(initialPostType) ? initialPostType : "graphic";
      return {
        platforms: [target],
        postType: type,
        mediaId: initialMedia.mediaId,
      };
    }
  }

  const firstPlatform = pickFirst(PLATFORMS);
  const resolvedType =
    initialPostType && PLATFORM_TYPES[firstPlatform].includes(initialPostType)
      ? initialPostType
      : PLATFORM_TYPES[firstPlatform][0];

  return {
    platforms: [firstPlatform],
    postType: resolvedType,
    mediaId: "",
  };
}

export interface PostComposerProps {
  accounts: SocialAccount[] | null;
  mediaFiles?: MediaItem[];
  smartQueues?: SmartQueue[];
  initialMedia?: MediaItem | null;
  initialPostType?: ManualPostType;
  mode?: "inline" | "modal";
  onSuccess?: () => void;
  onCancel?: () => void;
  onCreate?: typeof createManualPost;
  onListMedia?: typeof listMediaFiles;
  onListQueues?: typeof listSmartQueues;
}

/**
 * Shared multi-platform manual post composer used inline on /post and inside NewPostDialog.
 * Supports Post now, Schedule, Add to Smart Queue, and Save draft, visual media previews, LinkedIn PDF carousels,
 * Instagram/Facebook multi-image carousels (2 to 10 slides), automatic 35-minute Reel scheduling,
 * per-platform caption overrides, character counters, and a 1-click Instagram URL stripper.
 */
export function PostComposer({
  accounts,
  mediaFiles = [],
  smartQueues = [],
  initialMedia = null,
  initialPostType,
  mode = "inline",
  onSuccess,
  onCancel,
  onCreate = createManualPost,
  onListMedia = listMediaFiles,
  onListQueues = listSmartQueues,
}: PostComposerProps) {
  const idPrefix = useId();
  const toast = useToast();
  const [transitionPending, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const pending = submitting || transitionPending;
  const [refreshingMedia, setRefreshingMedia] = useState(false);
  const [allQueues, setAllQueues] = useState<SmartQueue[]>(smartQueues);
  const [loadedQueues, setLoadedQueues] = useState(smartQueues.length > 0);
  const [loadingQueues, setLoadingQueues] = useState(false);

  const [allMedia, setAllMedia] = useState<MediaItem[]>(() => {
    if (!initialMedia) return mediaFiles;
    return [initialMedia, ...mediaFiles.filter((m) => m.mediaId !== initialMedia.mediaId)];
  });

  const accountsByPlatform = useMemo(() => {
    const map: Record<ManualPlatform, SocialAccount[]> = {
      linkedin: [],
      facebook: [],
      instagram: [],
      threads: [],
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

  const queuesByPlatform = useMemo(() => {
    const map: Record<ManualPlatform, SmartQueue[]> = {
      linkedin: [],
      facebook: [],
      instagram: [],
      threads: [],
      google_business: [],
      youtube: [],
    };
    for (const q of allQueues) {
      if (PLATFORMS.includes(q.platform as ManualPlatform)) {
        map[q.platform as ManualPlatform].push(q);
      }
    }
    return map;
  }, [allQueues]);

  const defaults = useMemo(
    () => inferDefaultsFromMedia(initialMedia, initialPostType, accounts),
    // Initialize once from the opening props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [selectedPlatforms, setSelectedPlatforms] = useState<ManualPlatform[]>(defaults.platforms);
  const [postType, setPostType] = useState<ManualPostType>(defaults.postType);
  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [platformCaptions, setPlatformCaptions] = useState<Partial<Record<ManualPlatform, string>>>({});
  const [activeCaptionTab, setActiveCaptionTab] = useState<"default" | ManualPlatform>("default");
  const [linkUrl, setLinkUrl] = useState("");
  const [utmParams, setUtmParams] = useState<UtmParams>({});
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [firstCommentText, setFirstCommentText] = useState("");
  const [mediaId, setMediaId] = useState(defaults.mediaId);
  const [slideMediaIds, setSlideMediaIds] = useState<string[]>([]);

  const [accountIdsByPlatform, setAccountIdsByPlatform] = useState<Record<ManualPlatform, string[]>>(() => ({
    linkedin: accountsByPlatform.linkedin[0] ? [accountsByPlatform.linkedin[0].id] : [],
    facebook: accountsByPlatform.facebook[0] ? [accountsByPlatform.facebook[0].id] : [],
    instagram: accountsByPlatform.instagram[0] ? [accountsByPlatform.instagram[0].id] : [],
    threads: accountsByPlatform.threads[0] ? [accountsByPlatform.threads[0].id] : [],
    google_business: accountsByPlatform.google_business[0] ? [accountsByPlatform.google_business[0].id] : [],
    youtube: accountsByPlatform.youtube[0] ? [accountsByPlatform.youtube[0].id] : [],
  }));

  const toggleAccountForPlatform = (platform: ManualPlatform, accountId: string) => {
    setProblem(null);
    setAccountIdsByPlatform((current) => {
      const list = current[platform];
      const next = list.includes(accountId) ? list.filter((id) => id !== accountId) : [...list, accountId];
      return { ...current, [platform]: next };
    });
  };

  const toggleAllAccountsForPlatform = (platform: ManualPlatform) => {
    setProblem(null);
    const allIds = accountsByPlatform[platform].map((acc) => acc.id);
    setAccountIdsByPlatform((current) => {
      const allSelected = allIds.length > 0 && allIds.every((id) => current[platform].includes(id));
      return { ...current, [platform]: allSelected ? (allIds[0] ? [allIds[0]] : []) : allIds };
    });
  };

  const [queueByPlatform, setQueueByPlatform] = useState<Record<ManualPlatform, string>>(() => ({
    linkedin: queuesByPlatform.linkedin[0]?.id ?? "",
    facebook: queuesByPlatform.facebook[0]?.id ?? "",
    instagram: queuesByPlatform.instagram[0]?.id ?? "",
    threads: queuesByPlatform.threads[0]?.id ?? "",
    google_business: queuesByPlatform.google_business[0]?.id ?? "",
    youtube: queuesByPlatform.youtube[0]?.id ?? "",
  }));

  const ensureQueuesLoaded = () => {
    if (loadedQueues || loadingQueues) return;
    setLoadingQueues(true);
    void onListQueues()
      .then((answer) => {
        if (answer.ok) {
          setAllQueues(answer.queues);
          setQueueByPlatform((current) => {
            const next = { ...current };
            for (const q of answer.queues) {
              const p = q.platform as ManualPlatform;
              if (PLATFORMS.includes(p) && !next[p]) next[p] = q.id;
            }
            return next;
          });
        }
      })
      .finally(() => {
        setLoadedQueues(true);
        setLoadingQueues(false);
      });
  };

  const initialHasReel = defaults.platforms.some((p) => isReel(defaults.postType, p));
  const initialCanSchedule = defaults.platforms.some((p) => accountsByPlatform[p].length > 0);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(initialCanSchedule ? "schedule" : "draft");
  const [whenLocal, setWhenLocal] = useState(() => defaultLocalTime(initialHasReel ? 35 : 15));
  const [youTubePrivacy, setYouTubePrivacy] = useState<YouTubeSettings["privacy"] | "">("");
  const [youTubeMadeForKids, setYouTubeMadeForKids] = useState<boolean | null>(null);
  const [youTubeAlteredContent, setYouTubeAlteredContent] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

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
  const hasMetaReel = selectedPlatforms.some((p) => isReel(postType, p));
  const canFirstComment = selectedPlatforms.some((p) => supportsFirstComment(p));
  const canHashtags = selectedPlatforms.includes("linkedin");
  const pickerKind = pickerKindFor(postType);

  const ensureReelLeadTime = (nextPlatforms: ManualPlatform[], nextType: ManualPostType) => {
    const needsReelLead = nextPlatforms.some((p) => isReel(nextType, p));
    if (!needsReelLead) return;
    setDeliveryMode((current) => (current === "now" ? "schedule" : current));
    setWhenLocal((current) => {
      const parsed = instantOf(current);
      if (!parsed || parsed.getTime() - Date.now() < (REEL_LEAD_MINUTES + 1) * 60_000) {
        return defaultLocalTime(35);
      }
      return current;
    });
  };

  const togglePlatform = (platform: ManualPlatform) => {
    setProblem(null);
    const exists = selectedPlatforms.includes(platform);
    const next = exists
      ? selectedPlatforms.filter((p) => p !== platform)
      : PLATFORMS.filter((p) => p === platform || selectedPlatforms.includes(p));
    setSelectedPlatforms(next);
    if (activeCaptionTab !== "default" && !next.includes(activeCaptionTab)) {
      setActiveCaptionTab("default");
    }
    const shared = sharedFormats(next);
    let nextType = postType;
    if (shared.length > 0 && !shared.includes(postType)) {
      nextType = shared[0];
      setPostType(nextType);
      if (nextType === "authority_post") setMediaId("");
    }
    if (!next.some((p) => accountsByPlatform[p].length > 0)) {
      setDeliveryMode("draft");
    }
    ensureReelLeadTime(next, nextType);
  };

  const handleFormatChange = (next: ManualPostType) => {
    const prevKind = pickerKindFor(postType);
    const nextKind = pickerKindFor(next);
    setPostType(next);
    if (next === "authority_post" || (prevKind !== nextKind && !(prevKind === "image" && nextKind === "multi_image"))) {
      setMediaId("");
      setSlideMediaIds([]);
    }
    setProblem(null);
    ensureReelLeadTime(selectedPlatforms, next);
  };

  const handleQuickMediaType = (next: ManualPostType, preferred: readonly ManualPlatform[]) => {
    const compatibleSelected = selectedPlatforms.filter((p) => PLATFORM_TYPES[p].includes(next));
    let nextPlatforms = compatibleSelected;
    if (nextPlatforms.length === 0) {
      const connectedPreferred = preferred.find((p) => accountsByPlatform[p].length > 0);
      nextPlatforms = [connectedPreferred ?? preferred[0]];
      setSelectedPlatforms(nextPlatforms);
    } else if (compatibleSelected.length !== selectedPlatforms.length) {
      setSelectedPlatforms(compatibleSelected);
    }
    const prevKind = pickerKindFor(postType);
    const nextKind = pickerKindFor(next);
    setPostType(next);
    if (next === "authority_post" || (prevKind !== nextKind && !(prevKind === "image" && nextKind === "multi_image"))) {
      setMediaId("");
      setSlideMediaIds([]);
    }
    setProblem(null);
    ensureReelLeadTime(nextPlatforms, next);
  };

  const effectiveCaptionFor = (platform: ManualPlatform): string => {
    const custom = platformCaptions[platform];
    return custom !== undefined && custom.trim().length > 0 ? custom.trim() : bodyText.trim();
  };

  const activeCaptionValue =
    activeCaptionTab === "default" ? bodyText : (platformCaptions[activeCaptionTab] ?? "");

  const setActiveCaptionValue = (nextValue: string) => {
    if (activeCaptionTab === "default") {
      setBodyText(nextValue);
    } else {
      setPlatformCaptions((current) => ({ ...current, [activeCaptionTab]: nextValue }));
    }
  };

  const activeLimit = useMemo(() => {
    if (activeCaptionTab !== "default") return CHAR_LIMITS[activeCaptionTab];
    if (selectedPlatforms.length === 0) return 3000;
    return Math.min(...selectedPlatforms.map((p) => CHAR_LIMITS[p]));
  }, [activeCaptionTab, selectedPlatforms]);

  const effectiveInstagramCaption = selectedPlatforms.includes("instagram") ? effectiveCaptionFor("instagram") : "";
  const instagramHasUrl = selectedPlatforms.includes("instagram") && hasUrl(effectiveInstagramCaption);

  const txtInputRef = useRef<HTMLInputElement | null>(null);

  const stripLinksForInstagram = () => {
    const cleaned = stripUrls(effectiveInstagramCaption);
    setPlatformCaptions((current) => ({ ...current, instagram: cleaned }));
    setActiveCaptionTab("instagram");
    toast.success("Removed links from your Instagram caption.");
  };

  const handleImportTxtFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".txt") && file.type && file.type !== "text/plain") {
      setProblem("Choose a .txt plain text file.");
      return;
    }
    if (file.size > 512 * 1024) {
      setProblem("That .txt file is larger than 512 KB. Choose a smaller text file.");
      return;
    }
    try {
      const content = (await file.text()).replace(/\r\n/g, "\n").trim();
      if (!content) {
        setProblem(`"${file.name}" is empty.`);
        return;
      }
      setProblem(null);
      setActiveCaptionValue(content);
      if (!title.trim()) {
        const derivedTitle = file.name.replace(/\.txt$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 255);
        if (derivedTitle) setTitle(derivedTitle);
      }
      toast.success(`Loaded text from ${file.name}.`);
    } catch {
      setProblem(`Could not read "${file.name}".`);
    }
  };

  const resetForm = () => {
    setTitle("");
    setBodyText("");
    setPlatformCaptions({});
    setActiveCaptionTab("default");
    setLinkUrl("");
    setUtmParams({});
    setHashtagsRaw("");
    setFirstCommentText("");
    setMediaId("");
    setSlideMediaIds([]);
    setWhenLocal(defaultLocalTime(hasMetaReel ? 35 : 15));
    setProblem(null);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setProblem(null);

    if (selectedPlatforms.length === 0) return setProblem("Choose at least one platform.");
    if (availableFormats.length === 0 || !availableFormats.includes(postType)) {
      return setProblem("The selected platforms do not share a common format. Adjust your platform checkboxes.");
    }

    const emptyCaptionPlatform = selectedPlatforms.find((p) => !effectiveCaptionFor(p));
    if (emptyCaptionPlatform) {
      return setProblem(`Post text is required for ${platformWords(emptyCaptionPlatform)}.`);
    }

    if (postType === "carousel_images") {
      if (slideMediaIds.length < 2 || slideMediaIds.length > 10) {
        return setProblem("Choose between 2 and 10 slide images for a multi-image carousel.");
      }
    } else if (NEEDS_SINGLE_MEDIA(postType) && !mediaId) {
      return setProblem(
        postType === "graphic"
          ? "Upload an image or choose one from Media Server."
          : postType === "carousel_pdf"
            ? "Upload a PDF or choose one from Media Server."
            : "Upload a video or choose one from Media Server.",
      );
    }

    if (deliveryMode === "queue") {
      const missingQueue = selectedPlatforms.find((p) => !queueByPlatform[p]);
      if (missingQueue) {
        return setProblem(
          `Create a Smart Queue for ${platformWords(missingQueue)} on Queues first, or choose Schedule / Save draft.`,
        );
      }
    }

    const willPublishOrSchedule = deliveryMode === "now" || deliveryMode === "schedule";
    let scheduledForIso: string | undefined;
    if (willPublishOrSchedule) {
      const disconnectedPlatform = selectedPlatforms.find((p) => accountsByPlatform[p].length === 0);
      if (disconnectedPlatform) {
        return setProblem(
          `Connect a ${platformWords(disconnectedPlatform)} account first, uncheck it, or save as drafts instead.`,
        );
      }
      const uncheckedPlatform = selectedPlatforms.find((p) => accountIdsByPlatform[p].length === 0);
      if (uncheckedPlatform) {
        return setProblem(`Choose at least one ${platformWords(uncheckedPlatform)} account to post to.`);
      }
      if (deliveryMode === "now" && hasMetaReel) {
        return setProblem(
          "Meta requires Instagram and Facebook Reels to be scheduled at least 30 minutes ahead. Choose Schedule instead.",
        );
      }
      if (deliveryMode === "schedule") {
        const parsed = instantOf(whenLocal);
        if (!parsed) return setProblem("Choose a valid date and time.");
        if (hasMetaReel && isBeforeReelLead(parsed)) {
          return setProblem(
            `Instagram and Facebook Reels must be scheduled at least ${REEL_LEAD_MINUTES} minutes ahead.`,
          );
        }
        scheduledForIso = parsed.toISOString();
      }
      if (hasYouTubeVideo && (!youTubePrivacy || youTubeMadeForKids === null || youTubeAlteredContent === null)) {
        return setProblem("Answer all three YouTube questions before publishing or scheduling.");
      }
    }

    submittingRef.current = true;
    setSubmitting(true);

    startTransition(async () => {
      let keepLockedForClose = false;
      try {
        const succeededPlatforms: ManualPlatform[] = [];
        const succeededAccounts: Array<{ platform: ManualPlatform; accountId: string; label: string }> = [];
        const failures: string[] = [];

        const normalizedUtm = linkUrl.trim() ? normalizeUtmParams(utmParams) : null;

        for (const platform of selectedPlatforms) {
          const allowFirstComment = supportsFirstComment(platform);
          const allowHashtags = platform === "linkedin";
          const isYt = isYouTubeVideo(postType, platform);
          const captionForPlatform = effectiveCaptionFor(platform);
          const allowUtm = platform !== "instagram" && normalizedUtm !== null;

          const baseDraft = {
            platform,
            postType,
            title: title.trim() || null,
            bodyText: captionForPlatform,
            mediaId:
              postType === "carousel_images"
                ? slideMediaIds[0]
                : NEEDS_SINGLE_MEDIA(postType)
                  ? mediaId
                  : null,
            ...(postType === "carousel_images" ? { slideMediaIds } : {}),
            hashtags: allowHashtags ? parseHashtags(hashtagsRaw) : null,
            linkUrl: linkUrl.trim() || null,
            firstCommentText: allowFirstComment && firstCommentText.trim() ? firstCommentText.trim() : null,
          };

          if (willPublishOrSchedule) {
            const targetIds = accountIdsByPlatform[platform];
            let allPlatformAccountsSucceeded = true;
            for (const targetAccountId of targetIds) {
              const targetAccount = accountsByPlatform[platform].find((a) => a.id === targetAccountId);
              const targetLabel = targetAccount
                ? `${accountPlatformWords(targetAccount.platform)}: ${targetAccount.displayName}`
                : platformWords(platform);

              const result: CreateManualPostResult = await onCreate({
                draft: baseDraft,
                schedule: {
                  accountId: targetAccountId,
                  ...(deliveryMode === "now" ? { publishNow: true } : { scheduledFor: scheduledForIso }),
                  ...(isYt && youTubePrivacy && youTubeMadeForKids !== null && youTubeAlteredContent !== null
                    ? {
                        youTube: {
                          privacy: youTubePrivacy,
                          madeForKids: youTubeMadeForKids,
                          alteredContent: youTubeAlteredContent,
                        },
                      }
                    : {}),
                  ...(allowFirstComment && firstCommentText.trim() ? { firstCommentText: firstCommentText.trim() } : {}),
                  ...(allowUtm ? { utmParams: normalizedUtm } : {}),
                },
              });

              if (result.ok) {
                succeededAccounts.push({ platform, accountId: targetAccountId, label: targetLabel });
              } else {
                allPlatformAccountsSucceeded = false;
                failures.push(`${targetLabel}: ${result.error}`);
              }
            }
            if (allPlatformAccountsSucceeded) succeededPlatforms.push(platform);
          } else {
            const result: CreateManualPostResult = await onCreate({
              draft: baseDraft,
              ...(deliveryMode === "queue" ? { queueId: queueByPlatform[platform] } : {}),
            });

            if (result.ok) succeededPlatforms.push(platform);
            else failures.push(`${platformWords(platform)}: ${result.error}`);
          }
        }

        if (failures.length === 0) {
          const count = willPublishOrSchedule ? succeededAccounts.length : succeededPlatforms.length;
          if (deliveryMode === "now") {
            toast.success(count === 1 ? "Post published." : `Published ${count} posts.`);
          } else if (deliveryMode === "schedule") {
            toast.success(count === 1 ? "Post created and scheduled." : `Created and scheduled ${count} posts.`);
          } else if (deliveryMode === "queue") {
            toast.success(count === 1 ? "Added post to Smart Queue." : `Added ${count} posts to Smart Queues.`);
          } else {
            toast.success(count === 1 ? "Draft saved to Calendar." : `Saved ${count} drafts to Calendar.`);
          }
          if (mode === "inline") resetForm();
          else keepLockedForClose = true;
          onSuccess?.();
          return;
        }

        if (willPublishOrSchedule && succeededAccounts.length > 0) {
          setAccountIdsByPlatform((current) => {
            const next = { ...current };
            for (const done of succeededAccounts) {
              next[done.platform] = next[done.platform].filter((id) => id !== done.accountId);
            }
            return next;
          });
          if (succeededPlatforms.length > 0) {
            setSelectedPlatforms((current) => current.filter((p) => !succeededPlatforms.includes(p)));
          }
          toast.success(`Completed ${succeededAccounts.map((a) => a.label).join(", ")}.`);
        } else if (succeededPlatforms.length > 0) {
          setSelectedPlatforms((current) => current.filter((p) => !succeededPlatforms.includes(p)));
          toast.success(`Completed ${succeededPlatforms.map(platformWords).join(", ")}.`);
        }
        setProblem(failures.join(" | "));
      } finally {
        if (!keepLockedForClose) {
          submittingRef.current = false;
          setSubmitting(false);
        }
      }
    });
  };

  const totalTargetPosts =
    deliveryMode === "now" || deliveryMode === "schedule"
      ? selectedPlatforms.reduce((sum, p) => sum + Math.max(0, accountIdsByPlatform[p].length), 0)
      : selectedPlatforms.length;

  const submitLabel = pending
    ? deliveryMode === "now"
      ? "Publishing..."
      : deliveryMode === "queue"
        ? "Queueing..."
        : "Saving..."
    : deliveryMode === "now"
      ? totalTargetPosts > 1
        ? `Post ${totalTargetPosts} now`
        : "Post now"
      : deliveryMode === "schedule"
        ? totalTargetPosts > 1
          ? `Schedule ${totalTargetPosts} posts`
          : "Schedule post"
        : deliveryMode === "queue"
          ? totalTargetPosts > 1
            ? `Queue ${totalTargetPosts} posts`
            : "Add to queue"
          : totalTargetPosts > 1
            ? `Save ${totalTargetPosts} drafts`
            : "Save draft";

  const overLimit = activeCaptionValue.length > activeLimit;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col">
      <div className={mode === "modal" ? "space-y-4 p-5" : "space-y-5"}>
        {problem ? <ErrorNote message={problem} /> : null}

        <fieldset className="space-y-2">
          <legend className={labelClass}>Media type to post</legend>
          <div className="flex flex-wrap gap-2">
            {QUICK_MEDIA_TYPES.map((item) => {
              const active =
                postType === item.type || (item.type === "short_video" && postType === "video_long_form");
              return (
                <button
                  key={item.type}
                  type="button"
                  disabled={pending}
                  aria-pressed={active}
                  onClick={() => handleQuickMediaType(item.type, item.preferredPlatforms)}
                  className={`inline-flex flex-col items-start rounded-lg border px-3 py-1.5 text-left transition-colors ${
                    active
                      ? "border-navy bg-navy text-white shadow-2xs"
                      : "border-slate-300 bg-white text-navy hover:border-navy/60 hover:bg-slate-50"
                  }`}
                >
                  <span className="text-xs font-semibold leading-tight">{item.label}</span>
                  <span className={`text-[10px] leading-tight ${active ? "text-slate-200" : "text-soft"}`}>
                    {item.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className={labelClass}>Platforms</legend>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((platform) => {
              const checked = selectedPlatforms.includes(platform);
              const connectedCount = accountsByPlatform[platform].length;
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
                  <span>{platformWords(platform)}</span>
                  {connectedCount === 0 ? (
                    <span className="text-[11px] font-normal text-soft">(not connected)</span>
                  ) : null}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${idPrefix}-type`} className={labelClass}>Format</label>
          {availableFormats.length > 0 ? (
            <select
              id={`${idPrefix}-type`}
              value={availableFormats.includes(postType) ? postType : availableFormats[0]}
              disabled={pending}
              onChange={(e) => handleFormatChange(e.target.value as ManualPostType)}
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
                : "These platforms do not share a common post format. Uncheck incompatible platforms (for example, Google Business Profile only supports images)."}
            </Notice>
          )}
        </div>

        <div>
          <label htmlFor={`${idPrefix}-title`} className={labelClass}>
            Title {postType === "video_long_form" ? "(required for YouTube)" : "(optional)"}
          </label>
          <input
            id={`${idPrefix}-title`}
            type="text"
            maxLength={255}
            value={title}
            disabled={pending}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short internal label or YouTube title"
            className={fieldClass}
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`${idPrefix}-body`} className={labelClass}>
              {activeCaptionTab === "default" ? "Post text" : `${platformWords(activeCaptionTab)} caption override`}
            </label>
            <div className="flex items-center gap-2.5">
              <input
                ref={txtInputRef}
                type="file"
                accept=".txt,text/plain"
                aria-label="Import .txt file"
                disabled={pending}
                onChange={(e) => void handleImportTxtFile(e)}
                className="sr-only"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => txtInputRef.current?.click()}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy transition-colors hover:border-navy/60 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Import .txt
              </button>
              <span className={`text-xs font-medium ${overLimit ? "text-red-700" : "text-soft"}`}>
                {activeCaptionValue.length.toLocaleString()} / {activeLimit.toLocaleString()} characters
              </span>
            </div>
          </div>

          {selectedPlatforms.length > 1 ? (
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Caption overrides by platform">
              <button
                type="button"
                role="tab"
                aria-selected={activeCaptionTab === "default"}
                onClick={() => setActiveCaptionTab("default")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activeCaptionTab === "default"
                    ? "border-navy bg-navy text-white"
                    : "border-slate-300 bg-white text-navy hover:bg-slate-50"
                }`}
              >
                All platforms
              </button>
              {selectedPlatforms.map((platform) => {
                const customized = Boolean(platformCaptions[platform]?.trim());
                return (
                  <button
                    key={platform}
                    type="button"
                    role="tab"
                    aria-selected={activeCaptionTab === platform}
                    onClick={() => setActiveCaptionTab(platform)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      activeCaptionTab === platform
                        ? "border-navy bg-navy text-white"
                        : "border-slate-300 bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    {platformWords(platform)}
                    {customized ? " (custom)" : ""}
                  </button>
                );
              })}
            </div>
          ) : null}

          <textarea
            id={`${idPrefix}-body`}
            rows={5}
            required={activeCaptionTab === "default" && selectedPlatforms.some((p) => !platformCaptions[p]?.trim())}
            value={activeCaptionValue}
            disabled={pending}
            onChange={(e) => setActiveCaptionValue(e.target.value)}
            placeholder={
              activeCaptionTab === "default"
                ? "Write your post caption..."
                : `Leave blank to use the shared caption, or write custom text for ${platformWords(activeCaptionTab)}...`
            }
            className={fieldClass}
          />

          {activeCaptionTab !== "default" && platformCaptions[activeCaptionTab] ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setPlatformCaptions((current) => {
                    const next = { ...current };
                    delete next[activeCaptionTab];
                    return next;
                  })
                }
                className="text-xs font-semibold text-navy underline hover:text-orange"
              >
                Reset to shared caption
              </button>
            </div>
          ) : null}

          {instagramHasUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <span>Instagram shows URLs in captions as plain text (not clickable).</span>
              <button
                type="button"
                disabled={pending}
                onClick={stripLinksForInstagram}
                className="rounded-md border border-amber-700/40 bg-white px-2.5 py-1 font-semibold text-amber-950 hover:bg-amber-100"
              >
                Remove links for Instagram
              </button>
            </div>
          ) : null}
        </div>

        {availableFormats.length > 0 && pickerKind ? (
          <MediaPickerField
            kind={pickerKind}
            allMedia={allMedia}
            onMediaAdded={(item) =>
              setAllMedia((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])
            }
            value={mediaId}
            onChange={setMediaId}
            selectedIds={slideMediaIds}
            onChangeMultiple={setSlideMediaIds}
            disabled={pending}
            refreshing={refreshingMedia}
            onRefresh={() => void refreshMedia()}
            onError={setProblem}
          />
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-link`} className={labelClass}>Link URL (optional)</label>
            <input
              id={`${idPrefix}-link`}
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
              <label htmlFor={`${idPrefix}-hashtags`} className={labelClass}>Hashtags (LinkedIn, optional)</label>
              <input
                id={`${idPrefix}-hashtags`}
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

        <UtmParamsField
          linkUrl={linkUrl}
          platforms={selectedPlatforms}
          value={utmParams}
          onChange={setUtmParams}
          disabled={pending}
        />

        {canFirstComment ? (
          <div>
            <label htmlFor={`${idPrefix}-first-comment`} className={labelClass}>
              First comment (LinkedIn / Facebook, optional)
            </label>
            <textarea
              id={`${idPrefix}-first-comment`}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-navy">Delivery</span>
            <div
              role="group"
              aria-label="Delivery mode"
              className="flex overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold"
            >
              <button
                type="button"
                disabled={pending || hasMetaReel}
                aria-pressed={deliveryMode === "now"}
                onClick={() => setDeliveryMode("now")}
                className={`px-3 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  deliveryMode === "now" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                }`}
              >
                Post now
              </button>
              <button
                type="button"
                disabled={pending}
                aria-pressed={deliveryMode === "schedule"}
                onClick={() => setDeliveryMode("schedule")}
                className={`border-l border-slate-300 px-3 py-1.5 transition-colors ${
                  deliveryMode === "schedule" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                }`}
              >
                Schedule
              </button>
              <button
                type="button"
                disabled={pending}
                aria-pressed={deliveryMode === "queue"}
                onClick={() => {
                  setDeliveryMode("queue");
                  ensureQueuesLoaded();
                }}
                className={`border-l border-slate-300 px-3 py-1.5 transition-colors ${
                  deliveryMode === "queue" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                }`}
              >
                Add to queue
              </button>
              <button
                type="button"
                disabled={pending}
                aria-pressed={deliveryMode === "draft"}
                onClick={() => setDeliveryMode("draft")}
                className={`border-l border-slate-300 px-3 py-1.5 transition-colors ${
                  deliveryMode === "draft" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                }`}
              >
                Save draft
              </button>
            </div>
          </div>

          {hasMetaReel && deliveryMode !== "queue" ? (
            <Notice tone="info">
              Meta requires Instagram and Facebook Reels to be scheduled at least {REEL_LEAD_MINUTES} minutes ahead so
              video processing can finish before publish.
            </Notice>
          ) : null}

          {deliveryMode === "schedule" ? (
            <div>
              <label htmlFor={`${idPrefix}-when`} className={labelClass}>Date and time</label>
              <input
                id={`${idPrefix}-when`}
                type="datetime-local"
                required
                value={whenLocal}
                disabled={pending}
                onChange={(e) => setWhenLocal(e.target.value)}
                className={fieldClass}
              />
            </div>
          ) : null}

          {deliveryMode === "queue" ? (
            <div className="space-y-3">
              {loadingQueues ? (
                <p className="text-xs text-soft">Loading Smart Queues...</p>
              ) : (
                selectedPlatforms.map((platform) => {
                  const list = queuesByPlatform[platform];
                  return (
                    <div key={platform}>
                      <label htmlFor={`${idPrefix}-queue-${platform}`} className={labelClass}>
                        {platformWords(platform)} Smart Queue
                      </label>
                      {list.length > 0 ? (
                        <select
                          id={`${idPrefix}-queue-${platform}`}
                          value={queueByPlatform[platform]}
                          disabled={pending}
                          onChange={(e) =>
                            setQueueByPlatform((current) => ({ ...current, [platform]: e.target.value }))
                          }
                          className={fieldClass}
                        >
                          {list.map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.name} ({q.category}){q.isPaused ? " - Paused" : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Notice tone="warn">
                          No Smart Queue exists for {platformWords(platform)} yet.{" "}
                          <Link href="/queues" className="font-semibold underline">Create one on Queues</Link>.
                        </Notice>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : deliveryMode === "now" || deliveryMode === "schedule" ? (
            <div className="space-y-3">
              {selectedPlatforms.map((platform) => {
                const list = accountsByPlatform[platform];
                const selectedIds = accountIdsByPlatform[platform];
                const allSelected = list.length > 0 && list.every((acc) => selectedIds.includes(acc.id));
                return (
                  <fieldset key={platform} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <legend className={labelClass}>
                        {platformWords(platform)} {list.length > 1 ? "accounts" : "account"}
                        {list.length > 1 ? (
                          <span className="ml-1 font-normal text-soft">
                            ({selectedIds.length} of {list.length} selected)
                          </span>
                        ) : null}
                      </legend>
                      {list.length > 1 ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => toggleAllAccountsForPlatform(platform)}
                          className="text-xs font-semibold text-navy underline hover:text-orange disabled:opacity-50"
                        >
                          {allSelected ? "Select first only" : `Select all (${list.length})`}
                        </button>
                      ) : null}
                    </div>
                    {list.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {list.map((acc) => {
                          const checked = selectedIds.includes(acc.id);
                          return (
                            <label
                              key={acc.id}
                              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                                checked
                                  ? "border-navy bg-white text-navy shadow-2xs"
                                  : "border-slate-300 bg-white/70 text-slate-700 hover:border-slate-400"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={pending}
                                onChange={() => toggleAccountForPlatform(platform, acc.id)}
                                className="h-4 w-4 accent-orange"
                              />
                              <span>
                                {accountPlatformWords(acc.platform)}: {acc.displayName}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <Notice tone="warn">
                        No {platformWords(platform)} account is connected.{" "}
                        <Link href="/accounts" className="font-semibold underline">Connect one on Accounts</Link>.
                      </Notice>
                    )}
                  </fieldset>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-soft">Saves immediately as approved drafts in Calendar.</p>
          )}

          {(deliveryMode === "now" || deliveryMode === "schedule") && hasYouTubeVideo ? (
            <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-3">
              <div>
                <label htmlFor={`${idPrefix}-yt-privacy`} className={labelClass}>YouTube privacy</label>
                <select
                  id={`${idPrefix}-yt-privacy`}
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
                <label htmlFor={`${idPrefix}-yt-kids`} className={labelClass}>Made for kids?</label>
                <select
                  id={`${idPrefix}-yt-kids`}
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
                <label htmlFor={`${idPrefix}-yt-altered`} className={labelClass}>Altered content?</label>
                <select
                  id={`${idPrefix}-yt-altered`}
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

      <div
        className={
          mode === "modal"
            ? "flex items-center justify-end gap-2 border-t border-line bg-slate-50/70 px-5 py-3"
            : "mt-5 flex items-center justify-end gap-2 border-t border-line pt-4"
        }
      >
        {onCancel ? (
          <button type="button" disabled={pending} onClick={onCancel} className={buttonClass.secondary}>
            Cancel
          </button>
        ) : null}
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
