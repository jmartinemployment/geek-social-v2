"use client";

import { useState, useTransition } from "react";
import { InboxConversationPane } from "@/components/inbox/InboxConversationPane";
import { InboxFilterBar } from "@/components/inbox/InboxFilterBar";
import { InboxReplyComposer } from "@/components/inbox/InboxReplyComposer";
import { InboxThreadList } from "@/components/inbox/InboxThreadList";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass } from "@/components/ui";
import { firstCommentHints } from "@/lib/draft-edit";
import {
  INBOX_THREAD_STATUSES,
  formatInboxTimestamp,
  inboxPlatformLabel,
  inboxStatusLabel,
  isInboxPlatformSupported,
  isLockedByCurrentUser,
  isLockedByOtherTeammate,
  readDraftViolations,
  triageIntentLabel,
  triageRiskLabel,
  triageRouteLabel,
  triageSentimentLabel,
  type InboxChannelType,
  type InboxCitedFactView,
  type InboxPlatform,
  type InboxSavedReply,
  type InboxThread,
  type InboxThreadDetail,
  type InboxTriageRiskLevel,
  type InboxTriageSentiment,
  type InboxTriageView,
} from "@/lib/geekapi/publishing/inbox-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { WorkspaceMember } from "@/lib/geekapi/team-types";
import { formatPublishingRefusal } from "@/lib/words";

export type InboxActionResult = { ok: true; message?: string } | { ok: false; error: string };

export interface InboxActions {
  onAssign: (threadId: string, assignedToUserId: string | null) => Promise<InboxActionResult>;
  onUpdateStatus: (threadId: string, status: string) => Promise<InboxActionResult>;
  onAcquireLock: (threadId: string) => Promise<InboxActionResult>;
  onReleaseLock: (threadId: string) => Promise<InboxActionResult>;
  onSendReply: (threadId: string, bodyText: string) => Promise<InboxActionResult>;
  onResyncAccount: (accountId: string) => Promise<InboxActionResult>;
  onCreateSavedReply: (title: string, bodyText: string) => Promise<InboxActionResult>;
  onDeleteSavedReply: (replyId: string) => Promise<InboxActionResult>;
  onRunTriage?: (threadId: string) => Promise<InboxActionResult>;
  onAcceptAiConsent?: () => Promise<InboxActionResult>;
}

function riskBadgeTone(risk: InboxTriageRiskLevel): "good" | "warn" | "bad" {
  switch (risk) {
    case "low":
      return "good";
    case "medium":
      return "warn";
    case "high":
      return "bad";
  }
}

function sentimentBadgeTone(sentiment: InboxTriageSentiment): "good" | "neutral" | "bad" {
  switch (sentiment) {
    case "positive":
      return "good";
    case "neutral":
      return "neutral";
    case "negative":
      return "bad";
  }
}

function guardrailPlatformFor(platform: InboxPlatform): string {
  return platform === "linkedin_organization" ? "linkedin" : platform;
}

/**
 * Unified social inbox workspace: filterable queue, per-account on-demand resync,
 * team assignment, 120s collision locks, saved replies, retention-purged message notices,
 * and human-approved reply dispatch with live copyHints validation.
 */
export function InboxWorkspaceClient({
  currentUserId,
  actorRole = "owner",
  aiConsentAcceptedAt,
  threads,
  selectedDetail,
  selectedTriage = null,
  accounts,
  members,
  savedReplies,
  actions,
}: {
  currentUserId: string;
  actorRole?: string;
  aiConsentAcceptedAt?: string | null;
  threads: InboxThread[];
  selectedDetail: InboxThreadDetail | null;
  selectedTriage?: InboxTriageView | null;
  accounts: SocialAccount[];
  members: WorkspaceMember[];
  savedReplies: InboxSavedReply[];
  actions: InboxActions;
}) {
  const [channelFilter, setChannelFilter] = useState<InboxChannelType | "">("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [platformFilter, setPlatformFilter] = useState<string>("");
  const [assigneeFilter, setAssigneeFilter] = useState<string>("");
  const [slaBreachedOnly, setSlaBreachedOnly] = useState(false);

  const [replyText, setReplyText] = useState("");
  const [newSavedTitle, setNewSavedTitle] = useState("");
  const [newSavedBody, setNewSavedBody] = useState("");
  const [showSavedForm, setShowSavedForm] = useState(false);

  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [resyncAccountId, setResyncAccountId] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [isPending, startTransition] = useTransition();

  const dmCount = threads.filter((t) => t.channelType === "dm").length;
  const commentCount = threads.filter((t) => t.channelType !== "dm").length;

  const filteredThreads = threads.filter((thread) => {
    if (channelFilter && thread.channelType !== channelFilter) return false;
    if (statusFilter && thread.status !== statusFilter) return false;
    if (platformFilter && thread.platform !== platformFilter) return false;
    if (assigneeFilter === "__unassigned__" && thread.assignedToUserId !== null) return false;
    if (assigneeFilter && assigneeFilter !== "__unassigned__" && thread.assignedToUserId !== assigneeFilter) return false;
    if (slaBreachedOnly && !thread.slaBreachedAt) return false;
    return true;
  });

  const liveInboxAccounts = accounts.filter((a) => !a.demo && isInboxPlatformSupported(a.platform));
  const linkedInMemberAccounts = accounts.filter((a) => !a.demo && a.platform === "linkedin_member");

  const runAction = (fn: () => Promise<InboxActionResult>, onSuccess?: () => void) => {
    setBanner(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          setBanner({ ok: true, text: res.message ?? "Updated." });
          onSuccess?.();
        } else {
          setBanner({ ok: false, text: formatPublishingRefusal(res.error) });
        }
      } catch (err) {
        setBanner({ ok: false, text: err instanceof Error ? formatPublishingRefusal(err.message) : "Action failed." });
      }
    });
  };

  const selectedThread = selectedDetail?.thread ?? null;
  const lockedByOther = selectedThread ? isLockedByOtherTeammate(selectedThread, currentUserId) : false;
  const lockedByMe = selectedThread ? isLockedByCurrentUser(selectedThread, currentUserId) : false;

  const liveHints = selectedThread ? firstCommentHints(replyText, guardrailPlatformFor(selectedThread.platform)) : [];

  const canManageConsent = actorRole === "owner" || actorRole === "admin";
  const showConsentPrompt = aiConsentAcceptedAt === null && Boolean(actions.onAcceptAiConsent);
  const triage = selectedTriage?.triage ?? null;
  const triageDrafts = selectedTriage?.drafts ?? [];
  const citedFactMap = new Map<string, InboxCitedFactView>(
    (selectedTriage?.citedFacts ?? []).map((fact) => [fact.id, fact]),
  );

  return (
    <div className="space-y-6">
      {showConsentPrompt ? (
        <Panel
          title="Workspace AI triage consent required"
          help="AI classification and Brand Brain grounded reply drafting stay paused until a workspace owner or admin records explicit consent. Human replies always remain available."
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-sm text-navy">
              {canManageConsent
                ? "Enable workspace AI consent to run triage and grounded reply suggestions on platform-cleared channels (zero auto-send)."
                : "Ask a workspace owner or admin to record workspace AI consent before running triage or reply suggestions."}
            </p>
            {canManageConsent && actions.onAcceptAiConsent ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => runAction(() => actions.onAcceptAiConsent!())}
                className={buttonClass.primary}
              >
                {isPending ? "Saving..." : "Accept AI triage consent"}
              </button>
            ) : null}
          </div>
        </Panel>
      ) : null}
      <Panel
        title="Queue filters and on-demand resync"
        help="Comments and Facebook/Instagram direct messages arrive via verified webhooks or explicit on-demand resync. LinkedIn, YouTube, and Google Business Profile do not expose public DM APIs."
      >
        <InboxFilterBar
          totalCount={threads.length}
          commentCount={commentCount}
          dmCount={dmCount}
          channelFilter={channelFilter}
          onChannelFilterChange={setChannelFilter}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          platformFilter={platformFilter}
          onPlatformFilterChange={setPlatformFilter}
          assigneeFilter={assigneeFilter}
          onAssigneeFilterChange={setAssigneeFilter}
          slaBreachedOnly={slaBreachedOnly}
          onSlaBreachedOnlyChange={setSlaBreachedOnly}
          members={members}
          currentUserId={currentUserId}
          liveInboxAccounts={liveInboxAccounts}
          linkedInMemberAccounts={linkedInMemberAccounts}
          resyncAccountId={resyncAccountId}
          isPending={isPending}
          onResyncAccount={(accountId) => {
            setResyncAccountId(accountId);
            runAction(
              () => actions.onResyncAccount(accountId),
              () => setResyncAccountId(null),
            );
          }}
        />

        {banner ? (
          <div className="mt-4">
            {banner.ok ? <Notice tone="good">{banner.text}</Notice> : <ErrorNote message={banner.text} />}
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title={`Threads (${counted(filteredThreads.length, "thread")})`}>
            <InboxThreadList threads={filteredThreads} selectedThreadId={selectedThread?.id ?? null} />
          </Panel>
        </div>

        <div className="lg:col-span-7">
          {!selectedDetail || !selectedThread ? (
            <Panel title="Thread conversation">
              <Notice tone="info">Select a thread from the queue to inspect messages, manage assignment, or send a human-approved reply.</Notice>
            </Panel>
          ) : (
            <Panel
              title={`${inboxPlatformLabel(selectedThread.platform)} thread`}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {lockedByMe ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => runAction(() => actions.onReleaseLock(selectedThread.id))}
                      className={buttonClass.onNavy}
                    >
                      Release lock
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending || lockedByOther}
                      onClick={() => runAction(() => actions.onAcquireLock(selectedThread.id))}
                      className={buttonClass.onNavy}
                    >
                      Take reply lock (120s)
                    </button>
                  )}
                </div>
              }
            >
              <div className="space-y-5">
                {lockedByOther ? (
                  <div role="alert" className="rounded-[3px] border border-status-wait bg-status-wait-bg px-3.5 py-2.5 text-sm text-[#6b4500]">
                    <strong>Collision lock active:</strong> Teammate <code>{selectedThread.lockedByUserId}</code> is currently replying until{" "}
                    {formatInboxTimestamp(selectedThread.lockedUntil)}. Wait for them to finish before sending a reply.
                  </div>
                ) : null}

                {selectedThread.slaBreachedAt ? (
                  <Notice tone="warn">
                    SLA deadline passed at {formatInboxTimestamp(selectedThread.slaDueAt)} (breached {formatInboxTimestamp(selectedThread.slaBreachedAt)}).
                  </Notice>
                ) : selectedThread.slaDueAt ? (
                  <Notice tone="info">SLA response due by {formatInboxTimestamp(selectedThread.slaDueAt)}.</Notice>
                ) : null}

                <div className="grid gap-3 border-b border-line pb-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="inbox-thread-assignee" className={labelClass}>
                      Assigned teammate
                    </label>
                    <select
                      id="inbox-thread-assignee"
                      value={selectedThread.assignedToUserId ?? ""}
                      disabled={isPending}
                      onChange={(e) => runAction(() => actions.onAssign(selectedThread.id, e.target.value || null))}
                      className={`${fieldClass} mt-1`}
                    >
                      <option value="">Unassigned</option>
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.userId === currentUserId ? `You (${m.role})` : `${m.userId.slice(0, 8)} (${m.role})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="inbox-thread-status" className={labelClass}>
                      Thread status
                    </label>
                    <select
                      id="inbox-thread-status"
                      value={selectedThread.status}
                      disabled={isPending}
                      onChange={(e) => runAction(() => actions.onUpdateStatus(selectedThread.id, e.target.value))}
                      className={`${fieldClass} mt-1`}
                    >
                      {INBOX_THREAD_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {inboxStatusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <InboxConversationPane messages={selectedDetail.messages} />

                <div className="space-y-3 border-t border-line pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
                      Triage and Brand Brain reply suggestions
                    </h3>
                    {actions.onRunTriage ? (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => runAction(() => actions.onRunTriage!(selectedThread.id))}
                        className={buttonClass.secondary}
                      >
                        {isPending ? "Running..." : triage ? "Refresh triage" : "Run triage"}
                      </button>
                    ) : null}
                  </div>

                  {triage ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{triageIntentLabel(triage.intent)}</Badge>
                        <Badge tone={sentimentBadgeTone(triage.sentiment)}>{triageSentimentLabel(triage.sentiment)}</Badge>
                        <Badge tone={riskBadgeTone(triage.riskLevel)}>{triageRiskLabel(triage.riskLevel)}</Badge>
                        <Badge tone={triage.routeToRole === "owner" || triage.routeToRole === "support" ? "warn" : "neutral"}>
                          {triageRouteLabel(triage.routeToRole)}
                        </Badge>
                        {triage.modelUsed ? (
                          <span className="text-xs text-soft">Model: {triage.modelUsed}</span>
                        ) : null}
                      </div>

                      {triage.escalationRequired ? (
                        <div
                          role="alert"
                          className="rounded-[3px] border border-status-bad bg-status-bad-bg px-3.5 py-2.5 text-sm text-status-bad"
                        >
                          <strong>Escalation required ({triageRouteLabel(triage.routeToRole)}):</strong>{" "}
                          {triage.escalationReasons.length > 0
                            ? triage.escalationReasons.join("; ")
                            : "High-risk or complaint signal detected. Escalate to workspace owner or support before responding."}
                        </div>
                      ) : null}

                      {triage.status === "blocked_policy" ? (
                        <Notice tone="warn">
                          <strong>Held by policy:</strong>{" "}
                          {triage.statusReason ?? "AI triage is held for this workspace or platform compliance gate."}
                        </Notice>
                      ) : triage.status === "failed" ? (
                        <ErrorNote message={triage.statusReason ?? "Triage failed to produce a valid classification."} />
                      ) : null}

                      {triageDrafts.length > 0 ? (
                        <div className="space-y-2.5">
                          <div className="text-xs font-semibold uppercase tracking-wide text-soft">
                            Suggested replies ({counted(triageDrafts.length, "option")})
                          </div>
                          {triageDrafts.map((draft) => {
                            const violations = readDraftViolations(draft.validationReport);
                            const citedFacts = draft.citedFactIds
                              .map((factId) => citedFactMap.get(factId))
                              .filter((f): f is InboxCitedFactView => Boolean(f));
                            return (
                              <div
                                key={draft.id}
                                className="space-y-2 rounded-[3px] border border-line bg-[#fafbfd] p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-semibold text-navy">Option {draft.optionIndex}</span>
                                    {draft.validationPassed ? (
                                      <Badge tone="good">Guardrails passed</Badge>
                                    ) : (
                                      <Badge tone="bad">Blocked by guardrails</Badge>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={lockedByOther}
                                    onClick={() => setReplyText(draft.bodyText)}
                                    className={buttonClass.quiet}
                                  >
                                    Load into Reply Box
                                  </button>
                                </div>

                                <p className="m-0 whitespace-pre-wrap text-sm text-navy">{draft.bodyText}</p>

                                {citedFacts.length > 0 ? (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <span className="text-[11px] font-semibold uppercase tracking-wide text-soft">
                                      Cited Brand Brain facts:
                                    </span>
                                    {citedFacts.map((fact) => (
                                      <span
                                        key={fact.id}
                                        title={fact.sourceUrl ?? undefined}
                                        className="inline-flex items-center rounded-[3px] border border-line bg-white px-2 py-0.5 text-xs text-navy"
                                      >
                                        <strong className="mr-1 font-semibold">{fact.category}:</strong>
                                        {fact.claimText}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}

                                {!draft.validationPassed && violations.length > 0 ? (
                                  <div
                                    role="alert"
                                    className="rounded-[3px] bg-status-bad-bg px-2.5 py-2 text-xs text-status-bad"
                                  >
                                    <ul className="m-0 list-disc pl-4">
                                      {violations.map((v, idx) => (
                                        <li key={`${v.code}-${idx}`}>
                                          <strong>{v.code}:</strong> {v.message}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : triage.status === "completed" ? (
                        <p className="m-0 text-xs text-soft">
                          No suggested reply drafted for this comment (marked no reply needed or spam).
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="m-0 text-xs text-soft">
                      No triage verdict stored for this thread yet. Click Run triage to classify intent, risk, and draft Brand Brain grounded replies.
                    </p>
                  )}
                </div>

                <div className="space-y-3 border-t border-line pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">Saved replies</h3>
                    <button
                      type="button"
                      onClick={() => setShowSavedForm((v) => !v)}
                      className={buttonClass.quiet}
                    >
                      {showSavedForm ? "Hide new saved reply form" : "Add saved reply"}
                    </button>
                  </div>

                  {savedReplies.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {savedReplies.map((sr) => (
                        <div key={sr.id} className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-[#fafbfd] px-2.5 py-1 text-xs">
                          <button
                            type="button"
                            onClick={() => setReplyText((prev) => (prev.trim() ? `${prev}\n${sr.bodyText}` : sr.bodyText))}
                            className="font-semibold text-navy hover:text-orange"
                          >
                            Insert: {sr.title}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete saved reply ${sr.title}`}
                            disabled={isPending}
                            onClick={() => runAction(() => actions.onDeleteSavedReply(sr.id))}
                            className="ml-1 text-status-bad hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-soft">No workspace saved replies yet.</p>
                  )}

                  {showSavedForm ? (
                    <div className="space-y-2 rounded-[3px] border border-line bg-[#fafbfd] p-3">
                      <div>
                        <label htmlFor="saved-reply-title" className={labelClass}>
                          Saved reply title
                        </label>
                        <input
                          id="saved-reply-title"
                          value={newSavedTitle}
                          onChange={(e) => setNewSavedTitle(e.target.value)}
                          placeholder="e.g., Support hours"
                          className={`${fieldClass} mt-1`}
                        />
                      </div>
                      <div>
                        <label htmlFor="saved-reply-body" className={labelClass}>
                          Saved reply body
                        </label>
                        <textarea
                          id="saved-reply-body"
                          rows={2}
                          value={newSavedBody}
                          onChange={(e) => setNewSavedBody(e.target.value)}
                          placeholder="Plain text reply template..."
                          className={`${fieldClass} mt-1`}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isPending || !newSavedTitle.trim() || !newSavedBody.trim()}
                        onClick={() =>
                          runAction(
                            () => actions.onCreateSavedReply(newSavedTitle.trim(), newSavedBody.trim()),
                            () => {
                              setNewSavedTitle("");
                              setNewSavedBody("");
                              setShowSavedForm(false);
                            },
                          )
                        }
                        className={buttonClass.secondary}
                      >
                        Save template
                      </button>
                    </div>
                  ) : null}
                </div>

                <InboxReplyComposer
                  thread={selectedThread}
                  replyText={replyText}
                  onChangeReplyText={setReplyText}
                  lockedByOther={lockedByOther}
                  liveHints={liveHints}
                  isPending={isPending}
                  sendingReply={sendingReply}
                  onSend={() => {
                    setSendingReply(true);
                    runAction(
                      async () => {
                        try {
                          return await actions.onSendReply(selectedThread.id, replyText.trim());
                        } finally {
                          setSendingReply(false);
                        }
                      },
                      () => setReplyText(""),
                    );
                  }}
                />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
