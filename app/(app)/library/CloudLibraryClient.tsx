"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LibraryView } from "@/app/(app)/library/LibraryView";
import { UploadForm } from "@/app/(app)/uploads/UploadForm";
import { mediaPreviewUrl } from "@/components/planner/MediaPickerField";
import { NewPostDialog } from "@/components/planner/NewPostDialog";
import { Time } from "@/components/Time";
import { Notice, Panel, buttonClass, fieldClass } from "@/components/ui";
import type { LibraryLocation } from "@/lib/browser/app-bridge";
import { bytesWords } from "@/lib/bytes";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { MediaItem } from "@/lib/geekapi/runs/types";

type KindFilter = "all" | "image" | "video" | "pdf";
type LibraryTab = "cloud" | "local";

function kindOf(item: MediaItem): "image" | "video" | "pdf" | "other" {
  const ct = item.contentType.toLowerCase();
  if (ct.startsWith("image/")) return "image";
  if (ct.startsWith("video/")) return "video";
  if (ct === "application/pdf") return "pdf";
  return "other";
}

/**
 * Universal cloud-backed Media Library: works in every browser (Chrome, Safari, Firefox, Edge, mobile)
 * with visual thumbnails, search, type filters, drag-and-drop upload, and 1-click Create post on every asset.
 * Keeps optional Local Drive Sync accessible on a secondary tab when a local library folder is configured.
 */
export function CloudLibraryClient({
  initialMedia,
  accounts,
  localLocation,
  mediaUnavailableReason,
}: {
  initialMedia: MediaItem[];
  accounts: SocialAccount[] | null;
  localLocation: LibraryLocation | null;
  mediaUnavailableReason?: string | null;
}) {
  const [tab, setTab] = useState<LibraryTab>("cloud");
  const [items, setItems] = useState<MediaItem[]>(initialMedia);
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [showUploader, setShowUploader] = useState(false);
  const [composingItem, setComposingItem] = useState<MediaItem | null>(null);

  const sorted = useMemo(
    () => [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [items],
  );

  const counts = useMemo(() => {
    let image = 0;
    let video = 0;
    let pdf = 0;
    for (const item of sorted) {
      const k = kindOf(item);
      if (k === "image") image += 1;
      else if (k === "video") video += 1;
      else if (k === "pdf") pdf += 1;
    }
    return { all: sorted.length, image, video, pdf };
  }, [sorted]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sorted.filter((item) => {
      if (kindFilter !== "all" && kindOf(item) !== kindFilter) return false;
      if (query && !item.name.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [sorted, kindFilter, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div role="tablist" aria-label="Library view" className="flex items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cloud"}
            onClick={() => setTab("cloud")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === "cloud" ? "bg-navy text-white" : "border border-slate-300 bg-white text-navy hover:bg-slate-50"
            }`}
          >
            Cloud library ({counts.all})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "local"}
            onClick={() => setTab("local")}
            className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
              tab === "local" ? "bg-navy text-white" : "border border-slate-300 bg-white text-navy hover:bg-slate-50"
            }`}
          >
            Local drive sync
          </button>
        </div>

        {tab === "cloud" ? (
          <button
            type="button"
            onClick={() => setShowUploader((v) => !v)}
            className={buttonClass.primary}
          >
            {showUploader ? "Hide uploader" : "Upload media"}
          </button>
        ) : null}
      </div>

      {tab === "local" ? (
        localLocation ? (
          <LibraryView location={localLocation} />
        ) : (
          <Notice tone="info">
            No local sync folder is set yet. You can upload and post directly from your Cloud library in any browser, or
            optionally configure local folder sync in{" "}
            <Link href="/library/settings" className="font-semibold underline">
              Settings
            </Link>
            .
          </Notice>
        )
      ) : (
        <>
          {showUploader ? (
            <Panel title="Upload to cloud library">
              <UploadForm
                accounts={accounts}
                mediaFiles={sorted}
                onUploaded={(item) =>
                  setItems((current) => [item, ...current.filter((m) => m.mediaId !== item.mediaId)])
                }
              />
            </Panel>
          ) : null}

          {mediaUnavailableReason ? (
            <Notice tone="info">{mediaUnavailableReason}</Notice>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter media by type">
                  {(
                    [
                      ["all", `All (${counts.all})`],
                      ["image", `Images (${counts.image})`],
                      ["video", `Videos (${counts.video})`],
                      ["pdf", `PDFs (${counts.pdf})`],
                    ] as const
                  ).map(([value, labelText]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={kindFilter === value}
                      onClick={() => setKindFilter(value)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        kindFilter === value
                          ? "border-navy bg-navy text-white"
                          : "border-slate-300 bg-white text-navy hover:bg-slate-50"
                      }`}
                    >
                      {labelText}
                    </button>
                  ))}
                </div>

                <input
                  type="search"
                  aria-label="Search library files"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by filename..."
                  className={`${fieldClass} w-full sm:w-64`}
                />
              </div>

              {filtered.length === 0 ? (
                <Notice tone="info">
                  {counts.all === 0
                    ? "No files in your cloud library yet. Click Upload media above to add images, videos, or PDFs."
                    : "No files match your filter."}
                </Notice>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((item) => {
                    const k = kindOf(item);
                    const preview = mediaPreviewUrl(item.mediaId);
                    return (
                      <article
                        key={item.mediaId}
                        className="flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xs transition-shadow hover:shadow-md"
                      >
                        <div className="relative aspect-[4/3] w-full bg-slate-100">
                          {k === "image" ? (
                            <img
                              src={preview}
                              alt={item.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : k === "video" ? (
                            <video
                              src={preview}
                              controls
                              preload="metadata"
                              className="h-full w-full bg-black object-contain"
                            />
                          ) : (
                            <a
                              href={preview}
                              target="_blank"
                              rel="noreferrer"
                              className="flex h-full w-full flex-col items-center justify-center gap-1 text-navy hover:bg-slate-200/70"
                            >
                              <span className="rounded-lg bg-orange/15 px-3 py-1.5 text-sm font-bold text-orange">
                                PDF
                              </span>
                              <span className="text-xs font-semibold underline">Open preview</span>
                            </a>
                          )}
                          <span className="absolute left-2 top-2 rounded bg-navy/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            {k === "other" ? "File" : k}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-navy" title={item.name}>
                              {item.name}
                            </p>
                            <p className="mt-0.5 text-xs text-soft">
                              {bytesWords(item.bytes)} &middot; <Time value={item.createdAt} />
                            </p>
                          </div>

                          {k !== "other" ? (
                            <button
                              type="button"
                              onClick={() => setComposingItem(item)}
                              className={`${buttonClass.primary} w-full justify-center`}
                            >
                              Create post
                            </button>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {composingItem ? (
        <NewPostDialog
          accounts={accounts}
          mediaFiles={sorted}
          initialMedia={composingItem}
          onClose={() => setComposingItem(null)}
        />
      ) : null}
    </div>
  );
}
