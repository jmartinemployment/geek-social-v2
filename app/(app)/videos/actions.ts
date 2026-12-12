"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api-error";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import {
  VIDEO_CONTENT_ANGLES,
  type ToolsPagesResponse,
  type VideoContentAngle,
} from "@/lib/geekapi/video/types";

export interface CreateLongFormVideoInput {
  ragProjectId: string | null;
  sourcePageId: string;
  sourceUrl: string;
  sourceTitle: string;
  contentAngle: VideoContentAngle;
  autoGenerateStoryboard: boolean;
}

export type CreateLongFormVideoResult =
  | { ok: true; projectId: string; storyboardError?: string }
  | { ok: false; error: string };

export interface SearchToolsPagesInput {
  pathPrefix?: string;
  search?: string;
}

export type SearchToolsPagesResult =
  | { ok: true; response: ToolsPagesResponse }
  | { ok: false; error: string };

export async function createLongFormVideoAction(
  input: CreateLongFormVideoInput,
): Promise<CreateLongFormVideoResult> {
  const sourcePageId = input.sourcePageId.trim();
  const sourceUrl = input.sourceUrl.trim();
  const sourceTitle = input.sourceTitle.trim();

  if (!sourcePageId || !sourceUrl) {
    return { ok: false, error: "Choose a crawled page before creating a video project." };
  }
  if (!sourceTitle) {
    return { ok: false, error: "Enter a title for the video project." };
  }
  if (!VIDEO_CONTENT_ANGLES.includes(input.contentAngle)) {
    return { ok: false, error: "Choose a valid content angle for the video project." };
  }

  let projectId: string;
  try {
    const created = await actionApi.createVideoProject({
      sourceType: "site_page",
      ragProjectId: input.ragProjectId?.trim() || null,
      sourcePageId,
      sourceUrl,
      sourceTitle,
      contentAngle: input.contentAngle,
    });
    projectId = created.id;
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    throw err;
  }

  let storyboardError: string | undefined;
  if (input.autoGenerateStoryboard) {
    try {
      await actionApi.generateVideoStoryboard(projectId);
    } catch (err) {
      if (err instanceof ApiError) {
        storyboardError = err.message;
      } else {
        throw err;
      }
    }
  }

  revalidatePath("/videos");
  return storyboardError ? { ok: true, projectId, storyboardError } : { ok: true, projectId };
}

export async function deleteVideoProjectAction(projectId: string): Promise<ActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project to delete." };
  }
  const result = await act(async () => {
    await actionApi.deleteVideoProject(trimmed);
    return "Video project deleted.";
  });
  if (result.ok) revalidatePath("/videos");
  return result;
}

export async function searchToolsPagesAction(
  input: SearchToolsPagesInput,
): Promise<SearchToolsPagesResult> {
  const pathPrefix = input.pathPrefix?.trim() || "/tools/";
  const search = input.search?.trim() || undefined;
  try {
    const response = await actionApi.videoToolsPages({
      pathPrefix,
      ...(search ? { search } : {}),
    });
    return { ok: true, response };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    throw err;
  }
}
