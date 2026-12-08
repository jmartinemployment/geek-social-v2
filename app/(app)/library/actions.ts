"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { UnsavedMedia } from "@/lib/geekapi/runs/types";
import { LOGO_COLOURS, type MediaLibraryLocation } from "@/lib/geekapi/library-types";
import { folderProblem } from "@/lib/browser/library-rules";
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

/** Keeps the folder inside the library the person chose for their logos (Jeff, 8 Dec 2026: "Change how the logo folder is chosen"). */
export async function setLogosFolder(folder: unknown): Promise<ActionResult> {
  if (typeof folder !== "string") return { ok: false, error: "The app did not give a folder this site can keep." };
  const problem = folderProblem(folder);
  if (problem) return { ok: false, error: problem };
  const result = await act(async () => {
    await actionApi.setLogosFolder(folder);
    return `Your logos folder is ${folder}.`;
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

const logoChoiceShape = z.strictObject({
  colour: z.enum(LOGO_COLOURS),
  mediaId: z.uuid(),
  fileName: z.string().min(1).max(255),
  contentType: z.enum(["image/svg+xml", "image/png", "image/jpeg", "image/webp", "image/avif"]),
});

/**
 * Chooses a file just sent from the library's Logos folder as the white or black logo (plans/workflow-ready-to-test.md Step 2a,
 * Phase D). GeekAPI reads the file from the media server and checks it is the logo it is said to be before keeping the choice.
 */
export async function chooseLogo(choice: unknown): Promise<ActionResult> {
  const checked = logoChoiceShape.safeParse(choice);
  if (!checked.success) return { ok: false, error: "That is not a logo this site can choose: an SVG, PNG, JPEG, WebP or AVIF, white or black." };
  const { colour, ...file } = checked.data;
  const result = await act(async () => {
    await actionApi.chooseLogo(colour, file);
    return `Your ${colour} logo is ${file.fileName}.`;
  });
  if (result.ok) refresh();
  return result;
}
