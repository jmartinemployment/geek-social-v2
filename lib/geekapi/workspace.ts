import "server-only";
import { z } from "zod";
import { readAnswer, readChecked } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import {
  brandMonitorSchema,
  brandMonitorWakeAnswerSchema,
  type BrandFact,
  type BrandFactInput,
  type BrandMonitorInput,
  type BrandPolicyRule,
  type BrandPolicyRuleInput,
  type BrandProfile,
  type BrandProfileInput,
  type WorkspaceBrandSummary,
} from "@/lib/geekapi/brand-types";
import type { AccountRule, AccountRuleChange, LogoColour, MediaLibraryLocation, WorkspaceLogo } from "@/lib/geekapi/library-types";
import type { CreatedWorkspaceInvite, WorkspaceInvite, WorkspaceMember, WorkspaceRole } from "@/lib/geekapi/team-types";
import type {
  AgencyBillingView,
  AgencyPortalAlias,
  AgencyPortalView,
  SendReportNowResult,
  UpsertAgencyPortalInput,
  UpsertWorkspaceAlertSettingsInput,
  WorkspaceAlertSettings,
} from "@/lib/geekapi/agency-types";

/** The person's workspace: one per GeekOAuth user, holding their runs, drafts, CTA library, accounts and posts. */
export interface Workspace {
  id: string;
  ownerUserId: string;
  name: string;
  storageQuotaBytes: number;
  createdAt: string;
  /** The demo account's workspace (demo@geekatyourspot.com): a post scheduled from it is never sent, and it holds demo connections only. */
  demo: boolean;
  /** Timestamp when a workspace owner or admin accepted AI inbox triage and reply drafting consent. */
  aiConsentAcceptedAt?: string | null;
}

/** GET/POST api/workspace. */
export interface WorkspaceView {
  workspace: Workspace;
  /** True only for the workspace whose owner may use the RAG library. */
  ragAccess: boolean;
  /** Signed-in member's role inside the workspace; defaults to owner for older GeekAPI builds. */
  role?: WorkspaceRole | string;
}

export interface AgencyWorkspaceSummary {
  workspace: Workspace;
  role: WorkspaceRole | string;
  connectedAccountsCount: number;
  needsReconnectCount: number;
  scheduledPostsCount: number;
  failedPostsCount: number;
  pendingReviewDraftsCount: number;
}

const workspaceSchema = z.object({
  id: z.string().min(1),
  ownerUserId: z.string().min(1),
  name: z.string(),
  storageQuotaBytes: z.number(),
  createdAt: z.string().min(1),
  demo: z.boolean(),
  aiConsentAcceptedAt: z.string().nullable().optional(),
});

const workspaceViewSchema = z.object({
  workspace: workspaceSchema,
  ragAccess: z.boolean(),
  role: z.string().min(1).optional(),
}) satisfies z.ZodType<WorkspaceView>;

const agencyWorkspaceSummarySchema = z.object({
  workspace: workspaceSchema,
  role: z.string().min(1),
  connectedAccountsCount: z.number().int().nonnegative(),
  needsReconnectCount: z.number().int().nonnegative(),
  scheduledPostsCount: z.number().int().nonnegative(),
  failedPostsCount: z.number().int().nonnegative(),
  pendingReviewDraftsCount: z.number().int().nonnegative(),
}) satisfies z.ZodType<AgencyWorkspaceSummary>;

/** GeekAPI's api/workspace. The workspace is never named: GeekAPI finds it from the token's subject. */
export function workspaceApi(send: Send) {
  const json = (body: unknown, method: string): RequestInit => ({ method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  return {
    workspace: async () => readChecked(await send("/api/workspace"), workspaceViewSchema, "your workspace"),
    workspaceById: async (workspaceId: string) =>
      readChecked(
        await send("/api/workspace", { headers: { "X-Workspace-Id": workspaceId } }),
        workspaceViewSchema,
        "the selected workspace",
      ),
    workspaces: async () =>
      readChecked(await send("/api/workspace/all"), z.array(workspaceViewSchema), "your workspaces"),
    agencySummary: async () =>
      readChecked(
        await send("/api/workspace/agency-summary"),
        z.array(agencyWorkspaceSummarySchema),
        "your client workspaces summary",
      ),
    createWorkspace: async (name: string) => readChecked(await send("/api/workspace", json({ name }, "POST")), workspaceViewSchema, "your new workspace"),
    createClientWorkspace: async (name: string) =>
      readChecked(await send("/api/workspace/client", json({ name }, "POST")), workspaceViewSchema, "your new client workspace"),
    /** Records owner/admin AI triage and grounded reply drafting consent for this workspace. */
    acceptAiConsent: async () => readChecked(await send("/api/workspace/ai-consent", { method: "POST" }), workspaceViewSchema, "your workspace AI consent"),
    /** The library's location; not_found (404) when none is set yet. */
    mediaLibrary: async () => readAnswer<MediaLibraryLocation>(await send("/api/workspace/library")),
    setMediaLibrary: async (location: string, volumeId: string) =>
      readAnswer<MediaLibraryLocation>(await send("/api/workspace/library", json({ location, volumeId }, "PUT"))),
    /** Keeps the folder inside the library the person chose for their logos; 404 before the library's own folder is chosen. */
    setLogosFolder: async (folder: string) =>
      readAnswer<MediaLibraryLocation>(await send("/api/workspace/library/logos-folder", json({ folder }, "PUT"))),
    /** Each kind of account's rule as it holds for the workspace: its own, else the published default. */
    accountRules: async () => readAnswer<AccountRule[]>(await send("/api/workspace/account-rules")),
    /** Keeps the workspace's own rule for one kind of account; GeekAPI refuses one it cannot draw. */
    setAccountRule: async (accountKind: string, rule: AccountRuleChange) =>
      readAnswer<AccountRule>(await send(`/api/workspace/account-rules/${encodeURIComponent(accountKind)}`, json(rule, "PUT"))),
    /** The workspace's logos, white first; none chosen is an empty list. */
    logos: async () => readAnswer<WorkspaceLogo[]>(await send("/api/workspace/logos")),
    /** Chooses a stored file (sent from the library's Logos folder) as the colour's logo; GeekAPI reads it and checks it first. */
    chooseLogo: async (colour: LogoColour, choice: { mediaId: string; fileName: string; contentType: string }) =>
      readAnswer<WorkspaceLogo>(await send(`/api/workspace/logos/${colour}`, json(choice, "PUT"))),
    /** The chosen logo's file as GeekAPI sends it, for the page to show; refused (404) when the colour has none. */
    logoFile: async (colour: LogoColour) => send(`/api/workspace/logos/${colour}/file`),

    /** Brand Brain: base brand profile, active policy rules and facts. */
    brandSummary: async () => readAnswer<WorkspaceBrandSummary>(await send("/api/workspace/brand")),
    upsertBrandProfile: async (input: BrandProfileInput) =>
      readAnswer<BrandProfile>(await send("/api/workspace/brand/profile", json(input, "PUT"))),
    createBrandRule: async (input: BrandPolicyRuleInput) =>
      readAnswer<BrandPolicyRule>(await send("/api/workspace/brand/rules", json(input, "POST"))),
    deleteBrandRule: async (ruleId: string) =>
      readAnswer<boolean>(await send(`/api/workspace/brand/rules/${encodeURIComponent(ruleId)}`, { method: "DELETE" })),
    createBrandFact: async (input: BrandFactInput) =>
      readAnswer<BrandFact>(await send("/api/workspace/brand/facts", json(input, "POST"))),
    updateBrandFactStatus: async (factId: string, status: string) =>
      readAnswer<BrandFact>(await send(`/api/workspace/brand/facts/${encodeURIComponent(factId)}/status`, json({ status }, "PUT"))),

    /** Deterministic stylometric brand voice refresh from a MongoDB crawl run's typed blocks. */
    refreshBrandStylometrics: async (crawlRunId: string) =>
      readAnswer<BrandProfile>(
        await send("/api/workspace/brand/profile/refresh-stylometrics", json({ crawlRunId }, "POST")),
      ),

    /** Brand site and competitor domain monitors (event-driven crawl schedule wake). */
    brandMonitors: async () =>
      readChecked(await send("/api/workspace/brand/monitors"), z.array(brandMonitorSchema), "your brand monitors"),
    createBrandMonitor: async (input: BrandMonitorInput) =>
      readChecked(await send("/api/workspace/brand/monitors", json(input, "POST")), brandMonitorSchema, "your brand monitor"),
    deleteBrandMonitor: async (monitorId: string) =>
      readAnswer<boolean>(await send(`/api/workspace/brand/monitors/${encodeURIComponent(monitorId)}`, { method: "DELETE" })),
    crawlBrandMonitorNow: async (monitorId: string) =>
      readChecked(
        await send(`/api/workspace/brand/monitors/${encodeURIComponent(monitorId)}/crawl-now`, { method: "POST" }),
        brandMonitorWakeAnswerSchema,
        "the monitor crawl wake",
      ),

    /** Team and workspace RBAC members. */
    members: async () => readAnswer<WorkspaceMember[]>(await send("/api/workspace/members")),
    upsertMember: async (userId: string, role: string) =>
      readAnswer<WorkspaceMember>(await send("/api/workspace/members", json({ userId, role }, "PUT"))),
    removeMember: async (userId: string) =>
      readAnswer<boolean>(await send(`/api/workspace/members/${encodeURIComponent(userId)}`, { method: "DELETE" })),

    /** Email team invitations. */
    workspaceInvites: async () => readAnswer<WorkspaceInvite[]>(await send("/api/workspace/invites")),
    createWorkspaceInvite: async (email: string, role: string, appOrigin?: string) =>
      readAnswer<CreatedWorkspaceInvite>(await send("/api/workspace/invites", json({ email, role, appOrigin }, "POST"))),
    revokeWorkspaceInvite: async (inviteId: string) =>
      readAnswer<boolean>(await send(`/api/workspace/invites/${encodeURIComponent(inviteId)}`, { method: "DELETE" })),
    acceptWorkspaceInvite: async (token: string) =>
      readChecked(
        await send(`/api/workspace/invites/${encodeURIComponent(token)}/accept`, { method: "POST" }),
        workspaceViewSchema,
        "the accepted workspace invitation",
      ),

    /** White-label agency portal branding & custom domain aliases. */
    agencyPortal: async () => readAnswer<AgencyPortalView>(await send("/api/agency/portal")),
    saveAgencyPortal: async (input: UpsertAgencyPortalInput) =>
      readAnswer<AgencyPortalView>(await send("/api/agency/portal", json(input, "PUT"))),
    addPortalDomain: async (host: string, isPrimary = false) =>
      readAnswer<AgencyPortalAlias>(await send("/api/agency/portal/domains", json({ host, isPrimary }, "POST"))),
    verifyPortalDomain: async (host: string, setPrimary = false) =>
      readAnswer<AgencyPortalAlias>(
        await send(`/api/agency/portal/domains/${encodeURIComponent(host)}/verify`, json({ setPrimary }, "POST")),
      ),
    removePortalDomain: async (host: string) =>
      readAnswer<{ removed: boolean }>(await send(`/api/agency/portal/domains/${encodeURIComponent(host)}`, { method: "DELETE" })),

    /** Agency subscription tiers, usage meters, and Stripe billing hooks. */
    agencyBilling: async () => readAnswer<AgencyBillingView>(await send("/api/agency/billing")),
    selectAgencyPlan: async (planCode: string) =>
      readAnswer<AgencyBillingView>(await send("/api/agency/billing/plan", json({ planCode }, "POST"))),
    createBillingCheckout: async (planCode: string, successUrl?: string, cancelUrl?: string) =>
      readAnswer<{ url: string }>(await send("/api/agency/billing/checkout", json({ planCode, successUrl, cancelUrl }, "POST"))),
    createBillingPortal: async (returnUrl?: string) =>
      readAnswer<{ url: string }>(await send("/api/agency/billing/portal", json({ returnUrl }, "POST"))),

    /** Per-workspace automated alert emails and recurring performance reports. */
    workspaceAlerts: async () => readAnswer<WorkspaceAlertSettings>(await send("/api/workspace/alerts")),
    saveWorkspaceAlerts: async (input: UpsertWorkspaceAlertSettingsInput) =>
      readAnswer<WorkspaceAlertSettings>(await send("/api/workspace/alerts", json(input, "PUT"))),
    sendReportNow: async (recipients?: string[], windowDays?: number) =>
      readAnswer<SendReportNowResult>(
        await send("/api/workspace/alerts/send-report-now", json({ recipients, windowDays }, "POST")),
      ),
  };
}
