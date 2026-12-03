"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { UnsavedMedia } from "@/lib/geekapi/runs/types";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";
import { libraryNameShape } from "@/lib/upload/ticket";

const locationShape = z.strictObject({ location: z.string().min(1).max(1024), volumeId: z.string().min(1).max(64) });

/** Sets the workspace's Media Library to the folder the person chose in the app's own folder window. */
export async function setLibraryLocation(request: unknown): Promise<ActionResult> {
  const checked = locationShape.safeParse(request);
  if (!checked.success) return { ok: false, error: "The app did not give a folder and a drive this site can keep." };
  const result = await act(async () => {
    await actionApi.setMediaLibrary(checked.data.location, checked.data.volumeId);
    return "Your Media Library is set.";
  });
  if (result.ok) refresh();
  return result;
}

/** The workspace's Media Library, or null when none is set yet. Any other refusal is said. */
export async function readLibraryLocation(): Promise<Outcome<MediaLibraryLocation | null>> {
  try {
    return { ok: true, value: await actionApi.mediaLibrary() };
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") return { ok: true, value: null };
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}

/** Every stored file not yet in the Media Library, each with the address the app fetches it from for the next hour. */
export async function readUnsavedMedia(): Promise<Outcome<UnsavedMedia[]>> {
  try {
    return { ok: true, value: (await actionApi.unsavedMedia()).media };
  } catch (err) {
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}

/** Tells GeekAPI the app saved the file into the Media Library under `libraryName`. */
export async function markMediaSaved(mediaId: unknown, libraryName: unknown): Promise<ActionResult> {
  const id = z.uuid().safeParse(mediaId);
  const name = libraryNameShape.safeParse(libraryName);
  if (!id.success || !name.success) return { ok: false, error: "That is not a file and a name in the Media Library." };
  return act(async () => {
    await actionApi.markMediaSaved(id.data, name.data);
  });
}
