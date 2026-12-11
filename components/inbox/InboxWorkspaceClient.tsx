"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass } from "@/components/ui";
import { firstCommentHints } from "@/lib/draft-edit";
import {
  INBOX_MAX_REPLY_CHARS,
  INBOX_PLATFORMS,
  INBOX_THREAD_STATUSES,
  formatInboxTimestamp,
  inboxPlatformLabel,
  inboxStatusLabel,
  isInboxPlatformSupported,
  isLockedByCurrentUser,
  isLockedByOtherTeammate,
  type InboxPlatform,
  type InboxSavedReply,
  type InboxThread,
  type InboxThreadDetail,
  type InboxThreadStatus,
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
}

function statusBadgeTone(status: InboxThreadStatus): "good" | "warn" | "neutral" | "busy" {
  switch (status) {
    case "open":
      return "busy";
    case "pending_review":
      return "warn";
    case "resolved":
      return "good";
    case "archived":
      return "neutral";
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
  threads,
  selectedDetail,
  accounts,
  members,
  savedReplies,
  actions,
}: {
  currentUserId: string;
  threads: InboxThread[];
  selectedDetail: InboxThreadDetail | null;
  accounts: SocialAccount[];
  members: WorkspaceMember[];
  savedReplies: InboxSavedReply[];
  actions: InboxActions;
}) {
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
  const [isPending, startTransition] = useTransition();

  const filteredThreads = threads.filter((thread) => {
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
  const overLimit = replyText.trim().length > INBOX_MAX_REPLY_CHARS;
  const replyBlocked = !selectedThread || lockedByOther || !replyText.trim() || liveHints.length > 0 || overLimit || isPending;

  return (
    <div className="space-y-6">
      <Panel
        title="Queue filters and on-demand resync"
        help="Comments arrive via verified Meta and LinkedIn webhooks or explicit on-demand resync. LinkedIn member profiles are publish-only because r_member_social is closed."
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="inbox-filter-status" className={labelClass}>
              Status
            </label>
            <select
              id="inbox-filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${fieldClass} mt-1`}
            >
              <option value="">All statuses</option>
              {INBOX_THREAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {inboxStatusLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inbox-filter-platform" className={labelClass}>
              Network
            </label>
            <select
              id="inbox-filter-platform"
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className={`${fieldClass} mt-1`}
            >
              <option value="">All networks</option>
              {INBOX_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {inboxPlatformLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inbox-filter-assignee" className={labelClass}>
              Assignee
            </label>
            <select
              id="inbox-filter-assignee"
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              className={`${fieldClass} mt-1`}
            >
              <option value="">Anyone</option>
              <option value="__unassigned__">Unassigned</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.userId === currentUserId ? `You (${m.role})` : `${m.userId.slice(0, 8)} (${m.role})`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-navy">
              <input
                type="checkbox"
                checked={slaBreachedOnly}
                onChange={(e) => setSlaBreachedOnly(e.target.checked)}
                className="h-4 w-4 accent-orange"
              />
              SLA breached only
            </label>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="text-xs font-semibold uppercase tracking-wide text-soft">Resync connected accounts:</span>
          {liveInboxAccounts.length === 0 ? (
            <span className="text-sm text-soft">No live inbox-capable accounts connected yet.</span>
          ) : (
            liveInboxAccounts.map((account) => {
              const busy = isPending && resyncAccountId === account.id;
              return (
                <button
                  key={account.id}
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setResyncAccountId(account.id);
                    runAction(
                      () => actions.onResyncAccount(account.id),
                      () => setResyncAccountId(null),
                    );
                  }}
                  className={buttonClass.secondary}
                >
                  {busy ? "Resyncing..." : `Resync ${inboxPlatformLabel(account.platform)}: ${account.displayName}`}
                </button>
              );
            })
          )}
          {linkedInMemberAccounts.length > 0 ? (
            <Badge tone="neutral">LinkedIn personal profile: publish-only (comments API closed)</Badge>
          ) : null}
        </div>

        {banner ? (
          <div className="mt-4">
            {banner.ok ? <Notice tone="good">{banner.text}</Notice> : <ErrorNote message={banner.text} />}
          </div>
        ) : null}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title={`Threads (${counted(filteredThreads.length, "thread")})`} flush>
            {filteredThreads.length === 0 ? (
              <div className="p-5">
                <Notice tone="info">No inbox threads match the active filters.</Notice>
              </div>
            ) : (
              <ul className="m-0 divide-y divide-line list-none p-0">
                {filteredThreads.map((thread) => {
                  const selected = selectedThread?.id === thread.id;
                  const otherLocked = isLockedByOtherTeammate(thread, currentUserId);
                  return (
                    <li key={thread.id} className={selected ? "bg-[#fff7f3]" : "bg-white hover:bg-[#fafbfd]"}>
                      <Link href={`/inbox?thread=${encodeURIComponent(thread.id)}`} className="block px-5 py-3.5 no-underline">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="neutral">{inboxPlatformLabel(thread.platform)}</Badge>
                            <Badge tone={statusBadgeTone(thread.status)}>{inboxStatusLabel(thread.status)}</Badge>
                            {thread.slaBreachedAt ? <Badge tone="bad">SLA breached</Badge> : null}
                            {otherLocked ? <Badge tone="warn">Teammate replying</Badge> : null}
                          </div>
                          <span className="text-xs text-soft">{formatInboxTimestamp(thread.lastMessageAt)}</span>
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-navy">
                          {thread.latestAuthorName ?? "Author purged or unknown"}
                          {thread.accountDisplayName ? (
                            <span className="ml-2 font-normal text-soft">on {thread.accountDisplayName}</span>
                          ) : null}
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-soft">
                          {thread.latestSnippet ?? "Comment text expired and purged per platform retention rules."}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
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

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
                    Messages ({counted(selectedDetail.messages.length, "message")})
                  </h3>
                  {selectedDetail.messages.length === 0 ? (
                    <Notice tone="info">No messages stored on this thread yet.</Notice>
                  ) : (
                    selectedDetail.messages.map((msg) => {
                      const isInbound = msg.direction === "inbound";
                      const textPurged = msg.bodyText === null;
                      const authorPurged = isInbound && msg.authorDisplayName === null;
                      return (
                        <article
                          key={msg.id}
                          className={`rounded-[3px] border p-3.5 ${
                            isInbound ? "border-line bg-[#fafbfd]" : "border-navy/25 bg-white"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge tone={isInbound ? "neutral" : "good"}>{isInbound ? "Inbound" : "Outbound reply"}</Badge>
                              <span className="font-semibold text-navy">
                                {isInbound
                                  ? authorPurged
                                    ? "Author profile purged per platform retention rules"
                                    : msg.authorDisplayName
                                  : msg.sentByUserId
                                    ? `Sent by ${msg.sentByUserId.slice(0, 8)}`
                                    : "Sent by workspace"}
                              </span>
                              {msg.authorHeadline ? <span className="text-soft">({msg.authorHeadline})</span> : null}
                            </div>
                            <span className="text-soft">{formatInboxTimestamp(msg.createdAtPlatform)}</span>
                          </div>
                          {textPurged ? (
                            <p className="mt-2 text-sm italic text-soft">
                              Comment text expired and was purged per platform retention rules (expired {formatInboxTimestamp(msg.textExpiresAt)}).
                            </p>
                          ) : (
                            <p className="mt-2 whitespace-pre-wrap text-sm text-navy">{msg.bodyText}</p>
                          )}
                        </article>
                      );
                    })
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

                <div className="space-y-3 border-t border-line pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="inbox-reply-composer" className={labelClass}>
                      Human-approved reply
                    </label>
                    <span className={`text-xs ${overLimit ? "font-semibold text-status-bad" : "text-soft"}`}>
                      {replyText.length} / {INBOX_MAX_REPLY_CHARS} characters
                    </span>
                  </div>
                  <textarea
                    id="inbox-reply-composer"
                    rows={4}
                    value={replyText}
                    disabled={lockedByOther}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a plain-text reply. Every reply is checked against Brand Brain copy guardrails and requires your click to send."
                    className={fieldClass}
                  />

                  {liveHints.length > 0 ? (
                    <div role="alert" className="rounded-[3px] bg-status-bad-bg px-3 py-2 text-xs text-status-bad">
                      <ul className="m-0 list-disc pl-4">
                        {liveHints.map((hint) => (
                          <li key={hint}>{hint}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-soft">
                      Zero auto-send: replies only dispatch when you click Send reply.
                    </span>
                    <button
                      type="button"
                      disabled={replyBlocked}
                      onClick={() =>
                        runAction(
                          () => actions.onSendReply(selectedThread.id, replyText.trim()),
                          () => setReplyText(""),
                        )
                      }
                      className={buttonClass.primary}
                    >
                      {isPending ? "Sending..." : "Send reply"}
                    </button>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
