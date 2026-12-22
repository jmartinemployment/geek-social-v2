"use client";

import { Badge, buttonClass, fieldClass, labelClass } from "@/components/ui";
import {
  INBOX_PLATFORMS,
  INBOX_THREAD_STATUSES,
  inboxPlatformLabel,
  inboxStatusLabel,
  type InboxChannelType,
  type InboxPlatform,
} from "@/lib/geekapi/publishing/inbox-types";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import type { WorkspaceMember } from "@/lib/geekapi/team-types";

export interface InboxFilterBarProps {
  totalCount: number;
  commentCount: number;
  dmCount: number;
  channelFilter: InboxChannelType | "";
  onChannelFilterChange: (next: InboxChannelType | "") => void;
  statusFilter: string;
  onStatusFilterChange: (next: string) => void;
  platformFilter: string;
  onPlatformFilterChange: (next: string) => void;
  assigneeFilter: string;
  onAssigneeFilterChange: (next: string) => void;
  slaBreachedOnly: boolean;
  onSlaBreachedOnlyChange: (next: boolean) => void;
  members: WorkspaceMember[];
  currentUserId: string;
  liveInboxAccounts: SocialAccount[];
  linkedInMemberAccounts: SocialAccount[];
  resyncAccountId: string | null;
  isPending: boolean;
  onResyncAccount: (accountId: string) => void;
}

export function InboxFilterBar({
  totalCount,
  commentCount,
  dmCount,
  channelFilter,
  onChannelFilterChange,
  statusFilter,
  onStatusFilterChange,
  platformFilter,
  onPlatformFilterChange,
  assigneeFilter,
  onAssigneeFilterChange,
  slaBreachedOnly,
  onSlaBreachedOnlyChange,
  members,
  currentUserId,
  liveInboxAccounts,
  linkedInMemberAccounts,
  resyncAccountId,
  isPending,
  onResyncAccount,
}: InboxFilterBarProps) {
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Channel filter" className="flex flex-wrap gap-2">
        {(
          [
            { value: "", label: `All (${totalCount})` },
            { value: "comment", label: `Comments (${commentCount})` },
            { value: "dm", label: `Direct Messages (${dmCount})` },
          ] as const
        ).map((tab) => {
          const active = channelFilter === tab.value;
          return (
            <button
              key={tab.value || "all"}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChannelFilterChange(tab.value)}
              className={active ? buttonClass.primary : buttonClass.secondary}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="inbox-filter-status" className={labelClass}>
            Status
          </label>
          <select
            id="inbox-filter-status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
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
            onChange={(e) => onPlatformFilterChange(e.target.value)}
            className={`${fieldClass} mt-1`}
          >
            <option value="">All networks</option>
            {INBOX_PLATFORMS.map((p: InboxPlatform) => (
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
            onChange={(e) => onAssigneeFilterChange(e.target.value)}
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
              onChange={(e) => onSlaBreachedOnlyChange(e.target.checked)}
              className="h-4 w-4 accent-orange"
            />
            SLA breached only
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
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
                onClick={() => onResyncAccount(account.id)}
                className={buttonClass.secondary}
              >
                {busy ? "Resyncing..." : `Resync ${inboxPlatformLabel(account.platform)}: ${account.displayName}`}
              </button>
            );
          })
        )}
        {linkedInMemberAccounts.length > 0 ? (
          <Badge tone="neutral">LinkedIn personal profile: publish-only (no comments or DM API)</Badge>
        ) : null}
      </div>
    </div>
  );
}
