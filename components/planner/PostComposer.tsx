"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { createManualPost, listMediaFiles, listSmartQueues, type CreateManualPostResult } from "@/app/(app)/planner/actions";
import { CarouselPickerField, type CarouselSourceMode } from "@/components/planner/CarouselPickerField";
import { MediaPickerField, mediaPreviewUrl, uploadMediaFileToServer } from "@/components/planner/MediaPickerField";
import { UtmParamsField } from "@/components/planner/UtmParamsField";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { REEL_LEAD_MINUTES, instantOf, isReel, isYouTubeVideo, networkOf, supportsFirstComment } from "@/lib/accounts";
import {
  CAROUSEL_PDF_MAX_PAGES,
  CAROUSEL_PDF_MIN_PAGES,
  isCarouselPageCount,
  renderPdfMediaToPngFiles,
  type PdfInspection,
} from "@/lib/browser/pdf-carousel";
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
export type ContentMode = "text" | "image" | "carousel" | "video";
export type DeliveryMode = "now" | "schedule" | "queue" | "draft";

const PLATFORM_TYPES: Record<ManualPlatform, ManualPostType[]> = {
  linkedin: ["authority_post", "graphic", "carousel_pdf", "short_video"],
  facebook: ["authority_post", "graphic", "carousel_images", "short_video"],
  instagram: ["graphic", "carousel_images", "short_video"],
  threads: ["authority_post", "graphic", "carousel_images", "short_video"],
  google_business: ["graphic"],
  youtube: ["short_video", "video_long_form"],
};

const CONTENT_MODES: readonly { id: ContentMode; label: string; hint: string }[] = [
  { id: "text", label: "Text", hint: "Type or .txt" },
  { id: "image", label: "Image", hint: ".jpg .png .webp" },
  { id: "carousel", label: "Carousel", hint: "PDF 2-10p or slides" },
  { id: "video", label: "Video", hint: ".mp4 .mov .webm" },
];

const CHAR_LIMITS: Record<ManualPlatform, number> = {
  linkedin: 3000,
  instagram: 2200,
  threads: 500,
  facebook: 63206,
  google_business: 1500,
  youtube: 5000,
};

const PLATFORM_BADGES: Record<ManualPlatform, { abbr: string; tone: string }> = {
  linkedin: { abbr: "LI", tone: "bg-sky-700 text-white" },
  facebook: { abbr: "FB", tone: "bg-blue-700 text-white" },
  instagram: { abbr: "IG", tone: "bg-rose-600 text-white" },
  threads: { abbr: "TH", tone: "bg-slate-900 text-white" },
  google_business: { abbr: "GBP", tone: "bg-emerald-700 text-white" },
  youtube: { abbr: "YT", tone: "bg-red-600 text-white" },
};

const PLATFORMS: ManualPlatform[] = ["linkedin", "facebook", "instagram", "threads", "google_business", "youtube"];
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>()]+/gi;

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

function tomorrowAtNineLocal(): string {
  const target = new Date();
  target.setDate(target.getDate() + 1);
  target.setHours(9, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T09:00`;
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

function platformIncompatibilityReason(
  platform: ManualPlatform,
  contentMode: ContentMode,
  carouselSource: CarouselSourceMode,
  selectedPdfInfo: PdfInspection | null,
  youTubeLongForm: boolean,
): string | null {
  if (contentMode === "text") {
    if (platform === "instagram") return "Needs media";
    if (platform === "google_business") return "Images only";
    if (platform === "youtube") return "Video only";
    return null;
  }
  if (contentMode === "image") {
    if (platform === "youtube") return "Video only";
    return null;
  }
  if (contentMode === "carousel") {
    if (platform === "google_business") return "Single image only";
    if (platform === "youtube") return "Video only";
    if (carouselSource === "images" && platform === "linkedin") return "Needs PDF";
    if (
      carouselSource === "pdf" &&
      platform !== "linkedin" &&
      selectedPdfInfo &&
      !isCarouselPageCount(selectedPdfInfo.pageCount)
    ) {
      return selectedPdfInfo.pageCount > CAROUSEL_PDF_MAX_PAGES
        ? `Max ${CAROUSEL_PDF_MAX_PAGES} pages`
        : `Min ${CAROUSEL_PDF_MIN_PAGES} pages`;
    }
    return null;
  }
  // Video mode
  if (platform === "google_business") return "Images only";
  if (youTubeLongForm && platform !== "youtube") return "Short video only";
  return null;
}

function resolvePostTypeForPlatform(
  platform: ManualPlatform,
  contentMode: ContentMode,
  youTubeLongForm: boolean,
): ManualPostType {
  if (contentMode === "text") return "authority_post";
  if (contentMode === "image") return "graphic";
  if (contentMode === "carousel") {
    return platform === "linkedin" ? "carousel_pdf" : "carousel_images";
  }
  return platform === "youtube" && youTubeLongForm ? "video_long_form" : "short_video";
}

function inferInitialState(
  initialMedia: MediaItem | null | undefined,
  initialPostType: ManualPostType | undefined,
  accounts: SocialAccount[] | null,
): {
  contentMode: ContentMode;
  carouselSource: CarouselSourceMode;
  youTubeLongForm: boolean;
  mediaId: string;
  pdfMediaId: string;
  selectedAccountIds: string[];
  draftPlatforms: ManualPlatform[];
} {
  let contentMode: ContentMode = "text";
  let carouselSource: CarouselSourceMode = "pdf";
  let youTubeLongForm = false;
  let mediaId = "";
  let pdfMediaId = "";

  if (initialPostType === "graphic") contentMode = "image";
  else if (initialPostType === "carousel_pdf") {
    contentMode = "carousel";
    carouselSource = "pdf";
  } else if (initialPostType === "carousel_images") {
    contentMode = "carousel";
    carouselSource = "images";
  } else if (initialPostType === "short_video") {
    contentMode = "video";
  } else if (initialPostType === "video_long_form") {
    contentMode = "video";
    youTubeLongForm = true;
  }

  if (initialMedia) {
    const ct = initialMedia.contentType.toLowerCase();
    if (ct === "application/pdf") {
      contentMode = "carousel";
      carouselSource = "pdf";
      pdfMediaId = initialMedia.mediaId;
    } else if (ct.startsWith("video/")) {
      contentMode = "video";
      mediaId = initialMedia.mediaId;
    } else if (ct.startsWith("image/")) {
      contentMode = initialPostType === "carousel_images" ? "carousel" : "image";
      carouselSource = "images";
      mediaId = initialMedia.mediaId;
    }
  }

  const allAccounts = (accounts ?? []).filter((acc) => {
    const net = networkOf(acc.platform);
    return net !== null && PLATFORMS.includes(net as ManualPlatform);
  });

  // If no explicit media/type was passed and the user only has media-requiring accounts (e.g. Instagram/GBP/YouTube),
  // default to the first mode that matches their connected accounts.
  if (!initialMedia && !initialPostType && allAccounts.length > 0) {
    const hasTextCapable = allAccounts.some((acc) => {
      const net = networkOf(acc.platform) as ManualPlatform;
      return platformIncompatibilityReason(net, "text", "pdf", null, false) === null;
    });
    if (!hasTextCapable) {
      const hasImageCapable = allAccounts.some((acc) => {
        const net = networkOf(acc.platform) as ManualPlatform;
        return platformIncompatibilityReason(net, "image", "pdf", null, false) === null;
      });
      contentMode = hasImageCapable ? "image" : "video";
    }
  }

  const compatibleAccounts = allAccounts.filter((acc) => {
    const net = networkOf(acc.platform) as ManualPlatform;
    return platformIncompatibilityReason(net, contentMode, carouselSource, null, youTubeLongForm) === null;
  });

  const firstAccount = compatibleAccounts[0] ?? null;
  const firstDraftPlatform =
    (firstAccount ? (networkOf(firstAccount.platform) as ManualPlatform) : null) ??
    PLATFORMS.find((p) => platformIncompatibilityReason(p, contentMode, carouselSource, null, youTubeLongForm) === null) ??
    "linkedin";

  return {
    contentMode,
    carouselSource,
    youTubeLongForm,
    mediaId,
    pdfMediaId,
    selectedAccountIds: firstAccount ? [firstAccount.id] : [],
    draftPlatforms: [firstDraftPlatform],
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
  onInspectPdf?: (mediaId: string, previewUrl: string, signal?: AbortSignal) => Promise<PdfInspection>;
  onRasterizePdfToSlideIds?: (pdfItem: MediaItem, onStatus?: (label: string) => void) => Promise<string[]>;
}

/**
 * Refactored 2-column studio composer used inline on /post and inside NewPostDialog.
 * Unifies PDF carousels and multi-image carousels into one Carousel flow (auto-converting
 * 2-10 page PDFs into crisp PNG slides for Instagram, Facebook, and Threads while sending
 * the original PDF to LinkedIn), lets users check multiple accounts across all compatible
 * platforms in one glance, and keeps scheduling & primary CTA anchored without endless scrolling.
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
  onInspectPdf,
  onRasterizePdfToSlideIds,
}: PostComposerProps) {
  const idPrefix = useId();
  const toast = useToast();
  const [transitionPending, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<string | null>(null);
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

  // Cache of pdfMediaId -> uploaded PNG slideMediaIds[] so cross-posting to IG + FB + Threads only converts once.
  const convertedPdfSlidesRef = useRef<Map<string, string[]>>(new Map());

  const supportedAccounts = useMemo(
    () =>
      (accounts ?? [])
        .filter((acc) => {
          const net = networkOf(acc.platform);
          return net !== null && PLATFORMS.includes(net as ManualPlatform);
        })
        .sort((a, b) => {
          const pa = PLATFORMS.indexOf(networkOf(a.platform) as ManualPlatform);
          const pb = PLATFORMS.indexOf(networkOf(b.platform) as ManualPlatform);
          if (pa !== pb) return pa - pb;
          return a.displayName.localeCompare(b.displayName);
        }),
    [accounts],
  );

  const accountById = useMemo(
    () => new Map(supportedAccounts.map((acc) => [acc.id, acc])),
    [supportedAccounts],
  );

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

  const initial = useMemo(
    () => inferInitialState(initialMedia, initialPostType, accounts),
    // Initialize once from the opening props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [contentMode, setContentMode] = useState<ContentMode>(initial.contentMode);
  const [carouselSource, setCarouselSource] = useState<CarouselSourceMode>(initial.carouselSource);
  const [youTubeLongForm, setYouTubeLongForm] = useState(initial.youTubeLongForm);
  const [selectedPdfInfo, setSelectedPdfInfo] = useState<PdfInspection | null>(null);

  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(initial.selectedAccountIds);
  const [draftPlatforms, setDraftPlatforms] = useState<ManualPlatform[]>(initial.draftPlatforms);

  const [title, setTitle] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [platformCaptions, setPlatformCaptions] = useState<Partial<Record<ManualPlatform, string>>>({});
  const [activeCaptionTab, setActiveCaptionTab] = useState<"default" | ManualPlatform>("default");
  const [linkUrl, setLinkUrl] = useState("");
  const [utmParams, setUtmParams] = useState<UtmParams>({});
  const [hashtagsRaw, setHashtagsRaw] = useState("");
  const [firstCommentText, setFirstCommentText] = useState("");
  const [extrasOpen, setExtrasOpen] = useState(false);

  const [mediaId, setMediaId] = useState(initial.mediaId);
  const [pdfMediaId, setPdfMediaId] = useState(initial.pdfMediaId);
  const [slideMediaIds, setSlideMediaIds] = useState<string[]>([]);

  const [queueByPlatform, setQueueByPlatform] = useState<Record<ManualPlatform, string>>(() => ({
    linkedin: queuesByPlatform.linkedin[0]?.id ?? "",
    facebook: queuesByPlatform.facebook[0]?.id ?? "",
    instagram: queuesByPlatform.instagram[0]?.id ?? "",
    threads: queuesByPlatform.threads[0]?.id ?? "",
    google_business: queuesByPlatform.google_business[0]?.id ?? "",
    youtube: queuesByPlatform.youtube[0]?.id ?? "",
  }));

  const initialHasReel = initial.selectedAccountIds.some((id) => {
    const acc = accountById.get(id);
    const net = acc ? (networkOf(acc.platform) as ManualPlatform) : null;
    return net ? isReel(resolvePostTypeForPlatform(net, initial.contentMode, initial.youTubeLongForm), net) : false;
  });

  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>(
    supportedAccounts.length > 0 ? "schedule" : "draft",
  );
  const [whenLocal, setWhenLocal] = useState(() => defaultLocalTime(initialHasReel ? 35 : 15));
  const [youTubePrivacy, setYouTubePrivacy] = useState<YouTubeSettings["privacy"] | "">("");
  const [youTubeMadeForKids, setYouTubeMadeForKids] = useState<boolean | null>(null);
  const [youTubeAlteredContent, setYouTubeAlteredContent] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const txtInputRef = useRef<HTMLInputElement | null>(null);

  const isAccountMode = deliveryMode === "now" || deliveryMode === "schedule";

  // Compatible accounts and platforms for the current contentMode + carouselSource + PDF page count.
  const compatibleAccounts = useMemo(
    () =>
      supportedAccounts.filter((acc) => {
        const net = networkOf(acc.platform) as ManualPlatform;
        return platformIncompatibilityReason(net, contentMode, carouselSource, selectedPdfInfo, youTubeLongForm) === null;
      }),
    [supportedAccounts, contentMode, carouselSource, selectedPdfInfo, youTubeLongForm],
  );

  const activeAccountIds = useMemo(
    () => selectedAccountIds.filter((id) => compatibleAccounts.some((acc) => acc.id === id)),
    [selectedAccountIds, compatibleAccounts],
  );

  const activePlatforms: ManualPlatform[] = useMemo(() => {
    if (isAccountMode) {
      const nets = new Set<ManualPlatform>();
      for (const id of activeAccountIds) {
        const acc = accountById.get(id);
        const net = acc ? (networkOf(acc.platform) as ManualPlatform) : null;
        if (net) nets.add(net);
      }
      return PLATFORMS.filter((p) => nets.has(p));
    }
    return draftPlatforms.filter(
      (p) => platformIncompatibilityReason(p, contentMode, carouselSource, selectedPdfInfo, youTubeLongForm) === null,
    );
  }, [isAccountMode, activeAccountIds, accountById, draftPlatforms, contentMode, carouselSource, selectedPdfInfo, youTubeLongForm]);

  const hasYouTubeVideo = activePlatforms.some((p) =>
    isYouTubeVideo(resolvePostTypeForPlatform(p, contentMode, youTubeLongForm), p),
  );
  const hasMetaReel = activePlatforms.some((p) =>
    isReel(resolvePostTypeForPlatform(p, contentMode, youTubeLongForm), p),
  );
  const needsPdfAutoConvert =
    contentMode === "carousel" &&
    carouselSource === "pdf" &&
    Boolean(pdfMediaId) &&
    activePlatforms.some((p) => p === "instagram" || p === "facebook" || p === "threads");
  const canFirstComment = activePlatforms.some((p) => supportsFirstComment(p));
  const canHashtags = activePlatforms.includes("linkedin");

  const ensureReelLeadTime = useCallback((nextHasReel: boolean) => {
    if (!nextHasReel) return;
    setDeliveryMode((current) => (current === "now" ? "schedule" : current));
    setWhenLocal((current) => {
      const parsed = instantOf(current);
      if (!parsed || parsed.getTime() - Date.now() < (REEL_LEAD_MINUTES + 1) * 60_000) {
        return defaultLocalTime(35);
      }
      return current;
    });
  }, []);

  const mergeMedia = useCallback((incoming: MediaItem[]) => {
    setAllMedia((current) => {
      const seen = new Set(incoming.map((m) => m.mediaId));
      return [...current.filter((m) => !seen.has(m.mediaId)), ...incoming];
    });
  }, []);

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
  }, [onListMedia, mergeMedia]);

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

  const switchContentMode = (nextMode: ContentMode) => {
    setProblem(null);
    setContentMode(nextMode);
    if (nextMode !== "video") setYouTubeLongForm(false);

    // Ensure at least one compatible account / platform is selected when switching modes.
    const nextCompatAccounts = supportedAccounts.filter((acc) => {
      const net = networkOf(acc.platform) as ManualPlatform;
      return platformIncompatibilityReason(net, nextMode, carouselSource, selectedPdfInfo, false) === null;
    });
    setSelectedAccountIds((current) => {
      const surviving = current.filter((id) => nextCompatAccounts.some((acc) => acc.id === id));
      if (surviving.length > 0) return surviving;
      return nextCompatAccounts[0] ? [nextCompatAccounts[0].id] : [];
    });

    const nextCompatPlatforms = PLATFORMS.filter(
      (p) => platformIncompatibilityReason(p, nextMode, carouselSource, selectedPdfInfo, false) === null,
    );
    setDraftPlatforms((current) => {
      const surviving = current.filter((p) => nextCompatPlatforms.includes(p));
      if (surviving.length > 0) return surviving;
      return nextCompatPlatforms[0] ? [nextCompatPlatforms[0]] : [];
    });

    if (nextMode === "video") {
      const wouldHaveReel = nextCompatAccounts.some((acc) => {
        const net = networkOf(acc.platform) as ManualPlatform;
        return (
          (selectedAccountIds.includes(acc.id) || (selectedAccountIds.length === 0 && acc.id === nextCompatAccounts[0]?.id)) &&
          (net === "instagram" || net === "facebook")
        );
      });
      ensureReelLeadTime(wouldHaveReel);
    }
  };

  const handleCarouselSourceChange = (nextSource: CarouselSourceMode) => {
    setProblem(null);
    setCarouselSource(nextSource);
    const nextCompatAccounts = supportedAccounts.filter((acc) => {
      const net = networkOf(acc.platform) as ManualPlatform;
      return platformIncompatibilityReason(net, "carousel", nextSource, nextSource === "pdf" ? selectedPdfInfo : null, false) === null;
    });
    setSelectedAccountIds((current) => {
      const surviving = current.filter((id) => nextCompatAccounts.some((acc) => acc.id === id));
      if (surviving.length > 0) return surviving;
      return nextCompatAccounts[0] ? [nextCompatAccounts[0].id] : [];
    });
    const nextCompatPlatforms = PLATFORMS.filter(
      (p) => platformIncompatibilityReason(p, "carousel", nextSource, nextSource === "pdf" ? selectedPdfInfo : null, false) === null,
    );
    setDraftPlatforms((current) => {
      const surviving = current.filter((p) => nextCompatPlatforms.includes(p));
      if (surviving.length > 0) return surviving;
      return nextCompatPlatforms[0] ? [nextCompatPlatforms[0]] : [];
    });
  };

  const toggleAccount = (accountId: string) => {
    setProblem(null);
    const next = selectedAccountIds.includes(accountId)
      ? selectedAccountIds.filter((id) => id !== accountId)
      : [...selectedAccountIds, accountId];
    setSelectedAccountIds(next);

    const acc = accountById.get(accountId);
    const net = acc ? (networkOf(acc.platform) as ManualPlatform) : null;
    if (net && !selectedAccountIds.includes(accountId) && contentMode === "video" && (net === "instagram" || net === "facebook")) {
      ensureReelLeadTime(true);
    }
  };

  const toggleAllCompatibleAccounts = () => {
    setProblem(null);
    const allCompatIds = compatibleAccounts.map((a) => a.id);
    const allChecked = allCompatIds.length > 0 && allCompatIds.every((id) => activeAccountIds.includes(id));
    if (allChecked) {
      setSelectedAccountIds(allCompatIds[0] ? [allCompatIds[0]] : []);
    } else {
      setSelectedAccountIds(allCompatIds);
      if (contentMode === "video" && compatibleAccounts.some((a) => networkOf(a.platform) === "instagram" || networkOf(a.platform) === "facebook")) {
        ensureReelLeadTime(true);
      }
    }
  };

  const toggleDraftPlatform = (platform: ManualPlatform) => {
    setProblem(null);
    setDraftPlatforms((current) =>
      current.includes(platform) ? current.filter((p) => p !== platform) : PLATFORMS.filter((p) => p === platform || current.includes(p)),
    );
  };

  const effectiveCaptionFor = (platform: ManualPlatform): string => {
    const custom = platformCaptions[platform];
    return custom !== undefined && custom.trim().length > 0 ? custom.trim() : bodyText.trim();
  };

  const resolvedCaptionTab: "default" | ManualPlatform =
    activeCaptionTab !== "default" && activePlatforms.includes(activeCaptionTab) ? activeCaptionTab : "default";

  const activeCaptionValue =
    resolvedCaptionTab === "default" ? bodyText : (platformCaptions[resolvedCaptionTab] ?? "");

  const setActiveCaptionValue = (nextValue: string) => {
    if (resolvedCaptionTab === "default") {
      setBodyText(nextValue);
    } else {
      setPlatformCaptions((current) => ({ ...current, [resolvedCaptionTab]: nextValue }));
    }
  };

  const activeLimit = useMemo(() => {
    if (resolvedCaptionTab !== "default") return CHAR_LIMITS[resolvedCaptionTab];
    if (activePlatforms.length === 0) return 3000;
    return Math.min(...activePlatforms.map((p) => CHAR_LIMITS[p]));
  }, [resolvedCaptionTab, activePlatforms]);

  const effectiveInstagramCaption = activePlatforms.includes("instagram") ? effectiveCaptionFor("instagram") : "";
  const instagramHasUrl = activePlatforms.includes("instagram") && hasUrl(effectiveInstagramCaption);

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

  const defaultRasterizePdfToSlideIds = async (
    pdfItem: MediaItem,
    onStatus?: (label: string) => void,
  ): Promise<string[]> => {
    const cached = convertedPdfSlidesRef.current.get(pdfItem.mediaId);
    if (cached && cached.length >= CAROUSEL_PDF_MIN_PAGES) return cached;

    onStatus?.("Rendering PDF pages to PNG slides...");
    const pngFiles = await renderPdfMediaToPngFiles(mediaPreviewUrl(pdfItem.mediaId), pdfItem.name, {
      targetWidth: 1080,
      maxPages: CAROUSEL_PDF_MAX_PAGES,
      onProgress: (done, total) => onStatus?.(`Rendering slide ${done} of ${total}...`),
    });

    const uploadedIds: string[] = [];
    for (let i = 0; i < pngFiles.length; i++) {
      onStatus?.(`Uploading slide ${i + 1} of ${pngFiles.length}...`);
      const uploaded = await uploadMediaFileToServer(pngFiles[i], "image/png");
      uploadedIds.push(uploaded.mediaId);
      setAllMedia((current) => [uploaded, ...current.filter((m) => m.mediaId !== uploaded.mediaId)]);
    }
    convertedPdfSlidesRef.current.set(pdfItem.mediaId, uploadedIds);
    return uploadedIds;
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
    setPdfMediaId("");
    setSlideMediaIds([]);
    setSelectedPdfInfo(null);
    setWhenLocal(defaultLocalTime(hasMetaReel ? 35 : 15));
    setProblem(null);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    setProblem(null);

    if (isAccountMode) {
      if (compatibleAccounts.length === 0) {
        return setProblem("No connected account supports this content type. Connect one on Accounts or switch to Save draft.");
      }
      if (activeAccountIds.length === 0) {
        return setProblem("Select at least one account to publish to.");
      }
    } else if (activePlatforms.length === 0) {
      return setProblem("Select at least one platform.");
    }

    const emptyCaptionPlatform = activePlatforms.find((p) => !effectiveCaptionFor(p));
    if (emptyCaptionPlatform) {
      return setProblem(`Post text is required for ${platformWords(emptyCaptionPlatform)}.`);
    }

    if (contentMode === "image" && !mediaId) {
      return setProblem("Upload an image or choose one from Media Server.");
    }
    if (contentMode === "video" && !mediaId) {
      return setProblem("Upload a video or choose one from Media Server.");
    }
    if (contentMode === "carousel") {
      if (carouselSource === "pdf") {
        if (!pdfMediaId) return setProblem("Choose a PDF carousel (2 to 10 pages) or upload one.");
        if (needsPdfAutoConvert && selectedPdfInfo && !isCarouselPageCount(selectedPdfInfo.pageCount)) {
          return setProblem(
            `Instagram, Facebook, and Threads carousels require ${CAROUSEL_PDF_MIN_PAGES} to ${CAROUSEL_PDF_MAX_PAGES} pages (this PDF has ${selectedPdfInfo.pageCount}).`,
          );
        }
      } else if (slideMediaIds.length < CAROUSEL_PDF_MIN_PAGES || slideMediaIds.length > CAROUSEL_PDF_MAX_PAGES) {
        return setProblem("Choose between 2 and 10 slide images for your carousel.");
      }
    }

    if (deliveryMode === "queue") {
      const missingQueue = activePlatforms.find((p) => !queueByPlatform[p]);
      if (missingQueue) {
        return setProblem(
          `Create a Smart Queue for ${platformWords(missingQueue)} on Queues first, or choose Schedule / Save draft.`,
        );
      }
    }

    let scheduledForIso: string | undefined;
    if (isAccountMode) {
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
    setSubmitStatus(null);

    startTransition(async () => {
      let keepLockedForClose = false;
      try {
        // If posting a PDF carousel to Instagram, Facebook, or Threads, convert PDF pages to PNG slides once.
        let convertedSlideIds: string[] | null = null;
        if (needsPdfAutoConvert) {
          const pdfItem = allMedia.find((m) => m.mediaId === pdfMediaId) ?? {
            mediaId: pdfMediaId,
            kind: "source",
            contentType: "application/pdf",
            bytes: 0,
            name: "carousel.pdf",
            createdAt: "",
          };
          const rasterizer = onRasterizePdfToSlideIds ?? defaultRasterizePdfToSlideIds;
          convertedSlideIds = await rasterizer(pdfItem, (label) => setSubmitStatus(label));
          if (!convertedSlideIds || convertedSlideIds.length < CAROUSEL_PDF_MIN_PAGES) {
            setProblem("Could not render at least 2 slides from that PDF.");
            return;
          }
        }

        setSubmitStatus(deliveryMode === "now" ? "Publishing..." : "Scheduling...");
        const normalizedUtm = linkUrl.trim() ? normalizeUtmParams(utmParams) : null;
        const succeededIds: string[] = [];
        const succeededPlatforms: ManualPlatform[] = [];
        const failures: string[] = [];

        const buildDraftFor = (platform: ManualPlatform) => {
          const postType = resolvePostTypeForPlatform(platform, contentMode, youTubeLongForm);
          const allowFirstComment = supportsFirstComment(platform);
          const allowHashtags = platform === "linkedin";
          const captionForPlatform = effectiveCaptionFor(platform);

          let draftMediaId: string | null = null;
          let draftSlideIds: string[] | undefined;

          if (postType === "graphic" || postType === "short_video" || postType === "video_long_form") {
            draftMediaId = mediaId;
          } else if (postType === "carousel_pdf") {
            draftMediaId = pdfMediaId;
          } else if (postType === "carousel_images") {
            const slides = carouselSource === "pdf" ? (convertedSlideIds ?? []) : slideMediaIds;
            draftMediaId = slides[0] ?? null;
            draftSlideIds = slides;
          }

          return {
            platform,
            postType,
            title: title.trim() || null,
            bodyText: captionForPlatform,
            mediaId: draftMediaId,
            ...(draftSlideIds ? { slideMediaIds: draftSlideIds } : {}),
            hashtags: allowHashtags ? parseHashtags(hashtagsRaw) : null,
            linkUrl: linkUrl.trim() || null,
            firstCommentText: allowFirstComment && firstCommentText.trim() ? firstCommentText.trim() : null,
          };
        };

        if (isAccountMode) {
          for (const accountId of activeAccountIds) {
            const acc = accountById.get(accountId);
            if (!acc) continue;
            const platform = networkOf(acc.platform) as ManualPlatform;
            const draft = buildDraftFor(platform);
            const allowFirstComment = supportsFirstComment(platform);
            const allowUtm = platform !== "instagram" && normalizedUtm !== null;
            const isYt = isYouTubeVideo(draft.postType, platform);
            const targetLabel = `${accountPlatformWords(acc.platform)}: ${acc.displayName}`;

            const result: CreateManualPostResult = await onCreate({
              draft,
              schedule: {
                accountId,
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

            if (result.ok) succeededIds.push(accountId);
            else failures.push(`${targetLabel}: ${result.error}`);
          }
        } else {
          for (const platform of activePlatforms) {
            const draft = buildDraftFor(platform);
            const result: CreateManualPostResult = await onCreate({
              draft,
              ...(deliveryMode === "queue" ? { queueId: queueByPlatform[platform] } : {}),
            });
            if (result.ok) succeededPlatforms.push(platform);
            else failures.push(`${platformWords(platform)}: ${result.error}`);
          }
        }

        if (failures.length === 0) {
          const count = isAccountMode ? succeededIds.length : succeededPlatforms.length;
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

        if (isAccountMode && succeededIds.length > 0) {
          setSelectedAccountIds((current) => current.filter((id) => !succeededIds.includes(id)));
          toast.success(`Completed ${succeededIds.length} ${succeededIds.length === 1 ? "account" : "accounts"}.`);
        } else if (succeededPlatforms.length > 0) {
          setDraftPlatforms((current) => current.filter((p) => !succeededPlatforms.includes(p)));
          toast.success(`Completed ${succeededPlatforms.map(platformWords).join(", ")}.`);
        }
        setProblem(failures.join(" | "));
      } catch (err) {
        setProblem(err instanceof Error ? err.message : String(err));
      } finally {
        setSubmitStatus(null);
        if (!keepLockedForClose) {
          submittingRef.current = false;
          setSubmitting(false);
        }
      }
    });
  };

  const totalTargetPosts = isAccountMode ? activeAccountIds.length : activePlatforms.length;

  const submitLabel = pending
    ? (submitStatus ?? (deliveryMode === "now" ? "Publishing..." : deliveryMode === "queue" ? "Queueing..." : "Saving..."))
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

  const extrasCount =
    (linkUrl.trim() ? 1 : 0) +
    (canHashtags && hashtagsRaw.trim() ? 1 : 0) +
    (canFirstComment && firstCommentText.trim() ? 1 : 0);

  const overLimit = activeCaptionValue.length > activeLimit;
  const allCompatibleSelected =
    compatibleAccounts.length > 0 && compatibleAccounts.every((acc) => activeAccountIds.includes(acc.id));

  return (
    <form onSubmit={handleSubmit} className="flex h-full flex-col">
      <div className={mode === "modal" ? "space-y-4 p-5 sm:p-6" : "space-y-5"}>
        {problem ? <ErrorNote message={problem} /> : null}

        <div className="grid gap-6 lg:grid-cols-[1.25fr_0.9fr] lg:items-start">
          {/* LEFT COLUMN: Content Type, Media, Caption, Optional Extras */}
          <div className="space-y-5">
            <fieldset className="space-y-2">
              <legend className={labelClass}>1. What are you posting?</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {CONTENT_MODES.map((item) => {
                  const active = contentMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={pending}
                      aria-pressed={active}
                      onClick={() => switchContentMode(item.id)}
                      className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition-all ${
                        active
                          ? "border-navy bg-navy text-white shadow-xs"
                          : "border-slate-300 bg-white text-navy hover:border-navy/60 hover:bg-slate-50"
                      }`}
                    >
                      <span className="text-xs font-semibold leading-tight">{item.label}</span>
                      <span className={`mt-0.5 text-[10px] leading-tight ${active ? "text-slate-200" : "text-soft"}`}>
                        {item.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {contentMode === "image" ? (
              <div className="rounded-xl border border-line bg-white p-4">
                <MediaPickerField
                  kind="image"
                  allMedia={allMedia}
                  onMediaAdded={(item) =>
                    setAllMedia((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])
                  }
                  value={mediaId}
                  onChange={setMediaId}
                  disabled={pending}
                  refreshing={refreshingMedia}
                  onRefresh={() => void refreshMedia()}
                  onError={setProblem}
                />
              </div>
            ) : null}

            {contentMode === "carousel" ? (
              <div className="rounded-xl border border-line bg-white p-4">
                <CarouselPickerField
                  sourceMode={carouselSource}
                  onSourceModeChange={handleCarouselSourceChange}
                  allMedia={allMedia}
                  onMediaAdded={(item) =>
                    setAllMedia((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])
                  }
                  pdfMediaId={pdfMediaId}
                  onPdfMediaIdChange={setPdfMediaId}
                  slideMediaIds={slideMediaIds}
                  onSlideMediaIdsChange={setSlideMediaIds}
                  onSelectedPdfInfoChange={setSelectedPdfInfo}
                  disabled={pending}
                  refreshing={refreshingMedia}
                  onRefresh={() => void refreshMedia()}
                  onError={setProblem}
                  onInspectPdf={onInspectPdf}
                />
              </div>
            ) : null}

            {contentMode === "video" ? (
              <div className="space-y-3 rounded-xl border border-line bg-white p-4">
                {activePlatforms.includes("youtube") ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                    <span className="text-xs font-semibold text-navy">YouTube video format</span>
                    <div
                      role="group"
                      aria-label="YouTube video format"
                      className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold"
                    >
                      <button
                        type="button"
                        aria-pressed={!youTubeLongForm}
                        onClick={() => setYouTubeLongForm(false)}
                        className={`px-2.5 py-1 ${!youTubeLongForm ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"}`}
                      >
                        Short / Reel
                      </button>
                      <button
                        type="button"
                        aria-pressed={youTubeLongForm}
                        onClick={() => setYouTubeLongForm(true)}
                        className={`border-l border-slate-300 px-2.5 py-1 ${youTubeLongForm ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"}`}
                      >
                        Long-form YouTube
                      </button>
                    </div>
                  </div>
                ) : null}
                <MediaPickerField
                  kind="video"
                  allMedia={allMedia}
                  onMediaAdded={(item) =>
                    setAllMedia((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])
                  }
                  value={mediaId}
                  onChange={setMediaId}
                  disabled={pending}
                  refreshing={refreshingMedia}
                  onRefresh={() => void refreshMedia()}
                  onError={setProblem}
                />
              </div>
            ) : null}

            {/* Caption + Title */}
            <div className="space-y-3 rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor={`${idPrefix}-body`} className={labelClass}>
                  {resolvedCaptionTab === "default" ? "Post text" : `${platformWords(resolvedCaptionTab)} caption override`}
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
                    className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy transition-colors hover:border-navy/60 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Import .txt
                  </button>
                  <span className={`text-xs font-medium ${overLimit ? "text-red-700" : "text-soft"}`}>
                    {activeCaptionValue.length.toLocaleString()} / {activeLimit.toLocaleString()}
                  </span>
                </div>
              </div>

              {activePlatforms.length > 1 ? (
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Caption overrides by platform">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={resolvedCaptionTab === "default"}
                    onClick={() => setActiveCaptionTab("default")}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      resolvedCaptionTab === "default"
                        ? "border-navy bg-navy text-white"
                        : "border-slate-300 bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    All networks
                  </button>
                  {activePlatforms.map((platform) => {
                    const customized = Boolean(platformCaptions[platform]?.trim());
                    return (
                      <button
                        key={platform}
                        type="button"
                        role="tab"
                        aria-selected={resolvedCaptionTab === platform}
                        onClick={() => setActiveCaptionTab(platform)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          resolvedCaptionTab === platform
                            ? "border-navy bg-navy text-white"
                            : "border-slate-300 bg-white text-navy hover:bg-slate-50"
                        }`}
                      >
                        {platformWords(platform)}
                        {customized ? " *" : ""}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <textarea
                id={`${idPrefix}-body`}
                rows={5}
                required={resolvedCaptionTab === "default" && activePlatforms.some((p) => !platformCaptions[p]?.trim())}
                value={activeCaptionValue}
                disabled={pending}
                onChange={(e) => setActiveCaptionValue(e.target.value)}
                placeholder={
                  resolvedCaptionTab === "default"
                    ? "Write your post caption or click Import .txt..."
                    : `Leave blank to use the shared caption, or write custom text for ${platformWords(resolvedCaptionTab)}...`
                }
                className={fieldClass}
              />

              {resolvedCaptionTab !== "default" && platformCaptions[resolvedCaptionTab] ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setPlatformCaptions((current) => {
                        const next = { ...current };
                        delete next[resolvedCaptionTab];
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
                  <span>Instagram shows URLs as plain text (not clickable).</span>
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

              <div>
                <label htmlFor={`${idPrefix}-title`} className={labelClass}>
                  Title {contentMode === "video" && youTubeLongForm ? "(required for YouTube)" : "(optional)"}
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
            </div>

            {/* Collapsible Optional Extras */}
            <div className="rounded-xl border border-line bg-slate-50/50">
              <button
                type="button"
                aria-expanded={extrasOpen}
                onClick={() => setExtrasOpen((open) => !open)}
                className="flex w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-xs font-semibold text-navy hover:bg-slate-50"
              >
                <span>
                  Optional details (Link URL, UTM, Hashtags, First comment)
                  {extrasCount > 0 ? (
                    <span className="ml-2 rounded-full bg-navy/10 px-2 py-0.5 text-[11px] font-semibold text-navy">
                      {extrasCount} set
                    </span>
                  ) : null}
                </span>
                <span className="text-soft">{extrasOpen ? "Hide" : "Show"}</span>
              </button>
              {extrasOpen ? (
                <div className="space-y-3 border-t border-line bg-white p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`${idPrefix}-link`} className={labelClass}>
                        Link URL (optional)
                      </label>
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
                        <label htmlFor={`${idPrefix}-hashtags`} className={labelClass}>
                          Hashtags (LinkedIn, optional)
                        </label>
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
                    platforms={activePlatforms}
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
                </div>
              ) : null}
            </div>
          </div>

          {/* RIGHT COLUMN: Unified Destinations + Delivery & Schedule */}
          <div className="space-y-4">
            {/* Delivery Mode */}
            <div className="space-y-3 rounded-xl border border-line bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={labelClass}>2. Delivery</span>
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
                    className={`px-2.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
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
                    className={`border-l border-slate-300 px-2.5 py-1.5 transition-colors ${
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
                    className={`border-l border-slate-300 px-2.5 py-1.5 transition-colors ${
                      deliveryMode === "queue" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    Queue
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    aria-pressed={deliveryMode === "draft"}
                    onClick={() => setDeliveryMode("draft")}
                    className={`border-l border-slate-300 px-2.5 py-1.5 transition-colors ${
                      deliveryMode === "draft" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    Draft
                  </button>
                </div>
              </div>

              {deliveryMode === "schedule" ? (
                <div className="space-y-2">
                  <div>
                    <label htmlFor={`${idPrefix}-when`} className={labelClass}>
                      Date and time
                    </label>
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
                  <div className="flex flex-wrap gap-1.5">
                    {!hasMetaReel ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => setWhenLocal(defaultLocalTime(15))}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-navy hover:border-navy"
                      >
                        +15 min
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setWhenLocal(defaultLocalTime(60))}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-navy hover:border-navy"
                    >
                      +1 hour
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => setWhenLocal(tomorrowAtNineLocal())}
                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-navy hover:border-navy"
                    >
                      Tomorrow 9 AM
                    </button>
                  </div>
                </div>
              ) : null}

              {hasMetaReel && deliveryMode !== "queue" ? (
                <Notice tone="info">
                  Meta requires Instagram and Facebook Reels to be scheduled at least {REEL_LEAD_MINUTES} minutes ahead.
                </Notice>
              ) : null}

              {deliveryMode === "draft" ? (
                <p className="text-xs text-soft">Saves immediately as approved drafts in Calendar.</p>
              ) : null}
            </div>

            {/* Unified Accounts / Destinations */}
            <fieldset className="space-y-2.5 rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className={labelClass}>
                  3. {isAccountMode ? "Publish to accounts" : "Target platforms"}
                  <span className="ml-1.5 font-normal text-soft">
                    ({totalTargetPosts} selected)
                  </span>
                </legend>
                {isAccountMode && compatibleAccounts.length > 1 ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={toggleAllCompatibleAccounts}
                    className="text-xs font-semibold text-navy underline hover:text-orange disabled:opacity-50"
                  >
                    {allCompatibleSelected ? "Select first only" : `Select all (${compatibleAccounts.length})`}
                  </button>
                ) : null}
              </div>

              {isAccountMode ? (
                supportedAccounts.length > 0 ? (
                  <div className="space-y-1.5">
                    {supportedAccounts.map((acc) => {
                      const net = networkOf(acc.platform) as ManualPlatform;
                      const reason = platformIncompatibilityReason(
                        net,
                        contentMode,
                        carouselSource,
                        selectedPdfInfo,
                        youTubeLongForm,
                      );
                      const disabledAcc = pending || reason !== null;
                      const checked = reason === null && activeAccountIds.includes(acc.id);
                      const badge = PLATFORM_BADGES[net];
                      return (
                        <label
                          key={acc.id}
                          className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors ${
                            reason !== null
                              ? "cursor-not-allowed border-slate-200 bg-slate-50/80 text-slate-400"
                              : checked
                                ? "cursor-pointer border-navy bg-navy/[0.04] text-navy shadow-2xs"
                                : "cursor-pointer border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabledAcc}
                              onChange={() => toggleAccount(acc.id)}
                              className="h-4 w-4 shrink-0 accent-orange"
                            />
                            <span
                              className={`inline-flex w-8 shrink-0 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold ${
                                reason !== null ? "bg-slate-300 text-slate-600" : badge.tone
                              }`}
                            >
                              {badge.abbr}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold leading-tight">
                                {accountPlatformWords(acc.platform)}: {acc.displayName}
                              </span>
                            </span>
                          </span>
                          {reason ? (
                            <span className="shrink-0 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {reason}
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <Notice tone="warn">
                    No social accounts connected yet.{" "}
                    <Link href="/accounts" className="font-semibold underline">
                      Connect one on Accounts
                    </Link>{" "}
                    or switch Delivery to Draft.
                  </Notice>
                )
              ) : (
                <div className="space-y-1.5">
                  {PLATFORMS.map((platform) => {
                    const reason = platformIncompatibilityReason(
                      platform,
                      contentMode,
                      carouselSource,
                      selectedPdfInfo,
                      youTubeLongForm,
                    );
                    const checked = reason === null && activePlatforms.includes(platform);
                    const badge = PLATFORM_BADGES[platform];
                    return (
                      <label
                        key={platform}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-sm transition-colors ${
                          reason !== null
                            ? "cursor-not-allowed border-slate-200 bg-slate-50/80 text-slate-400"
                            : checked
                              ? "cursor-pointer border-navy bg-navy/[0.04] text-navy"
                              : "cursor-pointer border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={pending || reason !== null}
                            onChange={() => toggleDraftPlatform(platform)}
                            className="h-4 w-4 accent-orange"
                          />
                          <span
                            className={`inline-flex w-8 items-center justify-center rounded px-1 py-0.5 text-[10px] font-bold ${
                              reason !== null ? "bg-slate-300 text-slate-600" : badge.tone
                            }`}
                          >
                            {badge.abbr}
                          </span>
                          <span className="text-xs font-semibold">{platformWords(platform)}</span>
                        </span>
                        {reason ? (
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {reason}
                          </span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              )}

              {needsPdfAutoConvert ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-950">
                  Your PDF pages will automatically convert to crisp PNG slides for Instagram, Facebook, and Threads while LinkedIn receives the PDF directly.
                </div>
              ) : null}
            </fieldset>

            {/* Smart Queue pickers when Queue mode is active */}
            {deliveryMode === "queue" ? (
              <div className="space-y-3 rounded-xl border border-line bg-white p-4">
                {loadingQueues ? (
                  <p className="text-xs text-soft">Loading Smart Queues...</p>
                ) : (
                  activePlatforms.map((platform) => {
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
                            No Smart Queue for {platformWords(platform)} yet.{" "}
                            <Link href="/queues" className="font-semibold underline">
                              Create one on Queues
                            </Link>
                            .
                          </Notice>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {/* YouTube declarations when Video + YouTube is active */}
            {isAccountMode && hasYouTubeVideo ? (
              <div className="space-y-2.5 rounded-xl border border-line bg-white p-4">
                <p className="text-xs font-semibold text-navy">YouTube required settings</p>
                <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
                  <div>
                    <label htmlFor={`${idPrefix}-yt-privacy`} className={labelClass}>
                      YouTube privacy
                    </label>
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
                    <label htmlFor={`${idPrefix}-yt-kids`} className={labelClass}>
                      Made for kids?
                    </label>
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
                    <label htmlFor={`${idPrefix}-yt-altered`} className={labelClass}>
                      Altered content?
                    </label>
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
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Sticky Footer Action Bar */}
      <div
        className={
          mode === "modal"
            ? "sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line bg-slate-50/95 px-6 py-3.5 backdrop-blur-xs"
            : "mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"
        }
      >
        <div className="text-xs text-soft">
          <span className="font-semibold text-navy">
            {CONTENT_MODES.find((m) => m.id === contentMode)?.label}
          </span>
          {" · "}
          {totalTargetPosts} {isAccountMode ? (totalTargetPosts === 1 ? "account" : "accounts") : totalTargetPosts === 1 ? "platform" : "platforms"}
          {needsPdfAutoConvert ? " · Auto PNG slides for Meta" : ""}
        </div>
        <div className="flex items-center gap-2">
          {onCancel ? (
            <button type="button" disabled={pending} onClick={onCancel} className={buttonClass.secondary}>
              Cancel
            </button>
          ) : null}
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {submitLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
