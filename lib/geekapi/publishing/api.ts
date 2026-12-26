import "server-only";
import { z } from "zod";
import { readAnswer, readChecked, refusalFrom } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import {
  analyticsOverviewSchema,
  formatAnalyticsReportSchema,
  lineageAnalyticsReportSchema,
  refreshPostMetricsAnswerSchema,
  type AnalyticsWindow,
} from "@/lib/geekapi/publishing/analytics-types";
import {
  contentIdeaSchema,
  listeningDigestSchema,
  promoteIdeaAnswerSchema,
  saveListeningDigestResultSchema,
} from "@/lib/geekapi/publishing/ideas-types";
import {
  advanceSmartQueueResultSchema,
  bestTimesReportSchema,
  smartQueueDetailSchema,
  smartQueueItemSchema,
  smartQueueSchema,
  smartQueueSlotSchema,
  strategyReportSchema,
  type SmartQueuePlatform,
  type SmartQueueSlotSpec,
} from "@/lib/geekapi/publishing/strategy-queues-types";
import {
  inboxResyncAnswerSchema,
  inboxSavedReplySchema,
  inboxThreadDetailSchema,
  inboxThreadSchema,
  inboxTriageViewSchema,
  type InboxThreadFilter,
} from "@/lib/geekapi/publishing/inbox-types";
import type { ClientReviewLink, CreatedReviewLinkView } from "@/lib/geekapi/review-types";
import type {
  AccountsView,
  CallbackOutcome,
  ConnectChoiceOffer,
  ConnectOutcome,
  DisconnectOutcome,
  Post,
  ReleaseAnswer,
  ReleaseOutcome,
  ScheduleRequest,
  SocialAccount,
} from "@/lib/geekapi/publishing/types";

const socialAccountSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  platform: z.string().min(1),
  platformAccountId: z.string().min(1),
  displayName: z.string(),
  canRenew: z.boolean(),
  accessExpiresAt: z.string().nullable(),
  refreshExpiresAt: z.string().nullable(),
  status: z.string().min(1),
  statusReason: z.string().nullable(),
  connectedAt: z.string().min(1),
  updatedAt: z.string().min(1),
  demo: z.boolean(),
}) satisfies z.ZodType<SocialAccount>;

const mediaPreflightViolationSchema = z.object({
  code: z.string().min(1),
  message: z.string(),
});

const mediaPreflightSchema = z.object({
  passed: z.boolean(),
  platform: z.string().min(1),
  postType: z.string().min(1),
  checkedAtUtc: z.string().min(1),
  checksRun: z.array(z.string()),
  violations: z.array(mediaPreflightViolationSchema),
});

/** A post as GeekAPI answers it, its link with it: a GeekAPI that does not send `linkUrl` is refused, never read as "no link". */
const postSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  draftId: z.string().nullable(),
  platform: z.string().min(1),
  postType: z.string().min(1),
  title: z.string().nullable(),
  bodyText: z.string(),
  mediaId: z.string().nullable(),
  carouselSlides: z.unknown(),
  slideMediaIds: z.array(z.string()).nullable().optional(),
  hashtags: z.unknown(),
  status: z.string().min(1),
  scheduledFor: z.string().min(1),
  publishedAt: z.string().nullable(),
  errorMessage: z.string().nullable(),
  // Read as null from a GeekAPI that does not send it yet.
  failureKind: z.string().nullable().default(null),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  accountId: z.string().nullable(),
  platformPostId: z.string().nullable(),
  preparedAt: z.string().nullable(),
  youTubePrivacy: z.string().nullable(),
  youTubeMadeForKids: z.boolean().nullable(),
  youTubeAlteredContent: z.boolean().nullable(),
  linkUrl: z.string().nullable(),
  firstCommentText: z.string().nullable().default(null),
  firstCommentPlatformId: z.string().nullable().default(null),
  firstCommentStatus: z.enum(["pending", "published", "failed"]).nullable().default(null),
  utmParamsJson: z.record(z.string(), z.string()).nullable().default(null),
  validationContentHash: z.string().nullable().default(null),
  mediaPreflightJson: mediaPreflightSchema.nullable().default(null),
}) satisfies z.ZodType<Post, unknown>;

const accountsViewSchema = z.object({
  accounts: z.array(socialAccountSchema),
  platforms: z.array(z.object({ platform: z.string().min(1), configured: z.boolean(), problem: z.string().nullable() })),
}) satisfies z.ZodType<AccountsView>;

const releaseOutcomeSchema = z.object({
  status: z.enum(["published", "failed", "not_sent"]),
  platformPostId: z.string().nullable(),
  error: z.string().nullable(),
  failureKind: z.string().nullable().default(null),
}) satisfies z.ZodType<ReleaseOutcome, unknown>;

/**
 * GeekAPI's api/publishing routes: posts and the connected accounts they go out through. Each method is one call, resolving
 * to what the route promises or throwing the ApiError that says why not. The workspace is never sent: GeekAPI finds it from
 * the token's subject.
 */
export function publishingApi(send: Send) {
  const json = (body: unknown): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  const id = (value: string) => encodeURIComponent(value);
  const posts = "/api/publishing/posts";
  const accounts = "/api/publishing/accounts";

  return {
    posts: async (limit = 200) => readChecked(await send(`${posts}?limit=${limit}`), z.array(postSchema), "your posts"),
    /**
     * Copies a draft into a post, sent through the account at its time, with nothing pressed. GeekAPI checks every rule (the account's network, a
     * time ahead, a Reel half an hour ahead, YouTube's answers, one post under way per draft and account).
     */
    schedule: async (request: ScheduleRequest) => readChecked(await send(posts, json(request)), postSchema, "the scheduled post"),
    /** Deletes a scheduled post (unscheduling it) or a failed one; the draft stays. Refused (409) for one being sent or sent. */
    deletePost: async (postId: string) => readChecked(await send(`${posts}/${id(postId)}`, { method: "DELETE" }), postSchema, "the removed post"),
    /** Moves a scheduled, failed, or not-sent post to a new future date/time. Refused (409) for one being sent or already published. */
    reschedulePost: async (postId: string, scheduledFor: string) =>
      readChecked(
        await send(`${posts}/${id(postId)}/schedule`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scheduledFor }),
        }),
        postSchema,
        "the rescheduled post",
      ),
    /**
     * Send now: sends a post now, through its account, before its time. GeekAPI claims the post first, so one it does not take
     * (being sent or sent, failed in a way whose cause must be fixed, or a Reel not yet prepared) answers 409 with its own
     * sentence and sends nothing; a post GeekAPI does not know answers 404. Both are answers, not thrown. Any other refusal is
     * thrown as its ApiError.
     */
    release: async (postId: string): Promise<ReleaseAnswer> => {
      const response = await send(`${posts}/${id(postId)}/release`, { method: "POST" });
      if (response.status === 409) {
        return { ok: false, reason: "refused", message: refusalFrom(409, response.statusText, await response.text()).message };
      }
      if (response.status === 404) {
        await response.body?.cancel();
        return { ok: false, reason: "not_found" };
      }
      return { ok: true, outcome: await readChecked(response, releaseOutcomeSchema, "the sent post") };
    },

    accounts: async () => readChecked(await send(accounts), accountsViewSchema, "your accounts"),
    /**
     * Adds a demo connection of this kind, named as given: the demo account's workspace only (403 in any other), with no sign-in at
     * the network, so a post through it is never sent.
     */
    addDemoConnection: async (platform: string, displayName: string) =>
      readChecked(await send(`${accounts}/${id(platform)}/demo`, json({ displayName })), socialAccountSchema, "the demo connection"),
    startConnect: async (platform: string) =>
      readAnswer<{ authorizationUrl: string }>(await send(`${accounts}/${id(platform)}/connect/start`, { method: "POST" })),
    completeConnect: async (platform: string, code: string, state: string) =>
      readAnswer<ConnectOutcome>(await send(`${accounts}/${id(platform)}/connect/complete`, json({ code, state }))),
    /** Finishes a sign-in at one of the `/connect/{callback}/callback` pages: GeekAPI reads the platform from the state it signed. */
    completeAtCallback: async (callback: string, code: string, state: string) =>
      readAnswer<CallbackOutcome>(await send(`${accounts}/callbacks/${id(callback)}/complete`, json({ code, state }))),
    connectChoice: async (choiceId: string) => readAnswer<ConnectChoiceOffer>(await send(`${accounts}/choices/${id(choiceId)}`)),
    chooseAccounts: async (platform: string, choiceId: string, platformAccountIds: string[]) =>
      readAnswer<ConnectOutcome>(await send(`${accounts}/${id(platform)}/connect/choose`, json({ choiceId, platformAccountIds }))),
    disconnectAccount: async (accountId: string) =>
      readAnswer<DisconnectOutcome>(await send(`${accounts}/${id(accountId)}`, { method: "DELETE" })),

    /** External client review magic links scoped to explicit draft ids. */
    createReviewLink: async (
      draftIds: string[],
      recipientLabel: string,
      expiresInDays = 7,
      recipientEmail?: string,
      appOrigin?: string,
    ) =>
      readAnswer<CreatedReviewLinkView>(
        await send("/api/publishing/review-links", json({ draftIds, recipientLabel, expiresInDays, recipientEmail, appOrigin })),
      ),
    reviewLinks: async () =>
      readAnswer<ClientReviewLink[]>(await send("/api/publishing/review-links")),
    revokeReviewLink: async (linkId: string) =>
      readAnswer<ClientReviewLink>(await send(`/api/publishing/review-links/${id(linkId)}/revoke`, { method: "POST" })),

    /** Deterministic cross-platform analytics overview, format ROI, lineage rollup, and one-shot manual metric refresh. */
    analyticsOverview: async (days: AnalyticsWindow = "30") =>
      readChecked(await send(`/api/publishing/analytics/overview?days=${encodeURIComponent(days)}`), analyticsOverviewSchema, "your analytics overview"),
    analyticsFormats: async (days: AnalyticsWindow = "30") =>
      readChecked(await send(`/api/publishing/analytics/formats?days=${encodeURIComponent(days)}`), formatAnalyticsReportSchema, "your format performance"),
    analyticsLineage: async (days: AnalyticsWindow = "30") =>
      readChecked(await send(`/api/publishing/analytics/lineage?days=${encodeURIComponent(days)}`), lineageAnalyticsReportSchema, "your repurposing lineage"),
    refreshPostMetrics: async (postId: string) =>
      readChecked(await send(`${posts}/${id(postId)}/metrics/refresh`, { method: "POST" }), refreshPostMetricsAnswerSchema, "the refreshed post metrics"),

    /** Unified geek_publishing social inbox routes. */
    inboxThreads: async (filter: InboxThreadFilter = {}, limit = 100) => {
      const qs = new URLSearchParams({ limit: String(limit) });
      if (filter.status) qs.set("status", filter.status);
      if (filter.platform) qs.set("platform", filter.platform);
      if (filter.channelType) qs.set("channelType", filter.channelType);
      if (filter.assignedToUserId) qs.set("assignedToUserId", filter.assignedToUserId);
      if (filter.slaBreachedOnly) qs.set("slaBreachedOnly", "true");
      return readChecked(await send(`/api/publishing/inbox/threads?${qs.toString()}`), z.array(inboxThreadSchema), "your inbox threads");
    },
    markInboxThreadRead: async (threadId: string) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}/read`, { method: "POST" }), inboxThreadSchema, "the read thread"),
    inboxThreadDetail: async (threadId: string) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}`), inboxThreadDetailSchema, "the inbox thread"),
    assignInboxThread: async (threadId: string, assignedToUserId: string | null) =>
      readChecked(
        await send(`/api/publishing/inbox/threads/${id(threadId)}/assign`, {
          method: "PUT",
          body: JSON.stringify({ assignedToUserId }),
          headers: { "Content-Type": "application/json" },
        }),
        inboxThreadSchema,
        "the updated assignment",
      ),
    updateInboxThreadStatus: async (threadId: string, status: string) =>
      readChecked(
        await send(`/api/publishing/inbox/threads/${id(threadId)}/status`, {
          method: "PUT",
          body: JSON.stringify({ status }),
          headers: { "Content-Type": "application/json" },
        }),
        inboxThreadSchema,
        "the updated thread status",
      ),
    acquireInboxLock: async (threadId: string, leaseSeconds = 120) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}/lock`, json({ leaseSeconds })), inboxThreadSchema, "the thread lock"),
    releaseInboxLock: async (threadId: string) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}/lock`, { method: "DELETE" }), inboxThreadSchema, "the unlocked thread"),
    sendInboxReply: async (threadId: string, bodyText: string) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}/reply`, json({ bodyText })), inboxThreadDetailSchema, "the sent reply"),
    resyncInboxAccount: async (accountId: string) =>
      readChecked(await send(`/api/publishing/inbox/accounts/${id(accountId)}/resync`, { method: "POST" }), inboxResyncAnswerSchema, "the account resync"),
    inboxSavedReplies: async () =>
      readChecked(await send("/api/publishing/inbox/saved-replies"), z.array(inboxSavedReplySchema), "your saved replies"),
    createInboxSavedReply: async (title: string, bodyText: string) =>
      readChecked(await send("/api/publishing/inbox/saved-replies", json({ title, bodyText })), inboxSavedReplySchema, "the saved reply"),
    updateInboxSavedReply: async (replyId: string, title: string, bodyText: string) =>
      readChecked(
        await send(`/api/publishing/inbox/saved-replies/${id(replyId)}`, {
          method: "PUT",
          body: JSON.stringify({ title, bodyText }),
          headers: { "Content-Type": "application/json" },
        }),
        inboxSavedReplySchema,
        "the updated saved reply",
      ),
    deleteInboxSavedReply: async (replyId: string) =>
      readAnswer<boolean>(await send(`/api/publishing/inbox/saved-replies/${id(replyId)}`, { method: "DELETE" })),
    /** Latest AI triage verdict, Brand Brain grounded reply options, and resolved cited facts for a thread. */
    inboxThreadTriage: async (threadId: string) =>
      readChecked(await send(`/api/publishing/inbox/threads/${id(threadId)}/triage`), inboxTriageViewSchema, "the thread triage"),
    /** Explicit operator-triggered triage and grounded reply draft run (respects clearance and AI consent gates). */
    runInboxThreadTriage: async (threadId: string) =>
      readChecked(
        await send(`/api/publishing/inbox/threads/${id(threadId)}/triage`, { method: "POST" }),
        inboxTriageViewSchema,
        "the triage run",
      ),

    // ----- Sprint 11: Trend & Social Listening Idea Queue -----

    ideas: async (status: string = "all", limit = 150) => {
      const qs = new URLSearchParams({ status, limit: String(limit) });
      return readChecked(await send(`/api/publishing/ideas?${qs.toString()}`), z.array(contentIdeaSchema), "your content ideas");
    },
    ideaDigests: async (limit = 10) =>
      readChecked(
        await send(`/api/publishing/ideas/digests?limit=${encodeURIComponent(String(limit))}`),
        z.array(listeningDigestSchema),
        "your listening digests",
      ),
    generateIdeasNow: async () =>
      readChecked(
        await send("/api/publishing/ideas/generate", { method: "POST" }),
        saveListeningDigestResultSchema,
        "the signal scan",
      ),
    promoteIdea: async (ideaId: string) =>
      readChecked(
        await send(`/api/publishing/ideas/${id(ideaId)}/promote`, { method: "POST" }),
        promoteIdeaAnswerSchema,
        "the promoted repurposing run",
      ),
    updateIdeaStatus: async (ideaId: string, status: string) =>
      readChecked(
        await send(`/api/publishing/ideas/${id(ideaId)}/status`, {
          method: "PUT",
          body: JSON.stringify({ status }),
          headers: { "Content-Type": "application/json" },
        }),
        contentIdeaSchema,
        "the updated content idea",
      ),

    // ----- Sprint 12: Performance Strategist, Best-Time Scoring, White-Label PDF & Smart Queues -----

    bestTimes: async (platform?: string | null, days: string = "90", timeZone?: string) => {
      const qs = new URLSearchParams({ days });
      if (platform) qs.set("platform", platform);
      if (timeZone) qs.set("timeZone", timeZone);
      return readChecked(
        await send(`/api/publishing/analytics/best-times?${qs.toString()}`),
        bestTimesReportSchema,
        "best times to post",
      );
    },
    latestStrategy: async () => {
      const response = await send("/api/publishing/analytics/strategy/latest");
      if (response.status === 404) return null;
      return readChecked(response, strategyReportSchema, "the latest strategy report");
    },
    strategyReports: async (limit = 10) =>
      readChecked(
        await send(`/api/publishing/analytics/strategy?limit=${encodeURIComponent(String(limit))}`),
        z.array(strategyReportSchema),
        "strategy reports",
      ),
    generateStrategyReport: async (days = 90, timeZone = "America/New_York") =>
      readChecked(
        await send("/api/publishing/analytics/strategy/generate", json({ days, timeZone })),
        strategyReportSchema,
        "the strategy report",
      ),
    analyticsReportPdf: async (options: {
      days?: string;
      title?: string;
      footer?: string;
      includeLogo?: boolean;
    }) => {
      const qs = new URLSearchParams({ days: options.days ?? "30" });
      if (options.title) qs.set("title", options.title);
      if (options.footer) qs.set("footer", options.footer);
      qs.set("includeLogo", options.includeLogo === false ? "false" : "true");
      const response = await send(`/api/publishing/analytics/report.pdf?${qs.toString()}`);
      if (!response.ok) await readAnswer(response);
      return response;
    },
    smartQueues: async () =>
      readChecked(await send("/api/publishing/queues"), z.array(smartQueueDetailSchema), "your smart queues"),
    smartQueue: async (queueId: string) =>
      readChecked(await send(`/api/publishing/queues/${id(queueId)}`), smartQueueDetailSchema, "the smart queue"),
    createSmartQueue: async (payload: {
      name: string;
      category: string;
      platform: SmartQueuePlatform;
      accountId: string;
      evergreenEnabled: boolean;
      minRecycleDays: number;
      timeZone: string;
    }) =>
      readChecked(await send("/api/publishing/queues", json(payload)), smartQueueDetailSchema, "the new smart queue"),
    updateSmartQueue: async (
      queueId: string,
      payload: {
        name: string;
        category: string;
        evergreenEnabled: boolean;
        minRecycleDays: number;
        timeZone: string;
      },
    ) =>
      readChecked(
        await send(`/api/publishing/queues/${id(queueId)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
          headers: { "Content-Type": "application/json" },
        }),
        smartQueueDetailSchema,
        "the updated smart queue",
      ),
    setSmartQueuePaused: async (queueId: string, isPaused: boolean) =>
      readChecked(
        await send(`/api/publishing/queues/${id(queueId)}/pause`, {
          method: "PUT",
          body: JSON.stringify({ isPaused }),
          headers: { "Content-Type": "application/json" },
        }),
        smartQueueSchema,
        "the smart queue state",
      ),
    deleteSmartQueue: async (queueId: string) =>
      readAnswer<boolean>(await send(`/api/publishing/queues/${id(queueId)}`, { method: "DELETE" })),
    replaceSmartQueueSlots: async (queueId: string, slots: SmartQueueSlotSpec[]) =>
      readChecked(
        await send(`/api/publishing/queues/${id(queueId)}/slots`, {
          method: "PUT",
          body: JSON.stringify({ slots }),
          headers: { "Content-Type": "application/json" },
        }),
        z.array(smartQueueSlotSchema),
        "the smart queue slots",
      ),
    enqueueSmartQueueItem: async (queueId: string, draftId: string) =>
      readChecked(
        await send(`/api/publishing/queues/${id(queueId)}/items`, json({ draftId })),
        smartQueueItemSchema,
        "the queued draft",
      ),
    removeSmartQueueItem: async (queueId: string, itemId: string) =>
      readAnswer<boolean>(await send(`/api/publishing/queues/${id(queueId)}/items/${id(itemId)}`, { method: "DELETE" })),
    advanceSmartQueue: async (queueId: string) =>
      readChecked(
        await send(`/api/publishing/queues/${id(queueId)}/advance`, { method: "POST" }),
        advanceSmartQueueResultSchema,
        "the smart queue advance",
      ),
  };
}
