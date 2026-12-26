export interface AgencyPortal {
  id: string;
  ownerUserId: string;
  slug: string;
  appName: string;
  companyLegalName: string;
  tagline: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  groundColor: string;
  supportEmail: string;
  marketingUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  hidePoweredBy: boolean;
  planCode: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgencyPortalAlias {
  id: string;
  portalId: string;
  host: string;
  isPrimary: boolean;
  verifiedAt: string | null;
  verificationJson: string;
  createdAt: string;
}

export interface PublicPortalBrand {
  slug: string;
  appName: string;
  companyLegalName: string;
  tagline: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  groundColor: string;
  supportEmail: string;
  marketingUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  hidePoweredBy: boolean;
}

export interface UpsertAgencyPortalInput {
  slug: string;
  appName: string;
  companyLegalName: string;
  tagline: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  groundColor: string;
  supportEmail: string;
  marketingUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  hidePoweredBy: boolean;
}

export interface AgencyPlanTier {
  planCode: string;
  displayName: string;
  monthlyPriceUsd: number;
  maxWorkspaces: number;
  maxAccountsPerWorkspace: number;
  maxTeamMembers: number;
  allowCustomDomain: boolean;
  allowHidePoweredBy: boolean;
}

export interface AgencyPortalView {
  portal: AgencyPortal;
  aliases: AgencyPortalAlias[];
  plan: AgencyPlanTier;
  saved: boolean;
}

export interface AgencyUsageView {
  workspacesUsed: number;
  workspacesMax: number;
  accountsUsed: number;
  accountsMax: number;
  teamMembersUsed: number;
  teamMembersMax: number;
}

export interface AgencyBillingView {
  planCode: string;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  stripeConfigured: boolean;
  hasStripeCustomer: boolean;
  activeTier: AgencyPlanTier;
  tiers: AgencyPlanTier[];
  usage: AgencyUsageView;
}

export interface WorkspaceAlertSettings {
  workspaceId: string;
  alertEmails: string[];
  notifyPostFailed: boolean;
  notifyNeedsReconnect: boolean;
  notifyClientReviewAction: boolean;
  reportEnabled: boolean;
  reportCadence: "weekly" | "monthly" | string;
  reportRecipients: string[];
  reportWindowDays: number;
  reportLastSentAt: string | null;
  updatedAt: string;
}

export interface UpsertWorkspaceAlertSettingsInput {
  alertEmails: string[];
  notifyPostFailed: boolean;
  notifyNeedsReconnect: boolean;
  notifyClientReviewAction: boolean;
  reportEnabled: boolean;
  reportCadence: "weekly" | "monthly";
  reportRecipients: string[];
  reportWindowDays: 7 | 30;
}

export interface SendReportNowResult {
  sentCount: number;
  emailConfigured: boolean;
  windowDays: number;
  recipients: string[];
  note: string | null;
}

export interface DnsRecordHint {
  type: string;
  domain: string;
  value: string;
  reason?: string;
}

const HEX_6 = /^#[0-9a-fA-F]{6}$/;

function relativeLuminance(hex: string): number | null {
  if (!HEX_6.test(hex.trim())) return null;
  const clean = hex.trim().slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const c = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Deterministic WCAG 2.1 contrast ratio (1..21) between two #RRGGBB hex colors. Returns null if invalid. */
export function contrastRatio(hexA: string, hexB: string): number | null {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  if (lumA === null || lumB === null) return null;
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

/** Parses Vercel or fallback CNAME verification instructions safely. */
export function parseDnsVerification(rawJson: string | null | undefined, host: string): DnsRecordHint[] {
  if (rawJson) {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
          .map((entry) => ({
            type: typeof entry.type === "string" ? entry.type : "CNAME",
            domain: typeof entry.domain === "string" ? entry.domain : host,
            value: typeof entry.value === "string" ? entry.value : "cname.vercel-dns.com",
            reason: typeof entry.reason === "string" ? entry.reason : undefined,
          }));
      }
    } catch {
      // fall back to default CNAME instruction
    }
  }
  return [{ type: "CNAME", domain: host, value: "cname.vercel-dns.com" }];
}

/** Splits comma or newline separated email lists cleanly. */
export function parseEmailList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n,;]+/)) {
    const clean = part.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}
