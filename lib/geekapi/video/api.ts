import "server-only";
import { z } from "zod";
import type { Send } from "@/lib/api-client";
import { readChecked } from "@/lib/api-error";
import {
  generatedSceneVisualSchema,
  generatedThumbnailSchema,
  plannedShortsResultSchema,
  renderJobSchema,
  tenantBrandSchema,
  toolsPagesResponseSchema,
  videoDraftSchema,
  videoLiveTicketSchema,
  videoMediaFetchUrlSchema,
  videoProjectSchema,
  videoShortSchema,
  videoStoryboardSchema,
  type CreateShortDraftsInput,
  type CreateVideoProjectInput,
  type CreateYouTubeDraftInput,
  type GenerateSceneVisualInput,
  type GenerateThumbnailInput,
  type ListToolsPagesInput,
  type PlanVideoShortsInput,
  type RenderLongFormVideoInput,
  type RenderVideoShortInput,
  type UpdateVideoProjectInput,
  type UpdateVideoShortInput,
  type UpsertTenantBrandInput,
  type UpsertVideoStoryboardInput,
  type VideoProjectStatus,
} from "@/lib/geekapi/video/types";

/**
 * GeekAPI's `/api/geek-video/*` routes: workspace Video Brand Kit, crawled `/tools/` pages,
 * video projects, grounded storyboards with save-time guardrails and optimistic concurrency,
 * render jobs, shorts, YouTube/short drafts, and single-use VideoHub tickets.
 */
export function videoApi(send: Send) {
  const json = (body: unknown, method = "POST"): RequestInit => ({
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  const id = (value: string) => encodeURIComponent(value);
  const base = "/api/geek-video";

  return {
    videoBrand: async () =>
      readChecked(await send(`${base}/brand`), tenantBrandSchema, "your video brand kit"),
    updateVideoBrand: async (input: UpsertTenantBrandInput) =>
      readChecked(await send(`${base}/brand`, json(input, "PUT")), tenantBrandSchema, "your updated video brand kit"),

    videoToolsPages: async (input: ListToolsPagesInput = {}) => {
      const qs = new URLSearchParams();
      if (input.pathPrefix !== undefined) qs.set("pathPrefix", input.pathPrefix);
      if (input.ragProjectId) qs.set("ragProjectId", input.ragProjectId);
      if (input.search) qs.set("search", input.search);
      const query = qs.toString();
      return readChecked(
        await send(query ? `${base}/tools-pages?${query}` : `${base}/tools-pages`),
        toolsPagesResponseSchema,
        "your crawled tool pages",
      );
    },

    videoProjects: async (status?: VideoProjectStatus) => {
      const query = status ? `?status=${encodeURIComponent(status)}` : "";
      return readChecked(await send(`${base}/projects${query}`), z.array(videoProjectSchema), "your video projects");
    },
    createVideoProject: async (input: CreateVideoProjectInput) =>
      readChecked(await send(`${base}/projects`, json(input)), videoProjectSchema, "the new video project"),
    videoProject: async (projectId: string) =>
      readChecked(await send(`${base}/projects/${id(projectId)}`), videoProjectSchema, "the video project"),
    updateVideoProject: async (projectId: string, input: UpdateVideoProjectInput) =>
      readChecked(await send(`${base}/projects/${id(projectId)}`, json(input, "PATCH")), videoProjectSchema, "the updated video project"),
    deleteVideoProject: async (projectId: string) =>
      readChecked(await send(`${base}/projects/${id(projectId)}`, { method: "DELETE" }), z.boolean(), "the deleted video project"),

    videoStoryboard: async (projectId: string) =>
      readChecked(await send(`${base}/projects/${id(projectId)}/storyboard`), videoStoryboardSchema, "the video storyboard"),
    saveVideoStoryboard: async (projectId: string, input: UpsertVideoStoryboardInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/storyboard`, json(input, "PATCH")),
        videoStoryboardSchema,
        "the saved storyboard",
      ),
    generateVideoStoryboard: async (projectId: string) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/storyboard/generate`, json({})),
        videoStoryboardSchema,
        "the generated storyboard",
      ),
    generateSceneVisual: async (
      projectId: string,
      sceneId: string,
      input?: GenerateSceneVisualInput,
    ) =>
      readChecked(
        await send(
          `${base}/projects/${id(projectId)}/scenes/${id(sceneId)}/generate-visual`,
          json(input ?? {}),
        ),
        generatedSceneVisualSchema,
        "the generated scene visual",
      ),
    generateThumbnail: async (projectId: string, input?: GenerateThumbnailInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/thumbnail/generate`, json(input ?? {})),
        generatedThumbnailSchema,
        "the generated thumbnail",
      ),

    renderLongFormVideo: async (projectId: string, input?: RenderLongFormVideoInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/render`, json(input ?? {})),
        renderJobSchema,
        "the queued long-form render",
      ),
    reExportVideoProject: async (projectId: string) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/re-export`, json({})),
        renderJobSchema,
        "the queued re-export job",
      ),
    videoProjectJobs: async (projectId: string) =>
      readChecked(await send(`${base}/projects/${id(projectId)}/jobs`), z.array(renderJobSchema), "the project's render jobs"),
    videoRenderJob: async (jobId: string) =>
      readChecked(await send(`${base}/jobs/${id(jobId)}`), renderJobSchema, "the render job"),
    cancelVideoRenderJob: async (jobId: string) =>
      readChecked(await send(`${base}/jobs/${id(jobId)}/cancel`, json({})), renderJobSchema, "the cancelled render job"),

    videoShorts: async (projectId: string) =>
      readChecked(await send(`${base}/projects/${id(projectId)}/shorts`), z.array(videoShortSchema), "the project's shorts"),
    planVideoShorts: async (projectId: string, input?: PlanVideoShortsInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/shorts/plan`, json(input ?? {})),
        plannedShortsResultSchema,
        "the planned shorts",
      ),
    updateVideoShort: async (projectId: string, shortId: string, input: UpdateVideoShortInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/shorts/${id(shortId)}`, json(input, "PATCH")),
        videoShortSchema,
        "the updated short",
      ),
    deleteVideoShort: async (projectId: string, shortId: string) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/shorts/${id(shortId)}`, { method: "DELETE" }),
        z.boolean(),
        "the deleted short",
      ),
    renderVideoShort: async (projectId: string, shortId: string, input?: RenderVideoShortInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/shorts/${id(shortId)}/render`, json(input ?? {})),
        renderJobSchema,
        "the queued short render",
      ),

    createYouTubeDraft: async (projectId: string, input: CreateYouTubeDraftInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/youtube-draft`, json(input)),
        videoDraftSchema,
        "the YouTube draft",
      ),
    createShortDrafts: async (projectId: string, shortId: string, input?: CreateShortDraftsInput) =>
      readChecked(
        await send(`${base}/projects/${id(projectId)}/shorts/${id(shortId)}/drafts`, json(input ?? {})),
        z.array(videoDraftSchema),
        "the short drafts",
      ),

    videoLiveTicket: async () =>
      readChecked(await send(`${base}/live/ticket`, json({})), videoLiveTicketSchema, "the video live ticket"),
    videoMediaUrl: async (mediaId: string) =>
      readChecked(
        await send(`${base}/media/${id(mediaId)}/url`),
        videoMediaFetchUrlSchema,
        "the video media address",
      ),
  };
}
