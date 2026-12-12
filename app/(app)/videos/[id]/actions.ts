"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api-error";
import { actionApi } from "@/lib/geekapi/server";
import type {
  CreateYouTubeDraftInput,
  RenderJob,
  UpsertVideoStoryboardInput,
  VideoDraft,
  VideoStoryboard,
} from "@/lib/geekapi/video/types";

export type GenerateStoryboardActionResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; error: string; code?: string | null; status?: number };

export type SaveStoryboardActionResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; conflict: boolean; error: string; code?: string | null; status?: number };

export type ReloadStoryboardActionResult =
  | { ok: true; storyboard: VideoStoryboard }
  | { ok: false; error: string; code?: string | null; status?: number };

export type RenderJobActionResult =
  | { ok: true; job: RenderJob }
  | { ok: false; error: string; code?: string | null; status?: number };

export type CreateYouTubeDraftActionResult =
  | { ok: true; draft: VideoDraft }
  | { ok: false; error: string; code?: string | null; status?: number };

export async function generateStoryboardAction(
  projectId: string,
): Promise<GenerateStoryboardActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project before generating a storyboard." };
  }

  try {
    const storyboard = await actionApi.generateVideoStoryboard(trimmed);
    revalidatePath(`/videos/${trimmed}`);
    revalidatePath("/videos");
    return { ok: true, storyboard };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code ?? (err.status === 429 ? "rate_limited" : null),
        status: err.status,
      };
    }
    throw err;
  }
}

export async function saveStoryboardAction(
  projectId: string,
  payload: UpsertVideoStoryboardInput,
): Promise<SaveStoryboardActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return {
      ok: false,
      conflict: false,
      error: "Choose a video project before saving a storyboard.",
    };
  }
  if (!payload.title.trim()) {
    return {
      ok: false,
      conflict: false,
      error: "Enter a YouTube title before saving the storyboard.",
    };
  }

  try {
    const storyboard = await actionApi.saveVideoStoryboard(trimmed, payload);
    revalidatePath(`/videos/${trimmed}`);
    revalidatePath("/videos");
    return { ok: true, storyboard };
  } catch (err) {
    if (err instanceof ApiError) {
      const conflict = err.status === 409 || err.code === "conflict";
      return {
        ok: false,
        conflict,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}

export async function reloadStoryboardAction(
  projectId: string,
): Promise<ReloadStoryboardActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project before reloading its storyboard." };
  }

  try {
    const storyboard = await actionApi.videoStoryboard(trimmed);
    return { ok: true, storyboard };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}

export async function renderLongFormAction(
  projectId: string,
  scenePadMs?: number,
): Promise<RenderJobActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project before starting a render." };
  }

  try {
    const job = await actionApi.renderLongFormVideo(
      trimmed,
      scenePadMs !== undefined ? { scenePadMs } : {},
    );
    revalidatePath(`/videos/${trimmed}`);
    revalidatePath("/videos");
    return { ok: true, job };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}

export async function reExportVideoAction(
  projectId: string,
): Promise<RenderJobActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project before queueing a re-export." };
  }

  try {
    const job = await actionApi.reExportVideoProject(trimmed);
    revalidatePath(`/videos/${trimmed}`);
    revalidatePath("/videos");
    return { ok: true, job };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}

export async function cancelRenderJobAction(
  projectId: string,
  jobId: string,
): Promise<RenderJobActionResult> {
  const trimmedProjectId = projectId.trim();
  const trimmedJobId = jobId.trim();
  if (!trimmedProjectId || !trimmedJobId) {
    return { ok: false, error: "A project ID and render job ID are required to cancel." };
  }

  try {
    const job = await actionApi.cancelVideoRenderJob(trimmedJobId);
    revalidatePath(`/videos/${trimmedProjectId}`);
    revalidatePath("/videos");
    return { ok: true, job };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}

export async function createYouTubeDraftAction(
  projectId: string,
  input: CreateYouTubeDraftInput,
): Promise<CreateYouTubeDraftActionResult> {
  const trimmed = projectId.trim();
  if (!trimmed) {
    return { ok: false, error: "Choose a video project before creating a YouTube draft." };
  }

  try {
    const draft = await actionApi.createYouTubeDraft(trimmed, input);
    revalidatePath(`/videos/${trimmed}`);
    revalidatePath("/videos");
    revalidatePath("/planner");
    return { ok: true, draft };
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        ok: false,
        error: err.message,
        code: err.code,
        status: err.status,
      };
    }
    throw err;
  }
}
