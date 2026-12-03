import "server-only";
import { ApiError, failed, readAccepted, readAnswer, type Outcome } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type {
  AccountsView,
  ArticleView,
  ConnectChoiceOffer,
  ConnectOutcome,
  DisconnectOutcome,
  ScheduleRequest,
  Cta,
  CtaInput,
  HeldPost,
  HeldPostDraft,
  MediaView,
  RagPage,
  RagProject,
  StartRequest,
  StepLog,
  TenantView,
  Workflow,
} from "@/lib/repurposing/types";

/**
 * GeekAPI's api/repurposing routes, each one call. Every method resolves to what the route promises or throws the ApiError
 * that says why not. The tenant is never sent: GeekAPI finds it from the token's subject.
 */
export function repurposingApi(send: Send) {
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  const id = (value: string) => encodeURIComponent(value);
  const base = "/api/repurposing";
  /** Connected accounts are Publishing's, in GeekAPI. */
  const accountsBase = "/api/publishing/accounts";

  return {
    tenant: async () => readAnswer<TenantView>(await send(`${base}/tenant`)),
    createTenant: async (name: string) => readAnswer<TenantView>(await send(`${base}/tenant`, json({ name }))),

    workflows: async (limit = 200) => readAnswer<Workflow[]>(await send(`${base}/workflows?limit=${limit}`)),
    workflow: async (workflowId: string) => readAnswer<Workflow>(await send(`${base}/workflows/${id(workflowId)}`)),
    startWorkflow: async (request: StartRequest) => readAnswer<Workflow>(await send(`${base}/workflows`, json(request))),
    stepLogs: async (workflowId: string, after: number | null) =>
      readAnswer<StepLog[]>(
        await send(`${base}/workflows/${id(workflowId)}/step-logs?limit=200${after === null ? "" : `&after=${after}`}`),
      ),
    article: async (workflowId: string) => readAnswer<ArticleView>(await send(`${base}/workflows/${id(workflowId)}/article`)),

    ctas: async () => readAnswer<Cta[]>(await send(`${base}/ctas?limit=200`)),
    createCta: async (input: CtaInput) => readAnswer<Cta>(await send(`${base}/ctas`, json(input))),
    updateCta: async (ctaId: string, input: CtaInput) =>
      readAnswer<Cta>(await send(`${base}/ctas/${id(ctaId)}`, { ...json(input), method: "PUT" })),
    deleteCta: async (ctaId: string) => readAccepted(await send(`${base}/ctas/${id(ctaId)}`, { method: "DELETE" })),

    heldPosts: async () => readAnswer<HeldPost[]>(await send(`${base}/held-posts?limit=200`)),
    heldPost: async (heldPostId: string) => readAnswer<HeldPost>(await send(`${base}/held-posts/${id(heldPostId)}`)),
    updateHeldPost: async (heldPostId: string, draft: HeldPostDraft) =>
      readAnswer<HeldPost>(await send(`${base}/held-posts/${id(heldPostId)}`, { ...json(draft), method: "PATCH" })),
    deleteHeldPost: async (heldPostId: string) =>
      readAccepted(await send(`${base}/held-posts/${id(heldPostId)}`, { method: "DELETE" })),
    scheduleHeldPost: async (heldPostId: string, request: ScheduleRequest) =>
      readAnswer<HeldPost>(await send(`${base}/held-posts/${id(heldPostId)}/schedule`, json(request))),
    unscheduleHeldPost: async (heldPostId: string) =>
      readAnswer<HeldPost>(await send(`${base}/held-posts/${id(heldPostId)}/unschedule`, { method: "POST" })),

    accounts: async () => readAnswer<AccountsView>(await send(accountsBase)),
    startConnect: async (platform: string) =>
      readAnswer<{ authorizationUrl: string }>(await send(`${accountsBase}/${id(platform)}/connect/start`, { method: "POST" })),
    completeConnect: async (platform: string, code: string, state: string) =>
      readAnswer<ConnectOutcome>(await send(`${accountsBase}/${id(platform)}/connect/complete`, json({ code, state }))),
    connectChoice: async (choiceId: string) => readAnswer<ConnectChoiceOffer>(await send(`${accountsBase}/choices/${id(choiceId)}`)),
    chooseAccounts: async (platform: string, choiceId: string, platformAccountIds: string[]) =>
      readAnswer<ConnectOutcome>(await send(`${accountsBase}/${id(platform)}/connect/choose`, json({ choiceId, platformAccountIds }))),
    disconnectAccount: async (accountId: string) =>
      readAnswer<DisconnectOutcome>(await send(`${accountsBase}/${id(accountId)}`, { method: "DELETE" })),
    /** The PDF as GeekAPI made it. The caller streams the response on; a refusal throws. */
    carouselPdf: async (heldPostId: string) => {
      const response = await send(`${base}/held-posts/${id(heldPostId)}/carousel.pdf`);
      if (!response.ok) await readAnswer(response);
      return response;
    },

    media: async () => readAnswer<MediaView>(await send(`${base}/media`)),
    /** Refused (409) while a run that has not finished, or a post that has not been published, uses the file. */
    deleteMedia: async (mediaId: string) => readAccepted(await send(`${base}/media/${id(mediaId)}`, { method: "DELETE" })),

    ragProjects: async () => (await readAnswer<{ projects: RagProject[] }>(await send(`${base}/rag-projects`))).projects,
    ragPages: async (projectId: string) =>
      (await readAnswer<{ pages: RagPage[] }>(await send(`${base}/rag-projects/${id(projectId)}/pages`))).pages,
  };
}

export type RepurposingApi = ReturnType<typeof repurposingApi>;

/**
 * A read whose refusal the page shows in place. Only an ApiError becomes a failed Outcome: a redirect (how an ended
 * sign-in leaves a render) and a bug in this app still throw.
 */
export async function outcome<T>(read: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (err) {
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}
