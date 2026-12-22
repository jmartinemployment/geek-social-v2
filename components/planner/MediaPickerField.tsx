"use client";

import { useMemo, useRef, useState } from "react";
import { askUploadTicket } from "@/app/(app)/uploads/actions";
import { useToast } from "@/components/Toaster";
import { Notice, fieldClass, labelClass } from "@/components/ui";
import type { MediaItem } from "@/lib/geekapi/runs/types";

export interface MediaPickerFieldProps {
  kind: "image" | "video";
  allMedia: MediaItem[];
  onMediaAdded: (item: MediaItem) => void;
  value: string;
  onChange: (mediaId: string) => void;
  disabled?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onError?: (message: string) => void;
}

/**
 * Reusable searchable media picker with a universal browser file upload button
 * (works in Chrome, Safari, Firefox, and Edge via standard file input + signed upload ticket).
 */
export function MediaPickerField({
  kind,
  allMedia,
  onMediaAdded,
  value,
  onChange,
  disabled = false,
  refreshing = false,
  onRefresh,
  onError,
}: MediaPickerFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"source" | "all">("source");
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);

  const prefix = kind === "image" ? "image/" : "video/";
  const accept =
    kind === "image" ? "image/png,image/jpeg,image/webp,image/avif,image/gif" : "video/*";

  const matchingKind = useMemo(
    () =>
      [...allMedia]
        .filter((file) => file.contentType.toLowerCase().startsWith(prefix))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [allMedia, prefix],
  );

  const sourceCount = useMemo(
    () => matchingKind.filter((file) => file.kind === "source").length,
    [matchingKind],
  );

  const effectiveFilter = sourceFilter === "source" && sourceCount === 0 ? "all" : sourceFilter;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return matchingKind.filter((file) => {
      if (effectiveFilter === "source" && file.kind !== "source" && file.mediaId !== value) return false;
      if (query && !file.name.toLowerCase().includes(query) && file.mediaId !== value) return false;
      return true;
    });
  }, [matchingKind, effectiveFilter, search, value]);

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    const contentType = file.type || (kind === "image" ? "image/jpeg" : "video/mp4");
    if (!contentType.toLowerCase().startsWith(prefix)) {
      onError?.(`Choose a ${kind} file.`);
      return;
    }

    setUploading(true);
    setUploadPercent(0);
    try {
      const reading = await askUploadTicket({
        fileName: file.name,
        contentType,
        bytes: file.size,
      });
      if (!reading.ok) {
        onError?.(reading.error);
        return;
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

      const uploaded: MediaItem = {
        mediaId,
        kind: "source",
        contentType,
        bytes: file.size,
        name: file.name,
        createdAt: new Date().toISOString(),
      };
      onMediaAdded(uploaded);
      onChange(mediaId);
      toast.success(`Uploaded "${file.name}" and selected it.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : String(err));
    } finally {
      if (inputRef.current) inputRef.current.value = "";
      setUploading(false);
      setUploadPercent(null);
    }
  };

  const busy = disabled || uploading;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="new-post-media" className={labelClass}>
          {kind === "image" ? "Image file" : "Video file"}{" "}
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
            id="new-post-media-upload"
            type="file"
            accept={accept}
            disabled={busy}
            className="sr-only"
            onChange={(e) => void handleFilePicked(e.target.files?.[0] ?? null)}
          />
          <label
            htmlFor="new-post-media-upload"
            className={`cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:border-navy hover:bg-slate-50 ${
              busy ? "pointer-events-none opacity-50" : ""
            }`}
          >
            {uploading
              ? uploadPercent !== null
                ? `Uploading ${uploadPercent}%`
                : "Uploading..."
              : kind === "image"
                ? "Upload image"
                : "Upload video"}
          </label>
        </div>
      </div>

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
              className={`${fieldClass} min-w-[160px] flex-1`}
            />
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
          <select
            id="new-post-media"
            value={value}
            disabled={busy}
            onChange={(e) => onChange(e.target.value)}
            className={fieldClass}
          >
            <option value="">
              {filtered.length === 0
                ? "No files match your filter"
                : `Choose a file (${filtered.length} shown, newest first)`}
            </option>
            {filtered.slice(0, 100).map((file) => (
              <option key={file.mediaId} value={file.mediaId}>
                {file.name} ({file.createdAt.slice(0, 10)})
              </option>
            ))}
          </select>
          {filtered.length > 100 ? (
            <p className="text-xs text-soft">
              Showing the newest 100 of {filtered.length} files. Type in the filter box above to narrow down.
            </p>
          ) : null}
        </div>
      ) : (
        <Notice tone="info">
          No matching {kind} is on the Media Server yet. Click Upload above to add one right now.
        </Notice>
      )}
    </div>
  );
}
