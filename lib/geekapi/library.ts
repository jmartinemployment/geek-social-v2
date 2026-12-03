import "server-only";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import { renderApi } from "@/lib/geekapi/server";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

/** The workspace's Media Library while a page renders, or null when none is set; any other refusal is returned for the page to say. */
export async function readLibraryWhileRendering(): Promise<Outcome<MediaLibraryLocation | null>> {
  try {
    return { ok: true, value: await renderApi.mediaLibrary() };
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") return { ok: true, value: null };
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}
