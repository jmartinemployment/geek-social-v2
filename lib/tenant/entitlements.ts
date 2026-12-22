/**
 * Centralized workspace plan & entitlements interface.
 * Keeps billing/quota checks in one place so Stripe subscriptions or invoice-managed
 * agency plans plug in without scattering tier checks across UI components.
 */
export type WorkspacePlanTier = "starter" | "pro" | "agency" | "enterprise";

export interface WorkspaceEntitlements {
  tier: WorkspacePlanTier;
  maxSocialAccounts: number;
  maxTeamSeats: number;
  storageQuotaBytes: number;
  aiRunsPerMonth: number;
  whiteLabelEnabled: boolean;
  customDomainEnabled: boolean;
  directMessagesEnabled: boolean;
}

export const DEFAULT_ENTITLEMENTS: Record<WorkspacePlanTier, WorkspaceEntitlements> = {
  starter: {
    tier: "starter",
    maxSocialAccounts: 5,
    maxTeamSeats: 2,
    storageQuotaBytes: 10 * 1024 * 1024 * 1024,
    aiRunsPerMonth: 25,
    whiteLabelEnabled: false,
    customDomainEnabled: false,
    directMessagesEnabled: true,
  },
  pro: {
    tier: "pro",
    maxSocialAccounts: 15,
    maxTeamSeats: 5,
    storageQuotaBytes: 50 * 1024 * 1024 * 1024,
    aiRunsPerMonth: 100,
    whiteLabelEnabled: true,
    customDomainEnabled: false,
    directMessagesEnabled: true,
  },
  agency: {
    tier: "agency",
    maxSocialAccounts: 100,
    maxTeamSeats: 25,
    storageQuotaBytes: 250 * 1024 * 1024 * 1024,
    aiRunsPerMonth: 500,
    whiteLabelEnabled: true,
    customDomainEnabled: true,
    directMessagesEnabled: true,
  },
  enterprise: {
    tier: "enterprise",
    maxSocialAccounts: 1000,
    maxTeamSeats: 250,
    storageQuotaBytes: 1024 * 1024 * 1024 * 1024,
    aiRunsPerMonth: 5000,
    whiteLabelEnabled: true,
    customDomainEnabled: true,
    directMessagesEnabled: true,
  },
};

export function resolveEntitlements(tier: WorkspacePlanTier = "agency"): WorkspaceEntitlements {
  return DEFAULT_ENTITLEMENTS[tier];
}
