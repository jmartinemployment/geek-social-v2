"use client";

import { Badge, buttonClass, fieldClass, labelClass } from "@/components/ui";
import {
  formatDmWindowRemaining,
  isDmWindowOpen,
  maxReplyCharsForChannel,
  type InboxThread,
} from "@/lib/geekapi/publishing/inbox-types";

export interface InboxReplyComposerProps {
  thread: InboxThread;
  replyText: string;
  onChangeReplyText: (next: string) => void;
  lockedByOther: boolean;
  liveHints: string[];
  isPending: boolean;
  sendingReply: boolean;
  onSend: () => void;
}

/**
 * Channel-aware reply composer with live 24-hour Meta DM reply window tracking,
 * platform character limits (1,000 for Instagram DM, 2,000 otherwise),
 * collision-lock disabling, and Brand Brain guardrail hints.
 */
export function InboxReplyComposer({
  thread,
  replyText,
  onChangeReplyText,
  lockedByOther,
  liveHints,
  isPending,
  sendingReply,
  onSend,
}: InboxReplyComposerProps) {
  const isDm = thread.channelType === "dm";
  const maxChars = maxReplyCharsForChannel(thread.platform, thread.channelType);
  const windowOpen = isDmWindowOpen(thread);
  const windowLabel = isDm ? formatDmWindowRemaining(thread.messagingWindowExpiresAt) : null;
  const overLimit = replyText.trim().length > maxChars;
  const disabledInput = lockedByOther || !windowOpen;
  const replyBlocked = disabledInput || !replyText.trim() || liveHints.length > 0 || overLimit || isPending;

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="inbox-reply-composer" className={labelClass}>
            {isDm ? "Direct message reply" : "Human-approved reply"}
          </label>
          {isDm && windowLabel ? (
            <Badge tone={windowOpen ? "good" : "bad"}>{windowLabel}</Badge>
          ) : null}
        </div>
        <span className={`text-xs ${overLimit ? "font-semibold text-status-bad" : "text-soft"}`}>
          {replyText.length} / {maxChars} characters
        </span>
      </div>

      {isDm && !windowOpen ? (
        <div
          role="alert"
          className="rounded-[3px] border border-status-bad/30 bg-status-bad-bg px-3 py-2 text-xs text-status-bad"
        >
          Meta&apos;s 24-hour standard messaging window has expired. You can reply again as soon as this person sends a new message.
        </div>
      ) : null}

      <textarea
        id="inbox-reply-composer"
        rows={4}
        value={replyText}
        disabled={disabledInput}
        onChange={(e) => onChangeReplyText(e.target.value)}
        placeholder={
          !windowOpen
            ? "Reply disabled until the customer sends a new message."
            : isDm
              ? "Write a direct message reply. Checked against Brand Brain copy guardrails and sent only when you click Send."
              : "Write a plain-text reply. Every reply is checked against Brand Brain copy guardrails and requires your click to send."
        }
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
          Zero auto-send: replies only dispatch when you click Send {isDm ? "DM" : "reply"}.
        </span>
        <button
          type="button"
          disabled={replyBlocked}
          onClick={onSend}
          className={buttonClass.primary}
        >
          {sendingReply ? "Sending..." : isDm ? "Send DM" : "Send reply"}
        </button>
      </div>
    </div>
  );
}
