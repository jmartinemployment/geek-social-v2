import type { Outcome } from "@/lib/api-error";
import type { LibraryLocation, MediaLibrary } from "@/lib/browser/app-bridge";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";
import type { UnsavedMedia } from "@/lib/geekapi/runs/types";
import { MEDIA_TYPES, type MediaType } from "@/lib/upload/ticket";

export interface SavePassParts {
  library: Pick<MediaLibrary, "check" | "save">;
  readLocation: () => Promise<Outcome<MediaLibraryLocation | null>>;
  readUnsaved: () => Promise<Outcome<UnsavedMedia[]>>;
  markSaved: (mediaId: string, libraryName: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** What one pass did: how many files reached the library, why it stopped early if it did, and each file it could not save. */
export interface SavePassReport {
  saved: number;
  stopped: string | null;
  problems: string[];
}

const isMediaType = (value: string): value is MediaType => (MEDIA_TYPES as readonly string[]).includes(value);

/**
 * Saves every stored file not yet in the Media Library into it, one at a time, and tells GeekAPI each one's name. Nothing is
 * deleted or replaced: the app writes each file whole under a name not already taken. A file the app already saved (GeekAPI could
 * not be told last time) is answered by the app with the name it saved it under, and is not written again. With no library set, or
 * the library not on this computer, nothing is done and the library's page says why. A file that cannot be saved is reported and
 * the next is tried.
 */
export async function savePass(parts: SavePassParts): Promise<SavePassReport> {
  const report: SavePassReport = { saved: 0, stopped: null, problems: [] };

  const located = await parts.readLocation();
  if (!located.ok) return { ...report, stopped: `Your Media Library could not be read: ${located.error.message}` };
  if (located.value === null) return report;
  const location: LibraryLocation = { location: located.value.location, volumeId: located.value.volumeId };

  const state = await parts.library.check(location);
  if (state.kind === "missing") return report;

  const unsaved = await parts.readUnsaved();
  if (!unsaved.ok) return { ...report, stopped: `The files waiting for your Media Library could not be read: ${unsaved.error.message}` };

  for (const item of unsaved.value) {
    if (!isMediaType(item.contentType)) {
      report.problems.push(`"${item.name}" is a ${item.contentType} file, which the Media Library does not keep.`);
      continue;
    }
    const answer = await parts.library.save(location, {
      mediaId: item.mediaId,
      fetchUrl: item.fetchUrl,
      folder: item.folder,
      name: item.name,
      contentType: item.contentType,
    });
    if (answer.kind === "missing") return { ...report, stopped: answer.why };
    if (answer.kind === "failed") {
      report.problems.push(`"${item.name}" could not be saved to your Media Library: ${answer.why}`);
      continue;
    }

    const told = await parts.markSaved(item.mediaId, answer.libraryName);
    if (!told.ok) {
      report.problems.push(`"${item.name}" is in your Media Library as ${answer.libraryName}, but GeekAPI could not be told: ${told.error}`);
      continue;
    }
    report.saved += 1;
  }
  return report;
}
