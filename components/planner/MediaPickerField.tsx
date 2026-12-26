"use client";

import { useId, useMemo, useRef, useState } from "react";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { useToast } from "@/components/Toaster";
import { Notice, fieldClass, labelClass } from "@/components/ui";
import type { MediaItem } from "@/lib/geekapi/runs/types";

export type MediaPickerKind = "image" | "video" | "pdf" | "multi_image";

export interface MediaPickerFieldProps {
  kind: MediaPickerKind;
  allMedia: MediaItem[];
  onMediaAdded: (item: MediaItem) => void;
  value?: string;
  onChange?: (mediaId: string) => void;
  selectedIds?: string[];
  onChangeMultiple?: (mediaIds: string[]) => void;
  disabled?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onError?: (message: string) => void;
}

const MAX_CAROUSEL_SLIDES = 10;
const MIN_CAROUSEL_SLIDES = 2;

export const EXTENSIONS_BY_KIND: Record<MediaPickerKind, readonly string[]> = {
  image: ["jpg", "png", "webp", "gif", "avif"],
  multi_image: ["jpg", "png", "webp", "gif", "avif"],
  video: ["mp4", "mov", "webm"],
  pdf: ["pdf"],
};

const EXTENSION_LABELS: Record<string, string> = {
  jpg: ".jpg / .jpeg",
  png: ".png",
  webp: ".webp",
  gif: ".gif",
  avif: ".avif",
  mp4: ".mp4",
  mov: ".mov",
  webm: ".webm",
  pdf: ".pdf",
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "application/pdf": "pdf",
};

/** Returns the canonical lowercase extension (normalizing .jpeg to jpg) from MIME type or filename. */
export function mediaExtensionOf(file: Pick<MediaItem, "name" | "contentType">): string {
  const ct = file.contentType.toLowerCase().split(";")[0].trim();
  if (MIME_TO_EXT[ct]) return MIME_TO_EXT[ct];
  const dot = file.name.lastIndexOf(".");
  if (dot >= 0 && dot < file.name.length - 1) {
    const raw = file.name.slice(dot + 1).toLowerCase();
    return raw === "jpeg" ? "jpg" : raw;
  }
  return "";
}

export function mediaPreviewUrl(mediaId: string): string {
  return `/api/media/${encodeURIComponent(mediaId)}/preview`;
}

function matchesKind(file: MediaItem, kind: MediaPickerKind): boolean {
  const ct = file.contentType.toLowerCase();
  if (kind === "image" || kind === "multi_image") {
    // Exclude SVG logos: social platforms reject SVG as post media.
    return ct.startsWith("image/") && ct !== "image/svg+xml";
  }
  if (kind === "video") return ct.startsWith("video/");
  return ct === "application/pdf";
}

function acceptForKind(kind: MediaPickerKind): string {
  if (kind === "image" || kind === "multi_image") {
    return "image/png,image/jpeg,image/webp,image/avif,image/gif,.jpg,.jpeg,.png,.webp,.avif,.gif";
  }
  if (kind === "video") return "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";
  return "application/pdf,.pdf";
}

function fallbackContentType(kind: MediaPickerKind): string {
  if (kind === "image" || kind === "multi_image") return "image/jpeg";
  if (kind === "video") return "video/mp4";
  return "application/pdf";
}

function kindLabel(kind: MediaPickerKind): string {
  if (kind === "multi_image") return "Carousel slide images (2 to 10)";
  if (kind === "image") return "Image file";
  if (kind === "video") return "Video file";
  return "PDF document";
}

function uploadButtonLabel(kind: MediaPickerKind): string {
  if (kind === "multi_image") return "Upload images";
  if (kind === "image") return "Upload image";
  if (kind === "video") return "Upload video";
  return "Upload PDF";
}

/** Uploads a single browser File to the Media Server using a signed upload ticket. */
export async function uploadMediaFileToServer(
  file: File,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<MediaItem> {
  const reading = await askUploadTicket({
    fileName: file.name,
    contentType,
    bytes: file.size,
  });
  if (!reading.ok) {
    throw new Error(reading.error);
  }

  const { uploadUrl, token, mediaId } = reading.ticket;
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl, true);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(100, Math.floor((evt.loaded / evt.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload refused (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Could not reach the media server."));
    xhr.send(file);
  });

  return {
    mediaId,
    kind: "source",
    contentType,
    bytes: file.size,
    name: file.name,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Reusable searchable visual media picker with extension filtering and a universal browser file upload button
 * (works in Chrome, Safari, Firefox, and Edge via standard file input + signed upload ticket).
 * Supports single image, video, PDF, and ordered multi-image carousels (2 to 10 slides).
 */
export function MediaPickerField({
  kind,
  allMedia,
  onMediaAdded,
  value = "",
  onChange,
  selectedIds = [],
  onChangeMultiple,
  disabled = false,
  refreshing = false,
  onRefresh,
  onError,
}: MediaPickerFieldProps) {
  const selectId = useId();
  const uploadId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"source" | "all">("source");
  const [extFilter, setExtFilter] = useState<string>("all");
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);

  const isMulti = kind === "multi_image";
  const isImageKind = kind === "image" || kind === "multi_image";
  const accept = acceptForKind(kind);
  const kindExtensions = EXTENSIONS_BY_KIND[kind];
  const effectiveExt = extFilter === "all" || kindExtensions.includes(extFilter) ? extFilter : "all";

  const matchingKind = useMemo(
    () =>
      [...allMedia]
        .filter((file) => matchesKind(file, kind))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allMedia, kind],
  );

  const mediaById = useMemo(
    () => new Map(matchingKind.map((file) => [file.mediaId, file])),
    [matchingKind],
  );

  const sourceCount = useMemo(
    () => matchingKind.filter((file) => file.kind === "source").length,
    [matchingKind],
  );

  const effectiveFilter = sourceFilter === "source" && sourceCount === 0 ? "all" : sourceFilter;

  const countsByExt = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of matchingKind) {
      if (effectiveFilter === "source" && file.kind !== "source") continue;
      const ext = mediaExtensionOf(file);
      if (ext) counts.set(ext, (counts.get(ext) ?? 0) + 1);
    }
    return counts;
  }, [matchingKind, effectiveFilter]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return matchingKind.filter((file) => {
      const keepSelected = isMulti ? selectedIds.includes(file.mediaId) : file.mediaId === value;
      if (effectiveFilter === "source" && file.kind !== "source" && !keepSelected) return false;
      if (effectiveExt !== "all" && mediaExtensionOf(file) !== effectiveExt && !keepSelected) return false;
      if (query && !file.name.toLowerCase().includes(query) && !keepSelected) return false;
      return true;
    });
  }, [matchingKind, effectiveFilter, effectiveExt, search, value, selectedIds, isMulti]);

  const uploadSingleFile = async (file: File): Promise<MediaItem | null> => {
    const contentType = file.type || fallbackContentType(kind);
    const probe: MediaItem = {
      mediaId: "",
      kind: "source",
      contentType,
      bytes: file.size,
      name: file.name,
      createdAt: "",
    };
    if (!matchesKind(probe, kind)) {
      onError?.(
        kind === "pdf"
          ? "Choose a PDF file."
          : kind === "video"
            ? "Choose a video file."
            : "Choose an image file.",
      );
      return null;
    }

    const reading = await askUploadTicket({
      fileName: file.name,
      contentType,
      bytes: file.size,
    });
    if (!reading.ok) {
      onError?.(reading.error);
      return null;
    }

    const { uploadUrl, token, mediaId } = reading.ticket;
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", uploadUrl, true);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          setUploadPercent(Math.min(100, Math.floor((evt.loaded / evt.total) * 100)));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`Upload refused (${xhr.status}).`));
      };
      xhr.onerror = () => reject(new Error("Could not reach the media server."));
      xhr.send(file);
    });

    return {
      mediaId,
      kind: "source",
      contentType,
      bytes: file.size,
      name: file.name,
      createdAt: new Date().toISOString(),
    };
  };

  const handleFilesPicked = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = isMulti ? Array.from(files) : [files[0]];

    setUploading(true);
    setUploadPercent(0);
    try {
      const uploadedItems: MediaItem[] = [];
      for (const file of list) {
        const uploaded = await uploadSingleFile(file);
        if (uploaded) {
          onMediaAdded(uploaded);
          uploadedItems.push(uploaded);
        }
      }

      if (uploadedItems.length === 0) return;

      if (isMulti) {
        const nextIds = [...selectedIds];
        for (const item of uploadedItems) {
          if (!nextIds.includes(item.mediaId) && nextIds.length < MAX_CAROUSEL_SLIDES) {
            nextIds.push(item.mediaId);
          }
        }
        onChangeMultiple?.(nextIds);
        toast.success(
          uploadedItems.length === 1
            ? `Uploaded "${uploadedItems[0].name}" and added it to your carousel.`
            : `Uploaded ${uploadedItems.length} images and added them to your carousel.`,
        );
      } else {
        onChange?.(uploadedItems[0].mediaId);
        toast.success(`Uploaded "${uploadedItems[0].name}" and selected it.`);
      }
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      if (inputRef.current) inputRef.current.value = "";
      setUploading(false);
      setUploadPercent(null);
    }
  };

  const toggleMultiSlide = (mediaId: string) => {
    if (!onChangeMultiple) return;
    if (selectedIds.includes(mediaId)) {
      onChangeMultiple(selectedIds.filter((id) => id !== mediaId));
      return;
    }
    if (selectedIds.length >= MAX_CAROUSEL_SLIDES) {
      onError?.(`A photo carousel takes at most ${MAX_CAROUSEL_SLIDES} slide images.`);
      return;
    }
    onChangeMultiple([...selectedIds, mediaId]);
  };

  const addMultiSlide = (mediaId: string) => {
    if (!mediaId || !onChangeMultiple) return;
    if (selectedIds.includes(mediaId)) return;
    if (selectedIds.length >= MAX_CAROUSEL_SLIDES) {
      onError?.(`A photo carousel takes at most ${MAX_CAROUSEL_SLIDES} slide images.`);
      return;
    }
    onChangeMultiple([...selectedIds, mediaId]);
  };

  const addAllShownSlides = () => {
    if (!onChangeMultiple) return;
    const next = [...selectedIds];
    for (const file of filtered) {
      if (next.length >= MAX_CAROUSEL_SLIDES) break;
      if (!next.includes(file.mediaId)) next.push(file.mediaId);
    }
    onChangeMultiple(next);
  };

  const moveSlide = (index: number, delta: -1 | 1) => {
    if (!onChangeMultiple) return;
    const target = index + delta;
    if (target < 0 || target >= selectedIds.length) return;
    const next = [...selectedIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChangeMultiple(next);
  };

  const busy = disabled || uploading;
  const selectedItem = !isMulti && value ? mediaById.get(value) ?? allMedia.find((m) => m.mediaId === value) ?? null : null;
  const unselectedFilteredCount = isMulti
    ? filtered.filter((file) => !selectedIds.includes(file.mediaId)).length
    : 0;
  const canAddAllShown =
    isMulti && unselectedFilteredCount > 0 && filtered.length <= MAX_CAROUSEL_SLIDES && selectedIds.length < MAX_CAROUSEL_SLIDES;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={selectId} className={labelClass}>
          {kindLabel(kind)}{" "}
          <span className="font-normal text-soft">
            ({filtered.length} of {matchingKind.length})
          </span>
        </label>
        <div className="flex items-center gap-2">
          {onRefresh ? (
            <button
              type="button"
              disabled={busy || refreshing}
              onClick={onRefresh}
              className="text-xs font-semibold text-navy underline hover:text-orange disabled:opacity-50"
            >
              {refreshing ? "Refreshing..." : "Refresh list"}
            </button>
          ) : null}
          <input
            ref={inputRef}
            id={uploadId}
            type="file"
            accept={accept}
            multiple={isMulti}
            aria-label={uploadButtonLabel(kind)}
            disabled={busy}
            className="sr-only"
            onChange={(e) => void handleFilesPicked(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading
              ? uploadPercent !== null
                ? `Uploading ${uploadPercent}%`
                : "Uploading..."
              : uploadButtonLabel(kind)}
          </button>
        </div>
      </div>

      {isMulti ? (
        <div className="space-y-2 rounded-xl border border-line bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-navy">
            <span>
              Selected slides: {selectedIds.length} / {MAX_CAROUSEL_SLIDES}
            </span>
            <div className="flex items-center gap-2">
              {canAddAllShown ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={addAllShownSlides}
                  className="rounded-md border border-navy/30 bg-white px-2 py-0.5 text-[11px] font-semibold text-navy hover:border-navy hover:bg-slate-50 disabled:opacity-50"
                >
                  Add all shown ({Math.min(unselectedFilteredCount, MAX_CAROUSEL_SLIDES - selectedIds.length)})
                </button>
              ) : null}
              {selectedIds.length > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onChangeMultiple?.([])}
                  className="text-[11px] font-semibold text-red-700 underline hover:text-red-900 disabled:opacity-50"
                >
                  Clear slides
                </button>
              ) : null}
              <span className={selectedIds.length < MIN_CAROUSEL_SLIDES ? "text-amber-700" : "text-emerald-700"}>
                {selectedIds.length < MIN_CAROUSEL_SLIDES
                  ? `Pick at least ${MIN_CAROUSEL_SLIDES} images`
                  : "Ready for carousel"}
              </span>
            </div>
          </div>
          {selectedIds.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedIds.map((slideId, idx) => {
                const item = mediaById.get(slideId) ?? allMedia.find((m) => m.mediaId === slideId);
                return (
                  <div
                    key={slideId}
                    className="flex w-28 flex-col overflow-hidden rounded-lg border border-navy/30 bg-white shadow-xs"
                  >
                    <div className="relative aspect-square w-full bg-slate-100">
                      <img
                        src={mediaPreviewUrl(slideId)}
                        alt={item?.name ?? `Slide ${idx + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute left-1 top-1 rounded bg-navy/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {idx + 1}
                      </span>
                    </div>
                    <div className="truncate px-1.5 py-1 text-[11px] font-medium text-navy" title={item?.name ?? slideId}>
                      {item?.name ?? "Slide"}
                    </div>
                    <div className="flex items-center justify-between border-t border-line px-1 py-0.5 text-[11px]">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={busy || idx === 0}
                          onClick={() => moveSlide(idx, -1)}
                          aria-label={`Move slide ${idx + 1} left`}
                          className="rounded px-1 text-navy hover:bg-slate-100 disabled:opacity-30"
                        >
                          &larr;
                        </button>
                        <button
                          type="button"
                          disabled={busy || idx === selectedIds.length - 1}
                          onClick={() => moveSlide(idx, 1)}
                          aria-label={`Move slide ${idx + 1} right`}
                          className="rounded px-1 text-navy hover:bg-slate-100 disabled:opacity-30"
                        >
                          &rarr;
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleMultiSlide(slideId)}
                        aria-label={`Remove slide ${idx + 1}`}
                        className="rounded px-1 font-semibold text-red-700 hover:bg-red-50"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-soft">
              Choose slides from the dropdown below, click image thumbnails, or click Upload images to pick 2 to 10 image files (.jpg, .png, .webp).
            </p>
          )}
        </div>
      ) : null}

      {!isMulti && selectedItem ? (
        <div className="flex items-center gap-3 rounded-xl border border-navy/25 bg-slate-50/70 p-2.5">
          {kind === "image" ? (
            <img
              src={mediaPreviewUrl(selectedItem.mediaId)}
              alt={selectedItem.name}
              className="h-16 w-16 shrink-0 rounded-lg border border-line bg-white object-cover"
            />
          ) : kind === "video" ? (
            <video
              src={mediaPreviewUrl(selectedItem.mediaId)}
              controls
              preload="metadata"
              className="h-20 w-32 shrink-0 rounded-lg border border-line bg-black object-contain"
            />
          ) : (
            <a
              href={mediaPreviewUrl(selectedItem.mediaId)}
              target="_blank"
              rel="noreferrer"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-xs font-bold text-navy hover:border-orange"
            >
              PDF
            </a>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy">{selectedItem.name}</p>
            <p className="text-xs text-soft">
              {selectedItem.contentType} &middot; {selectedItem.createdAt.slice(0, 10)}
            </p>
            {kind === "pdf" ? (
              <a
                href={mediaPreviewUrl(selectedItem.mediaId)}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-navy underline hover:text-orange"
              >
                Open PDF preview
              </a>
            ) : null}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange?.("")}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-navy hover:border-navy"
          >
            Clear
          </button>
        </div>
      ) : null}

      {matchingKind.length > 0 ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Search media files"
              value={search}
              disabled={busy}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by filename..."
              className={`${fieldClass} min-w-[140px] flex-1`}
            />
            {kindExtensions.length > 1 ? (
              <select
                aria-label="Filter by file extension"
                value={effectiveExt}
                disabled={busy}
                onChange={(e) => setExtFilter(e.target.value)}
                className={`${fieldClass} w-auto shrink-0`}
              >
                <option value="all">
                  All {kind === "video" ? "video" : "image"} types
                </option>
                {kindExtensions.map((ext) => (
                  <option key={ext} value={ext}>
                    {EXTENSION_LABELS[ext] ?? `.${ext}`} ({countsByExt.get(ext) ?? 0})
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-navy">
                .pdf
              </span>
            )}
            {sourceCount > 0 ? (
              <div
                role="group"
                aria-label="Filter media source"
                className="flex shrink-0 overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold"
              >
                <button
                  type="button"
                  onClick={() => setSourceFilter("source")}
                  aria-pressed={effectiveFilter === "source"}
                  className={`px-2.5 py-1.5 ${
                    effectiveFilter === "source" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                  }`}
                >
                  My uploads ({sourceCount})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceFilter("all")}
                  aria-pressed={effectiveFilter === "all"}
                  className={`border-l border-slate-300 px-2.5 py-1.5 ${
                    effectiveFilter === "all" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                  }`}
                >
                  All ({matchingKind.length})
                </button>
              </div>
            ) : null}
          </div>

          {!isMulti ? (
            <select
              id={selectId}
              value={value}
              disabled={busy}
              onChange={(e) => onChange?.(e.target.value)}
              className={fieldClass}
            >
              <option value="">
                {filtered.length === 0
                  ? "No files match your filter"
                  : `Choose a file (${filtered.length} shown, newest first)`}
              </option>
              {filtered.slice(0, 100).map((file) => {
                const ext = mediaExtensionOf(file);
                return (
                  <option key={file.mediaId} value={file.mediaId}>
                    {ext ? `[${ext.toUpperCase()}] ` : ""}{file.name} ({file.createdAt.slice(0, 10)})
                  </option>
                );
              })}
            </select>
          ) : (
            <select
              id={selectId}
              value=""
              disabled={busy || selectedIds.length >= MAX_CAROUSEL_SLIDES}
              onChange={(e) => {
                const picked = e.target.value;
                if (picked) addMultiSlide(picked);
              }}
              className={fieldClass}
            >
              <option value="">
                {selectedIds.length >= MAX_CAROUSEL_SLIDES
                  ? `Maximum ${MAX_CAROUSEL_SLIDES} slides selected`
                  : filtered.length === 0
                    ? "No images match your filter"
                    : `Add a slide from Media Server (${filtered.length} shown, newest first)`}
              </option>
              {filtered.slice(0, 100).map((file) => {
                const ext = mediaExtensionOf(file);
                const idx = selectedIds.indexOf(file.mediaId);
                return (
                  <option key={file.mediaId} value={file.mediaId} disabled={idx >= 0}>
                    {idx >= 0 ? `[Slide #${idx + 1}] ` : ""}
                    {ext ? `[${ext.toUpperCase()}] ` : ""}
                    {file.name} ({file.createdAt.slice(0, 10)})
                  </option>
                );
              })}
            </select>
          )}

          {isImageKind && filtered.length > 0 ? (
            <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto rounded-xl border border-line bg-slate-50/50 p-2 sm:grid-cols-4">
              {filtered.slice(0, 32).map((file) => {
                const selectedIndex = isMulti ? selectedIds.indexOf(file.mediaId) : file.mediaId === value ? 0 : -1;
                const isSelected = selectedIndex >= 0;
                return (
                  <button
                    key={file.mediaId}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (isMulti) toggleMultiSlide(file.mediaId);
                      else onChange?.(file.mediaId);
                    }}
                    aria-pressed={isSelected}
                    className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-all ${
                      isSelected
                        ? "border-orange ring-2 ring-orange/40 bg-white"
                        : "border-line bg-white hover:border-navy/60"
                    }`}
                  >
                    <div className="relative aspect-square w-full bg-slate-100">
                      <img
                        src={mediaPreviewUrl(file.mediaId)}
                        alt={file.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      {isSelected ? (
                        <span className="absolute right-1 top-1 rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {isMulti ? `#${selectedIndex + 1}` : "Selected"}
                        </span>
                      ) : isMulti ? (
                        <span className="absolute right-1 top-1 rounded bg-navy/80 px-1.5 py-0.5 text-[10px] font-semibold text-white group-hover:bg-orange">
                          + Add
                        </span>
                      ) : null}
                    </div>
                    <span className="truncate px-1.5 py-1 text-[11px] font-medium text-navy" title={file.name}>
                      {file.name}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {isImageKind && filtered.length > 32 ? (
            <p className="text-xs text-soft">
              Showing the first 32 thumbnails of {filtered.length} images. Use the dropdown above or type in the filter box to pick older files.
            </p>
          ) : !isImageKind && filtered.length > 100 ? (
            <p className="text-xs text-soft">
              Showing the newest 100 of {filtered.length} files. Type in the filter box above to narrow down.
            </p>
          ) : null}
        </div>
      ) : (
        <Notice tone="info">
          No matching {kind === "multi_image" ? "images" : kind === "pdf" ? "PDF" : kind} on the Media Server yet. Click{" "}
          {uploadButtonLabel(kind)} above to add one right now.
        </Notice>
      )}
    </div>
  );
}
