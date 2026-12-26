"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { MediaPickerField, mediaPreviewUrl, uploadMediaFileToServer } from "@/components/planner/MediaPickerField";
import { useToast } from "@/components/Toaster";
import { Notice, fieldClass, labelClass } from "@/components/ui";
import {
  CAROUSEL_PDF_MAX_PAGES,
  CAROUSEL_PDF_MIN_PAGES,
  getCachedPdfInspection,
  inspectPdfFile,
  inspectPdfMedia,
  isCarouselPageCount,
  seedPdfInspectionCache,
  type PdfInspection,
} from "@/lib/browser/pdf-carousel";
import type { MediaItem } from "@/lib/geekapi/runs/types";

export type CarouselSourceMode = "pdf" | "images";

export interface CarouselPickerFieldProps {
  sourceMode: CarouselSourceMode;
  onSourceModeChange: (mode: CarouselSourceMode) => void;
  allMedia: MediaItem[];
  onMediaAdded: (item: MediaItem) => void;
  pdfMediaId: string;
  onPdfMediaIdChange: (mediaId: string) => void;
  slideMediaIds: string[];
  onSlideMediaIdsChange: (mediaIds: string[]) => void;
  onSelectedPdfInfoChange?: (info: PdfInspection | null) => void;
  disabled?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onError?: (message: string) => void;
  onInspectPdf?: (mediaId: string, previewUrl: string, signal?: AbortSignal) => Promise<PdfInspection>;
}

/**
 * Unified Carousel asset picker supporting both:
 * 1. PDF carousels (defaulting to 2-10 page carousel PDFs so one PDF publishes to LinkedIn,
 *    Instagram, Facebook, and Threads with automatic PNG slide conversion for Meta networks), and
 * 2. Individual slide images (2 to 10 .jpg/.png/.webp files).
 */
export function CarouselPickerField({
  sourceMode,
  onSourceModeChange,
  allMedia,
  onMediaAdded,
  pdfMediaId,
  onPdfMediaIdChange,
  slideMediaIds,
  onSlideMediaIdsChange,
  onSelectedPdfInfoChange,
  disabled = false,
  refreshing = false,
  onRefresh,
  onError,
  onInspectPdf = inspectPdfMedia,
}: CarouselPickerFieldProps) {
  const selectId = useId();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"source" | "all">("source");
  const [carouselLengthOnly, setCarouselLengthOnly] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [pdfMeta, setPdfMeta] = useState<Record<string, PdfInspection>>(() => {
    const initial: Record<string, PdfInspection> = {};
    for (const item of allMedia) {
      if (item.contentType.toLowerCase() === "application/pdf") {
        const cached = getCachedPdfInspection(item.mediaId);
        if (cached) initial[item.mediaId] = cached;
      }
    }
    return initial;
  });

  const allPdfs = useMemo(
    () =>
      [...allMedia]
        .filter((file) => file.contentType.toLowerCase() === "application/pdf")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allMedia],
  );

  const sourcePdfCount = useMemo(
    () => allPdfs.filter((file) => file.kind === "source").length,
    [allPdfs],
  );

  const effectiveSourceFilter = sourceFilter === "source" && sourcePdfCount === 0 ? "all" : sourceFilter;

  // Inspect PDF page counts & slide-1 cover thumbnails in a small concurrency pool (3 at a time).
  useEffect(() => {
    if (sourceMode !== "pdf" || allPdfs.length === 0) return;

    const toInspect = allPdfs
      .slice(0, 40)
      .filter((file) => !pdfMeta[file.mediaId] && !getCachedPdfInspection(file.mediaId));

    if (toInspect.length === 0) return;

    const controller = new AbortController();
    let active = true;
    let cursor = 0;
    const concurrency = Math.min(3, toInspect.length);

    const runWorker = async () => {
      while (active && cursor < toInspect.length) {
        const item = toInspect[cursor++];
        try {
          const info = await onInspectPdf(item.mediaId, mediaPreviewUrl(item.mediaId), controller.signal);
          if (!active) return;
          setPdfMeta((current) => ({ ...current, [item.mediaId]: info }));
        } catch {
          // Leave uninspected PDFs visible so transient read errors never hide a user's file.
        }
      }
    };

    void Promise.all(Array.from({ length: concurrency }, () => runWorker()));
    return () => {
      active = false;
      controller.abort();
    };
    // Re-run only when PDF list or mode changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceMode, allPdfs, onInspectPdf]);

  const selectedPdf = useMemo(
    () => (pdfMediaId ? allPdfs.find((f) => f.mediaId === pdfMediaId) ?? null : null),
    [allPdfs, pdfMediaId],
  );
  const selectedPdfInfo = pdfMediaId ? (pdfMeta[pdfMediaId] ?? getCachedPdfInspection(pdfMediaId) ?? null) : null;

  useEffect(() => {
    onSelectedPdfInfoChange?.(sourceMode === "pdf" ? selectedPdfInfo : null);
  }, [sourceMode, selectedPdfInfo, onSelectedPdfInfoChange]);

  const filteredPdfs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allPdfs.filter((file) => {
      const keepSelected = file.mediaId === pdfMediaId;
      if (effectiveSourceFilter === "source" && file.kind !== "source" && !keepSelected) return false;
      if (query && !file.name.toLowerCase().includes(query) && !keepSelected) return false;
      if (carouselLengthOnly && !keepSelected) {
        const info = pdfMeta[file.mediaId] ?? getCachedPdfInspection(file.mediaId);
        // Hide PDFs confirmed to have <2 or >10 pages while keeping uninspected PDFs visible until counted.
        if (info && !isCarouselPageCount(info.pageCount)) return false;
      }
      return true;
    });
  }, [allPdfs, effectiveSourceFilter, search, carouselLengthOnly, pdfMeta, pdfMediaId]);

  const hiddenByPageLimitCount = useMemo(() => {
    if (!carouselLengthOnly) return 0;
    let hidden = 0;
    for (const file of allPdfs) {
      if (effectiveSourceFilter === "source" && file.kind !== "source") continue;
      const info = pdfMeta[file.mediaId] ?? getCachedPdfInspection(file.mediaId);
      if (info && !isCarouselPageCount(info.pageCount)) hidden++;
    }
    return hidden;
  }, [allPdfs, effectiveSourceFilter, carouselLengthOnly, pdfMeta]);

  const handleUploadPdf = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      onError?.("Choose a .pdf document for a PDF carousel.");
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      return;
    }

    setUploading(true);
    setUploadPercent(0);
    try {
      let localInfo: PdfInspection | null = null;
      try {
        localInfo = await inspectPdfFile(file);
      } catch {
        localInfo = null;
      }
      const uploaded = await uploadMediaFileToServer(file, "application/pdf", setUploadPercent);
      if (localInfo) {
        seedPdfInspectionCache(uploaded.mediaId, localInfo);
        setPdfMeta((current) => ({ ...current, [uploaded.mediaId]: localInfo! }));
      }
      onMediaAdded(uploaded);
      onPdfMediaIdChange(uploaded.mediaId);
      const pagesNote = localInfo ? ` (${localInfo.pageCount} ${localInfo.pageCount === 1 ? "page" : "pages"})` : "";
      toast.success(`Uploaded "${uploaded.name}"${pagesNote} and selected it.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      setUploading(false);
      setUploadPercent(null);
    }
  };

  const busy = disabled || uploading;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Carousel source"
          className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            disabled={busy}
            aria-selected={sourceMode === "pdf"}
            onClick={() => onSourceModeChange("pdf")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              sourceMode === "pdf" ? "bg-navy text-white shadow-2xs" : "text-navy hover:bg-white"
            }`}
          >
            PDF carousel (2-10 pages)
          </button>
          <button
            type="button"
            role="tab"
            disabled={busy}
            aria-selected={sourceMode === "images"}
            onClick={() => onSourceModeChange("images")}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              sourceMode === "images" ? "bg-navy text-white shadow-2xs" : "text-navy hover:bg-white"
            }`}
          >
            Slide images (2-10 files)
          </button>
        </div>

        {sourceMode === "pdf" ? (
          <div className="flex items-center gap-2">
            {onRefresh ? (
              <button
                type="button"
                disabled={busy || refreshing}
                onClick={onRefresh}
                className="text-xs font-semibold text-navy underline hover:text-orange disabled:opacity-50"
              >
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>
            ) : null}
            <input
              ref={uploadInputRef}
              type="file"
              accept="application/pdf,.pdf"
              aria-label="Upload PDF"
              disabled={busy}
              className="sr-only"
              onChange={(e) => void handleUploadPdf(e.target.files)}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => uploadInputRef.current?.click()}
              className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? (uploadPercent !== null ? `Uploading ${uploadPercent}%` : "Uploading...") : "Upload PDF"}
            </button>
          </div>
        ) : null}
      </div>

      {sourceMode === "images" ? (
        <MediaPickerField
          kind="multi_image"
          allMedia={allMedia}
          onMediaAdded={onMediaAdded}
          selectedIds={slideMediaIds}
          onChangeMultiple={onSlideMediaIdsChange}
          disabled={disabled}
          refreshing={refreshing}
          onRefresh={onRefresh}
          onError={onError}
        />
      ) : (
        <div className="space-y-2.5">
          {selectedPdf ? (
            <div className="flex items-center gap-3 rounded-xl border border-navy/25 bg-slate-50/80 p-2.5">
              {selectedPdfInfo?.coverDataUrl ? (
                <img
                  src={selectedPdfInfo.coverDataUrl}
                  alt={selectedPdf.name}
                  className="h-16 w-14 shrink-0 rounded-lg border border-line bg-white object-cover"
                />
              ) : (
                <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-xs font-bold text-navy">
                  PDF
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-navy">{selectedPdf.name}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                  {selectedPdfInfo ? (
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isCarouselPageCount(selectedPdfInfo.pageCount)
                          ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                          : "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
                      }`}
                    >
                      {selectedPdfInfo.pageCount} {selectedPdfInfo.pageCount === 1 ? "page" : "pages"}
                      {isCarouselPageCount(selectedPdfInfo.pageCount)
                        ? " - LinkedIn, IG, FB & Threads"
                        : selectedPdfInfo.pageCount > CAROUSEL_PDF_MAX_PAGES
                          ? " - LinkedIn only (>10 pages)"
                          : " - Needs at least 2 pages for IG/FB/Threads"}
                    </span>
                  ) : (
                    <span className="text-soft">Checking page count...</span>
                  )}
                  <a
                    href={mediaPreviewUrl(selectedPdf.mediaId)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-navy underline hover:text-orange"
                  >
                    Preview PDF
                  </a>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPdfMediaIdChange("")}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy"
              >
                Clear
              </button>
            </div>
          ) : null}

          {allPdfs.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  aria-label="Search carousel PDFs"
                  value={search}
                  disabled={busy}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter PDFs by filename..."
                  className={`${fieldClass} min-w-[140px] flex-1`}
                />
                <div
                  role="group"
                  aria-label="Filter PDF page count"
                  className="flex shrink-0 overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  <button
                    type="button"
                    aria-pressed={carouselLengthOnly}
                    onClick={() => setCarouselLengthOnly(true)}
                    className={`px-2.5 py-1.5 ${
                      carouselLengthOnly ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    2-10 pages
                  </button>
                  <button
                    type="button"
                    aria-pressed={!carouselLengthOnly}
                    onClick={() => setCarouselLengthOnly(false)}
                    className={`border-l border-slate-300 px-2.5 py-1.5 ${
                      !carouselLengthOnly ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                    }`}
                  >
                    All PDFs ({allPdfs.length})
                  </button>
                </div>
                {sourcePdfCount > 0 && sourcePdfCount !== allPdfs.length ? (
                  <div
                    role="group"
                    aria-label="Filter PDF source"
                    className="flex shrink-0 overflow-hidden rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => setSourceFilter("source")}
                      aria-pressed={effectiveSourceFilter === "source"}
                      className={`px-2.5 py-1.5 ${
                        effectiveSourceFilter === "source" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                      }`}
                    >
                      Mine ({sourcePdfCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceFilter("all")}
                      aria-pressed={effectiveSourceFilter === "all"}
                      className={`border-l border-slate-300 px-2.5 py-1.5 ${
                        effectiveSourceFilter === "all" ? "bg-navy text-white" : "bg-white text-navy hover:bg-slate-50"
                      }`}
                    >
                      All ({allPdfs.length})
                    </button>
                  </div>
                ) : null}
              </div>

              <div>
                <label htmlFor={selectId} className="sr-only">
                  Choose a carousel PDF
                </label>
                <select
                  id={selectId}
                  aria-label="Choose a carousel PDF"
                  value={pdfMediaId}
                  disabled={busy}
                  onChange={(e) => onPdfMediaIdChange(e.target.value)}
                  className={fieldClass}
                >
                  <option value="">
                    {filteredPdfs.length === 0
                      ? carouselLengthOnly
                        ? "No 2-10 page PDFs match your filter"
                        : "No PDFs match your filter"
                      : `Choose a PDF (${filteredPdfs.length} shown, newest first)`}
                  </option>
                  {filteredPdfs.slice(0, 100).map((file) => {
                    const info = pdfMeta[file.mediaId] ?? getCachedPdfInspection(file.mediaId);
                    const pagesTag = info ? `[${info.pageCount}p] ` : "[PDF] ";
                    return (
                      <option key={file.mediaId} value={file.mediaId}>
                        {pagesTag}
                        {file.name} ({file.createdAt.slice(0, 10)})
                      </option>
                    );
                  })}
                </select>
              </div>

              {filteredPdfs.length > 0 ? (
                <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-line bg-slate-50/50 p-2 sm:grid-cols-3">
                  {filteredPdfs.slice(0, 24).map((file) => {
                    const info = pdfMeta[file.mediaId] ?? getCachedPdfInspection(file.mediaId);
                    const isSelected = file.mediaId === pdfMediaId;
                    const withinLimit = info ? isCarouselPageCount(info.pageCount) : true;
                    return (
                      <button
                        key={file.mediaId}
                        type="button"
                        disabled={busy}
                        onClick={() => onPdfMediaIdChange(file.mediaId)}
                        aria-pressed={isSelected}
                        className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border text-left transition-all ${
                          isSelected
                            ? "border-orange bg-white ring-2 ring-orange/40"
                            : "border-line bg-white hover:border-navy/60"
                        }`}
                      >
                        <div className="relative aspect-[4/5] w-full bg-slate-100">
                          {info?.coverDataUrl ? (
                            <img
                              src={info.coverDataUrl}
                              alt={file.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center">
                              <span className="rounded bg-navy/10 px-2 py-0.5 text-[11px] font-bold text-navy">PDF</span>
                              <span className="line-clamp-2 text-[10px] text-soft">{file.name}</span>
                            </div>
                          )}
                          {info ? (
                            <span
                              className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold shadow-2xs ${
                                withinLimit ? "bg-navy/85 text-white" : "bg-amber-600 text-white"
                              }`}
                            >
                              {info.pageCount}p
                            </span>
                          ) : null}
                          {isSelected ? (
                            <span className="absolute right-1.5 top-1.5 rounded bg-orange px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Selected
                            </span>
                          ) : null}
                        </div>
                        <span className="truncate px-2 py-1.5 text-[11px] font-medium text-navy" title={file.name}>
                          {file.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
                <span>
                  Showing {filteredPdfs.length} of {allPdfs.length} PDFs ({CAROUSEL_PDF_MIN_PAGES}-{CAROUSEL_PDF_MAX_PAGES} pages work on LinkedIn, Instagram, Facebook &amp; Threads).
                </span>
                {hiddenByPageLimitCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => setCarouselLengthOnly(false)}
                    className="font-semibold text-navy underline hover:text-orange"
                  >
                    Show {hiddenByPageLimitCount} other {hiddenByPageLimitCount === 1 ? "PDF" : "PDFs"}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <Notice tone="info">
              No PDF documents on the Media Server yet. Click Upload PDF above, or switch to Slide images (2-10 files).
            </Notice>
          )}
        </div>
      )}
    </div>
  );
}

export { labelClass };
