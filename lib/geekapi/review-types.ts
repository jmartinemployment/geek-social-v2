export interface CopyViolation {
  code: string;
  severity: string;
  field: string;
  message: string;
}

export interface CopyValidationReport {
  schemaVersion: string;
  passed: boolean;
  contentHash: string;
  evaluatedAtUtc: string;
  violations: CopyViolation[];
}

export interface ApprovalEvent {
  id: string;
  workspaceId: string;
  draftId: string;
  fromState: string;
  toState: string;
  actorType: string;
  actorUserId: string | null;
  actorLabel: string;
  validationContentHash: string | null;
  comment: string | null;
  createdAt: string;
}

export interface DraftComment {
  id: string;
  workspaceId: string;
  draftId: string;
  authorUserId: string | null;
  authorDisplayName: string;
  body: string;
  resolvedAt: string | null;
  createdAt: string;
}

export interface ClientReviewLink {
  id: string;
  workspaceId: string;
  draftIds: string[];
  recipientLabel: string;
  expiresAt: string;
  revokedAt: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface CreatedReviewLinkView {
  link: ClientReviewLink;
  token: string;
  reviewPath: string;
  emailSent?: boolean;
}

export interface ScopedReviewDraft {
  id: string;
  platform: string;
  postType: string;
  title: string | null;
  bodyText: string;
  callout: string | null;
  reviewState: string;
  reviewedAt: string | null;
  plannedFor: string | null;
  plannedAt: string | null;
  hasGraphic: boolean;
  hasVideo?: boolean;
  hasCarouselPdf?: boolean;
  carouselSlideCount?: number;
  validationReport: unknown;
  validationContentHash: string | null;
}

export interface PublicReviewView {
  recipientLabel: string;
  expiresAt: string;
  drafts: ScopedReviewDraft[];
  comments: DraftComment[];
}

/** Parses an unknown validationReport payload from a draft into a typed report, or null if absent or malformed. */
export function parseValidationReport(raw: unknown): CopyValidationReport | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.passed !== "boolean" || typeof obj.contentHash !== "string" || !Array.isArray(obj.violations)) {
    return null;
  }
  const violations: CopyViolation[] = obj.violations
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === "object"))
    .map((v) => ({
      code: typeof v.code === "string" ? v.code : "UNKNOWN",
      severity: typeof v.severity === "string" ? v.severity : "blocker",
      field: typeof v.field === "string" ? v.field : "bodyText",
      message: typeof v.message === "string" ? v.message : "",
    }));
  return {
    schemaVersion: typeof obj.schemaVersion === "string" ? obj.schemaVersion : "copy-guardrail.v1",
    passed: obj.passed,
    contentHash: obj.contentHash,
    evaluatedAtUtc: typeof obj.evaluatedAtUtc === "string" ? obj.evaluatedAtUtc : "",
    violations,
  };
}
