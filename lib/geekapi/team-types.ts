export const WORKSPACE_ROLES = ["owner", "admin", "editor", "reviewer", "client_guest"] as const;

export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole | string;
  invitedByUserId: string | null;
  createdAt: string;
  displayName?: string | null;
  email?: string | null;
}

export interface WorkspaceInvite {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole | string;
  invitedByUserId: string;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedByUserId: string | null;
  revokedAt: string | null;
  createdAt: string;
  workspaceName?: string | null;
}

export interface CreatedWorkspaceInvite {
  invite: WorkspaceInvite;
  token: string;
  invitePath: string;
  emailSent: boolean;
}

export interface WorkspaceInvitePreview {
  workspaceName: string;
  role: WorkspaceRole | string;
  email: string;
  expiresAt: string;
  valid: boolean;
  status: "pending" | "expired" | "accepted" | "revoked" | string;
}

export interface AgencyWorkspaceSummary {
  workspace: {
    id: string;
    ownerUserId: string;
    name: string;
    storageQuotaBytes: number;
    createdAt: string;
    demo: boolean;
    aiConsentAcceptedAt?: string | null;
  };
  role: WorkspaceRole | string;
  connectedAccountsCount: number;
  needsReconnectCount: number;
  scheduledPostsCount: number;
  failedPostsCount: number;
  pendingReviewDraftsCount: number;
}

export function memberDisplayLabel(member: Pick<WorkspaceMember, "displayName" | "email" | "userId">): string {
  if (member.displayName && member.displayName.trim()) return member.displayName.trim();
  if (member.email && member.email.trim()) return member.email.trim();
  return `User ${member.userId.slice(0, 8)}`;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  editor: "Editor",
  reviewer: "Reviewer",
  client_guest: "Client guest",
};

const ROLE_SUMMARIES: Record<string, string> = {
  owner: "Full workspace access including ownership, team, accounts, Brand Brain, approvals and publishing.",
  admin: "Manage team roles, connected accounts, Brand Brain, drafts, approvals and publishing.",
  editor: "Propose Brand Brain facts, start runs, edit drafts, submit for review and schedule approved drafts.",
  reviewer: "Approve Brand Brain facts, comment, approve or request changes on drafts, and schedule or release approved posts.",
  client_guest: "Comment and approve or request changes on scoped drafts only. Cannot view workspace settings or publish.",
};

export const roleLabel = (role: string | null | undefined) => (role ? (ROLE_LABELS[role] ?? role) : "Unknown");
export const roleSummary = (role: string | null | undefined) => (role ? (ROLE_SUMMARIES[role] ?? "") : "");

export const canManageMembers = (role: string | null | undefined) => role === "owner" || role === "admin";
export const canManageAccounts = (role: string | null | undefined) => role === "owner" || role === "admin";
export const canManageBrandBrain = (role: string | null | undefined) => role === "owner" || role === "admin";
export const canProposeBrandFacts = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "editor";
export const canApproveBrandFacts = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "reviewer";
export const canEditDrafts = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "editor";
export const canSubmitForReview = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "editor";
export const canApproveOrRequestChanges = (role: string | null | undefined) =>
  role === "owner" || role === "admin" || role === "reviewer" || role === "client_guest";
export const canCreateReviewLinks = (role: string | null | undefined) =>
  role === "owner" || role === "admin" || role === "editor" || role === "reviewer";
export const canScheduleApproved = (role: string | null | undefined) =>
  role === "owner" || role === "admin" || role === "editor" || role === "reviewer";
export const canReleasePosts = (role: string | null | undefined) => role === "owner" || role === "admin" || role === "reviewer";
