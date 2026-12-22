"use client";

import { Badge, Notice, counted } from "@/components/ui";
import { formatInboxTimestamp, type InboxMessage } from "@/lib/geekapi/publishing/inbox-types";

interface ParsedAttachment {
  type?: string;
  url?: string | null;
  title?: string | null;
}

function parseSafeAttachments(raw: string): ParsedAttachment[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ParsedAttachment => Boolean(item && typeof item === "object"))
      .map((item) => ({
        type: typeof item.type === "string" ? item.type : "file",
        url: typeof item.url === "string" && /^https?:\/\//i.test(item.url) ? item.url : null,
        title: typeof item.title === "string" ? item.title : null,
      }));
  } catch {
    return [];
  }
}

export function InboxConversationPane({ messages }: { messages: InboxMessage[] }) {
  return (
    <div className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
        Messages ({counted(messages.length, "message")})
      </h3>
      {messages.length === 0 ? (
        <Notice tone="info">No messages stored on this thread yet.</Notice>
      ) : (
        messages.map((msg) => {
          const isInbound = msg.direction === "inbound";
          const textPurged = msg.bodyText === null;
          const authorPurged = isInbound && msg.authorDisplayName === null;
          const attachments = parseSafeAttachments(msg.attachmentsJson);

          return (
            <article
              key={msg.id}
              className={`rounded-lg border p-3.5 ${
                isInbound ? "border-line bg-[#fafbfd]" : "border-navy/20 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={isInbound ? "neutral" : "good"}>{isInbound ? "Inbound" : "Outbound reply"}</Badge>
                  {!isInbound && msg.deliveryStatus ? (
                    <Badge tone={msg.deliveryStatus === "failed" ? "bad" : "neutral"}>
                      {msg.deliveryStatus}
                    </Badge>
                  ) : null}
                  <span className="font-semibold text-navy">
                    {isInbound
                      ? authorPurged
                        ? "Author profile purged per platform retention rules"
                        : msg.authorDisplayName
                      : msg.sentByUserId
                        ? "Team reply"
                        : "Sent from native app"}
                  </span>
                </div>
                <span className="text-soft">{formatInboxTimestamp(msg.createdAtPlatform)}</span>
              </div>

              {textPurged && attachments.length === 0 ? (
                <p className="mt-2 text-sm italic text-soft">
                  Comment text expired and was purged per platform retention rules (expired {formatInboxTimestamp(msg.textExpiresAt)}).
                </p>
              ) : msg.bodyText ? (
                <p className="mt-2 whitespace-pre-wrap text-sm text-navy">{msg.bodyText}</p>
              ) : null}

              {attachments.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {attachments.map((att, idx) => (
                    <li key={`${msg.id}-att-${idx}`} className="text-xs">
                      {att.url ? (
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-navy underline hover:text-orange"
                        >
                          {att.title || `View ${att.type || "attachment"}`}
                        </a>
                      ) : (
                        <span className="text-soft">[{att.type || "attachment"}] {att.title ?? ""}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          );
        })
      )}
    </div>
  );
}
