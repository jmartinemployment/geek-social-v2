"use client";

import Link from "next/link";
import { Badge, Notice } from "@/components/ui";
import {
  formatInboxTimestamp,
  inboxPlatformLabel,
  inboxStatusLabel,
  isDmWindowOpen,
  type InboxThread,
  type InboxThreadStatus,
} from "@/lib/geekapi/publishing/inbox-types";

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

export function InboxThreadList({
  threads,
  selectedThreadId,
}: {
  threads: InboxThread[];
  selectedThreadId: string | null;
}) {
  if (threads.length === 0) {
    return <Notice tone="info">No threads match these filters.</Notice>;
  }

  return (
    <ul className="m-0 list-none space-y-2 p-0">
      {threads.map((thread) => {
        const active = selectedThreadId === thread.id;
        const isDm = thread.channelType === "dm";
        const displayName = thread.participantDisplayName ?? thread.latestAuthorName ?? "Conversation";
        return (
          <li key={thread.id}>
            <Link
              href={`/inbox?thread=${encodeURIComponent(thread.id)}`}
              className={`block rounded-lg border px-3.5 py-3 no-underline transition-colors ${
                active ? "border-orange bg-[#c83803]/5" : "border-line bg-white hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="neutral">{inboxPlatformLabel(thread.platform)}</Badge>
                  {isDm ? (
                    <Badge tone={isDmWindowOpen(thread) ? "busy" : "bad"}>
                      {isDmWindowOpen(thread) ? "DM" : "DM · Expired"}
                    </Badge>
                  ) : null}
                  <Badge tone={statusBadgeTone(thread.status)}>{inboxStatusLabel(thread.status)}</Badge>
                  {thread.unreadCount > 0 ? <Badge tone="warn">{thread.unreadCount} unread</Badge> : null}
                </div>
                {thread.slaBreachedAt ? <Badge tone="bad">SLA breached</Badge> : null}
              </div>
              <p className="mt-1.5 text-sm font-semibold text-navy">{displayName}</p>
              <p className="mt-0.5 line-clamp-2 text-xs text-soft">
                {thread.latestSnippet ?? "No text stored (retention expired or attachment)."}
              </p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-soft">
                <span>{thread.accountDisplayName ?? thread.platform}</span>
                <span>{formatInboxTimestamp(thread.lastMessageAt)}</span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
