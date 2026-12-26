import "server-only";
import { z } from "zod";
import { readAccepted, readAnswer, readChecked } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type { ApprovalEvent, DraftComment } from "@/lib/geekapi/review-types";
import type {
  AgentRun,
  AgentRunDraft,
  AgentRunStep,
  ArticleView,
  CarouselEditRequest,
  CarouselEditView,
  Cta,
  DailyPlanTime,
  ProjectBriefView,
  CtaInput,
  CreateDraftRequest,
  DraftEdit,
  DraftWords,
  MediaView,
  StagedMediaView,
  UnsavedMediaView,
  RagPage,
  RagProject,
  SitePageList,
  StartRequest,
} from "@/lib/geekapi/runs/types";
import type { TicketRequest } from "@/lib/upload/ticket";

/**
 * A run as GeekAPI answers it. Its stored outputs are the agents' and are read in place (outputs.ts); `pieces` is read there too
 * (run-pieces.ts), but it must be in the answer: null is a run made before the choice existed, so a GeekAPI that does not send it at
 * all is refused here, never read as an old run.
 */
export const agentRunSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  method: z.string().min(1),
  sourceType: z.string().min(1),
  ragProjectId: z.string().nullable(),
  ragAngle: z.string().nullable(),
  ragPageId: z.string().nullable(),
  sourceMediaId: z.string().nullable(),
  sourceText: z.string().nullable(),
  sourceTitle: z.string().nullable(),
  status: z.string().min(1),
  currentStep: z.string().min(1),
  contentBrief: z.unknown(),
  editorialOutputs: z.unknown(),
  videoOutputs: z.unknown(),
  qaReport: z.unknown(),
  pieces: z.record(z.string(), z.unknown()).nullable(),
  derivedMediaIds: z.array(z.string()),
  failureStep: z.string().nullable(),
  errorMessage: z.string().nullable(),
  workerLockId: z.string().nullable(),
  lockedUntil: z.string().nullable(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  completedAt: z.string().nullable(),
}) satisfies z.ZodType<AgentRun>;

/**
 * A draft as GeekAPI answers it, its link with it: a GeekAPI that does not send `linkUrl` is refused, never read as "no link". Its review
 * state, its day and its kind may be absent, from a GeekAPI before approvals and the daily posts; a day that is sent must be a date.
 */
export const draftSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  runId: z.string().nullable(),
  method: z.string().min(1),
  platform: z.string().min(1),
  postType: z.string().min(1),
  title: z.string().nullable(),
  bodyText: z.string(),
  mediaId: z.string().nullable(),
  carouselSlides: z.unknown(),
  slideMediaIds: z.array(z.string()).nullable().optional(),
  hashtags: z.unknown(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  linkUrl: z.string().nullable(),
  reviewState: z.string().min(1).optional(),
  reviewedAt: z.string().min(1).nullish(),
  plannedFor: z.iso.date().nullish(),
  postKind: z.string().min(1).nullish(),
  campaign: z.string().min(1).nullish(),
  variant: z.string().min(1).nullish(),
  // A starburst Jeff cleared is empty words, not a missing one.
  callout: z.string().nullish(),
  tool: z.string().min(1).nullish(),
  useCase: z.string().min(1).nullish(),
  plannedAt: z.string().min(1).nullish(),
  publishState: z.string().min(1).nullish(),
  publishAt: z.string().min(1).nullish(),
  postId: z.string().min(1).nullish(),
  publishNote: z.string().min(1).nullish(),
  // Absent from a GeekAPI before editing (read as the title); its name may still change there, so nothing about it is required.
  headline: z.string().nullish(),
  validationReport: z.unknown().optional(),
  validationContentHash: z.string().nullish(),
  carouselSpecJson: z.unknown().optional(),
  renderPreflightJson: z.unknown().optional(),
  sourceVideoProjectId: z.string().min(1).nullish(),
  awaitingYouTubeUrl: z.boolean().optional(),
}) satisfies z.ZodType<AgentRunDraft>;

/** A daily plan as far as this app reads it: the hour its drafts publish at, in its time zone. */
export const dailyPlanSchema = z.object({
  hour: z.number().int().min(0).max(23),
  timeZone: z.string().min(1),
}) satisfies z.ZodType<DailyPlanTime>;

/**
 * A project's long-form page as GeekAPI answers it, with its address or why it has none. Both must be in the answer and exactly one of
 * them set: a page with neither (or both) is refused, never read as a page with no link.
 */
export const ragPageSchema = z
  .object({
    id: z.string().min(1),
    type: z.string().min(1),
    name: z.string(),
    writtenAt: z.string().min(1),
    address: z.string().min(1).nullable(),
    noAddress: z.string().min(1).nullable(),
    crawledAt: z.string().min(1).nullish(),
  })
  .refine((page) => (page.address === null) !== (page.noAddress === null), {
    message: "a page has either its address or the reason it has none",
  }) satisfies z.ZodType<RagPage>;

const ragPagesSchema = z.object({ pages: z.array(ragPageSchema) });

const sitePagesSchema = z.object({
  runId: z.string().min(1),
  crawledAt: z.string().min(1).nullable(),
  pages: z.array(z.object({ pageId: z.string().min(1), title: z.string().min(1), url: z.url(), section: z.string().min(1) })),
}) satisfies z.ZodType<SitePageList>;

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
    runs: async (limit = 200) => readChecked(await send(`${base}/agent-runs?limit=${limit}`), z.array(agentRunSchema), "your runs"),
    run: async (runId: string) => readChecked(await send(`${base}/agent-runs/${id(runId)}`), agentRunSchema, "the run"),
    startRun: async (request: StartRequest) => readChecked(await send(`${base}/agent-runs`, json(request)), agentRunSchema, "the new run"),
    steps: async (runId: string, after: number | null) =>
      readAnswer<AgentRunStep[]>(
        await send(`${base}/agent-runs/${id(runId)}/steps?limit=200${after === null ? "" : `&after=${after}`}`),
      ),
    article: async (runId: string) => readAnswer<ArticleView>(await send(`${base}/agent-runs/${id(runId)}/article`)),

    drafts: async (limit = 200) => readChecked(await send(`${base}/drafts?limit=${limit}`), z.array(draftSchema), "your drafts"),
    draft: async (draftId: string) => readChecked(await send(`${base}/drafts/${id(draftId)}`), draftSchema, "the draft"),
    /** Creates a manually authored standalone draft outside an AI run, validated by UnifiedCopyGuardrail and stored approved. */
    createDraft: async (request: CreateDraftRequest) =>
      readChecked(await send(`${base}/drafts`, json(request)), draftSchema, "the new draft"),
    /** A post already scheduled from the draft keeps the copy it was scheduled with. A graphic's or an ad's words are refused. */
    editDraft: async (draftId: string, edit: DraftEdit) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}`, json(edit, "PATCH")), draftSchema, "the edited draft"),
    /** Refused (409) while a post from the draft is scheduled or being sent. */
    deleteDraft: async (draftId: string) => readAccepted(await send(`${base}/drafts/${id(draftId)}`, { method: "DELETE" })),
    /**
     * Approves a draft waiting for approval, and answers it approved and as its scheduling left it: approving a daily or campaign draft
     * schedules it on its account for its time, or leaves it waiting for its account, or missed when its time has passed. Refused (409, in GeekAPI's
     * words) while the draft is being rewritten or once it is stopped, and not_found (404) for a draft that is not the person's.
     */
    approveDraft: async (draftId: string) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}/approve`, { method: "POST" }), draftSchema, "the approved draft"),
    submitDraftForReview: async (draftId: string) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}/submit-for-review`, { method: "POST" }), draftSchema, "the draft submitted for review"),
    requestDraftChanges: async (draftId: string, comment: string) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}/request-changes`, json({ comment })), draftSchema, "the draft with requested changes"),
    reviewApproveDraft: async (draftId: string) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}/review-approve`, { method: "POST" }), draftSchema, "the approved draft"),
    draftApprovalEvents: async (draftId: string) =>
      readAnswer<ApprovalEvent[]>(await send(`${base}/drafts/${id(draftId)}/approval-events`)),
    draftComments: async (draftId: string) =>
      readAnswer<DraftComment[]>(await send(`${base}/drafts/${id(draftId)}/comments`)),
    addDraftComment: async (draftId: string, body: string) =>
      readAnswer<DraftComment>(await send(`${base}/drafts/${id(draftId)}/comments`, json({ body }))),
    resolveDraftComment: async (draftId: string, commentId: string, resolved: boolean) =>
      readAnswer<DraftComment>(await send(`${base}/drafts/${id(draftId)}/comments/${id(commentId)}`, json({ resolved }, "PUT"))),
    /**
     * Approves every daily and campaign draft waiting for approval and planned for a day from `from` to `to` ("YYYY-MM-DD", both
     * included, at most 31 days), and answers the drafts approved, each as its scheduling left it. A draft in any other state is left as
     * it is.
     */
    approveDays: async (from: string, to: string) =>
      readChecked(await send(`${base}/drafts/approve-range`, json({ from, to })), z.array(draftSchema), "the approved drafts"),
    /**
     * Moves a daily or campaign draft to another time: `plannedAt` is the new instant, as ISO 8601. Answers the draft as it then stands,
     * its day, its time and, once approved, its publishing moved with it. Refused in GeekAPI's words (409 or 400) when it cannot move,
     * such as a time already past or a post already being sent.
     */
    rescheduleDraft: async (draftId: string, plannedAt: string) =>
      readChecked(await send(`${base}/drafts/${id(draftId)}/reschedule`, json({ plannedAt })), draftSchema, "the moved draft"),
    /**
     * Changes a daily or campaign draft's words: its caption, the headline on its picture, the words on its starburst, each one not sent
     * left as it is. Changing the picture's words draws it again, and the draft is answered with its new file. An approved draft stays
     * approved and scheduled, and its scheduled post takes the new words. Refused in GeekAPI's words (400, 409 or 502) when the words
     * break a copy rule or the draft cannot change. Not the PATCH editDraft, which a run's draft uses.
     */
    editDraftWords: async (draftId: string, words: DraftWords) => {
      const body: DraftWords = {};
      if (words.bodyText !== undefined) body.bodyText = words.bodyText;
      if (words.headline !== undefined) body.headline = words.headline;
      if (words.callout !== undefined) body.callout = words.callout;
      return readChecked(await send(`${base}/drafts/${id(draftId)}/edit`, json(body)), draftSchema, "the edited draft");
    },
    /**
     * The workspace's daily plans, each with the hour its daily drafts publish at and its time zone (GeekAPI uses the first; with none,
     * 7:00 AM in New York). Refused unless the person is the operator.
     */
    dailyPlans: async () => readChecked(await send(`${base}/daily-posts/plans`), z.array(dailyPlanSchema), "your daily plan"),
    /** Updates a carousel blueprint, re-runs copy guardrails and deterministic rendering, and invalidates approval. */
    editCarousel: async (draftId: string, request: CarouselEditRequest) =>
      readAnswer<CarouselEditView>(await send(`${base}/drafts/${id(draftId)}/carousel/edit`, json(request))),
    /** Rendered JPEG slide image for a carousel_images draft. */
    carouselSlideImage: async (draftId: string, slideIndex: number) => {
      const response = await send(`${base}/drafts/${id(draftId)}/carousel/slides/${slideIndex}`);
      if (!response.ok) await readAnswer(response);
      return response;
    },
    /** The PDF as GeekAPI made it. The caller streams the response on; a refusal throws. */
    carouselPdf: async (draftId: string) => {
      const response = await send(`${base}/drafts/${id(draftId)}/carousel.pdf`);
      if (!response.ok) await readAnswer(response);
      return response;
    },
    /** A graphic draft's JPEG (one size of one graphic, for a social place or an ad) as the media server holds it. A refusal throws. */
    graphicJpeg: async (draftId: string) => {
      const response = await send(`${base}/drafts/${id(draftId)}/graphic.jpg`);
      if (!response.ok) await readAnswer(response);
      return response;
    },

    ctas: async () => readAnswer<Cta[]>(await send(`${base}/ctas?limit=200`)),
    createCta: async (input: CtaInput) => readAnswer<Cta>(await send(`${base}/ctas`, json(input))),
    updateCta: async (ctaId: string, input: CtaInput) => readAnswer<Cta>(await send(`${base}/ctas/${id(ctaId)}`, json(input, "PUT"))),
    deleteCta: async (ctaId: string) => readAccepted(await send(`${base}/ctas/${id(ctaId)}`, { method: "DELETE" })),

    media: async () => readAnswer<MediaView>(await send(`${base}/media`)),
    /** Streams a workspace media file's bytes for in-app thumbnails and previews (forwards optional Range header). */
    mediaPreview: async (mediaId: string, range?: string | null) => {
      const response = await send(
        `${base}/media/${id(mediaId)}/preview`,
        range ? { headers: { Range: range } } : undefined,
      );
      if (!response.ok) await readAnswer(response);
      return response;
    },
    /** An upload ticket for one file, as GeekAPI answers it; the caller reads it with readTicket before using any of it. */
    uploadTicket: async (request: TicketRequest) => readAnswer<unknown>(await send(`${base}/media/upload-tokens`, json(request))),
    /**
     * Refused (409) while an unfinished run, a draft not yet published, or a post not yet sent uses the file, and while the file is
     * not yet in the Media Library.
     */
    deleteMedia: async (mediaId: string) => readAccepted(await send(`${base}/media/${id(mediaId)}`, { method: "DELETE" })),
    /** Each file GeekAPI recorded on staging, with its library name and the runs, drafts and posts that still need it. */
    stagedMedia: async () => readAnswer<StagedMediaView>(await send(`${base}/media/staged`)),
    /** Every stored file not yet in the Media Library, with the address the app fetches it from. */
    unsavedMedia: async () => readAnswer<UnsavedMediaView>(await send(`${base}/media/unsaved`)),
    /** The app saved the file into the Media Library under `libraryName`. The same name again is accepted; another is refused (409). */
    markMediaSaved: async (mediaId: string, libraryName: string) =>
      readAccepted(await send(`${base}/media/${id(mediaId)}/saved`, json({ libraryName }))),

    ragProjects: async () => (await readAnswer<{ projects: RagProject[] }>(await send(`${base}/rag-projects`))).projects,
    /** The project and its Content Creator brief, read-only; not_found (404) for a project that is not the person's. */
    ragProject: async (projectId: string) => readAnswer<ProjectBriefView>(await send(`${base}/rag-projects/${id(projectId)}`)),
    /**
     * The project's long-form pages, each with its address or why it has none. A failed address lookup fails the whole answer, with
     * GeekAPI's own sentence and code.
     */
    ragPages: async (projectId: string) =>
      (await readChecked(await send(`${base}/rag-projects/${id(projectId)}/pages`), ragPagesSchema, "the project's pages")).pages,
    /** The pages of the project's site from its newest finished crawl, to start a run from (Step 2c). */
    sitePages: async (projectId: string) =>
      readChecked(await send(`${base}/rag-projects/${id(projectId)}/site-pages`), sitePagesSchema, "your site's pages"),
  };
}
