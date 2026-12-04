import "server-only";
import { readAccepted, readAnswer } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type {
  AgentRun,
  AgentRunDraft,
  AgentRunStep,
  ArticleView,
  Cta,
  ProjectBriefView,
  CtaInput,
  DraftEdit,
  MediaView,
  UnsavedMediaView,
  RagPage,
  RagProject,
  StartRequest,
} from "@/lib/geekapi/runs/types";
import type { TicketRequest } from "@/lib/upload/ticket";

/**
 * GeekAPI's api/geek-content-creator routes: Content Creator's multi-agent runs, the drafts they write, the CTA library, RAG
 * projects and media. Each method is one call, resolving to what the route promises or throwing the ApiError that says why
 * not. The workspace is never sent: GeekAPI finds it from the token's subject.
 */
export function runsApi(send: Send) {
  const json = (body: unknown, method = "POST"): RequestInit => ({
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  const id = (value: string) => encodeURIComponent(value);
  const base = "/api/geek-content-creator";

  return {
    runs: async (limit = 200) => readAnswer<AgentRun[]>(await send(`${base}/agent-runs?limit=${limit}`)),
    run: async (runId: string) => readAnswer<AgentRun>(await send(`${base}/agent-runs/${id(runId)}`)),
    startRun: async (request: StartRequest) => readAnswer<AgentRun>(await send(`${base}/agent-runs`, json(request))),
    steps: async (runId: string, after: number | null) =>
      readAnswer<AgentRunStep[]>(
        await send(`${base}/agent-runs/${id(runId)}/steps?limit=200${after === null ? "" : `&after=${after}`}`),
      ),
    article: async (runId: string) => readAnswer<ArticleView>(await send(`${base}/agent-runs/${id(runId)}/article`)),

    drafts: async (limit = 200) => readAnswer<AgentRunDraft[]>(await send(`${base}/drafts?limit=${limit}`)),
    draft: async (draftId: string) => readAnswer<AgentRunDraft>(await send(`${base}/drafts/${id(draftId)}`)),
    /** A post already scheduled from the draft keeps the copy it was scheduled with. */
    editDraft: async (draftId: string, edit: DraftEdit) =>
      readAnswer<AgentRunDraft>(await send(`${base}/drafts/${id(draftId)}`, json(edit, "PATCH"))),
    /** Refused (409) while a post from the draft is scheduled or being sent. */
    deleteDraft: async (draftId: string) => readAccepted(await send(`${base}/drafts/${id(draftId)}`, { method: "DELETE" })),
    /** The PDF as GeekAPI made it. The caller streams the response on; a refusal throws. */
    carouselPdf: async (draftId: string) => {
      const response = await send(`${base}/drafts/${id(draftId)}/carousel.pdf`);
      if (!response.ok) await readAnswer(response);
      return response;
    },

    ctas: async () => readAnswer<Cta[]>(await send(`${base}/ctas?limit=200`)),
    createCta: async (input: CtaInput) => readAnswer<Cta>(await send(`${base}/ctas`, json(input))),
    updateCta: async (ctaId: string, input: CtaInput) => readAnswer<Cta>(await send(`${base}/ctas/${id(ctaId)}`, json(input, "PUT"))),
    deleteCta: async (ctaId: string) => readAccepted(await send(`${base}/ctas/${id(ctaId)}`, { method: "DELETE" })),

    media: async () => readAnswer<MediaView>(await send(`${base}/media`)),
    /** An upload ticket for one file, as GeekAPI answers it; the caller reads it with readTicket before using any of it. */
    uploadTicket: async (request: TicketRequest) => readAnswer<unknown>(await send(`${base}/media/upload-tokens`, json(request))),
    /**
     * Refused (409) while an unfinished run, a draft not yet published, or a post not yet sent uses the file, and while the file is
     * not yet in the Media Library.
     */
    deleteMedia: async (mediaId: string) => readAccepted(await send(`${base}/media/${id(mediaId)}`, { method: "DELETE" })),
    /** Every stored file not yet in the Media Library, with the address the app fetches it from. */
    unsavedMedia: async () => readAnswer<UnsavedMediaView>(await send(`${base}/media/unsaved`)),
    /** The app saved the file into the Media Library under `libraryName`. The same name again is accepted; another is refused (409). */
    markMediaSaved: async (mediaId: string, libraryName: string) =>
      readAccepted(await send(`${base}/media/${id(mediaId)}/saved`, json({ libraryName }))),

    ragProjects: async () => (await readAnswer<{ projects: RagProject[] }>(await send(`${base}/rag-projects`))).projects,
    /** The project and its Content Creator brief, read-only; not_found (404) for a project that is not the person's. */
    ragProject: async (projectId: string) => readAnswer<ProjectBriefView>(await send(`${base}/rag-projects/${id(projectId)}`)),
    ragPages: async (projectId: string) =>
      (await readAnswer<{ pages: RagPage[] }>(await send(`${base}/rag-projects/${id(projectId)}/pages`))).pages,
  };
}
