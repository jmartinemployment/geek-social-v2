"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { scheduleHeldPost, unscheduleHeldPost } from "@/app/(app)/planner/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { ErrorNote, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { accessEndsAt, instantOf, isPublishable, isReel, isYouTubeShort, networkOf, publishedAddress, scheduleProblem } from "@/lib/accounts";
import type { HeldPost, ScheduleRequest, SocialAccount, YouTubeSettings } from "@/lib/repurposing/types";
import { accountPlatformWords, platformWords } from "@/lib/words";

/** Whether posts can be scheduled now: the workspace's accounts, or why there are none to offer. */
export type Scheduling = { ok: true; accounts: SocialAccount[] } | { ok: false; reason: string };

type Answer = boolean | null;

/**
 * A post's place in publishing: when a scheduled post goes out and through which account, that it is being sent, where a
 * published post is, and the form that schedules a draft, moves a scheduled post or schedules a failed one again. An article
 * and a script are never published from here.
 */
export function ScheduleControls({ post, scheduling }: { post: HeldPost; scheduling: Scheduling }) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const toast = useToast();
  if (!isPublishable(post.postType)) return null;

  const account = scheduling.ok ? scheduling.accounts.find((a) => a.id === post.accountId) : undefined;
  const through = account ? account.displayName : "an account no longer connected";

  const unschedule = () =>
    run(async () => {
      setProblem(null);
      const answer = await unscheduleHeldPost(post.id);
      if (answer.ok) toast.success("Moved back to the drafts.");
      else setProblem(answer.error);
    });

  if (post.status === "publishing") {
    return <p className="text-sm text-muted-foreground">Being sent through {through} now.</p>;
  }
  if (post.status === "published") {
    const address = publishedAddress(post.platform, post.platformPostId);
    return (
      <p className="text-sm text-green-800">
        Published <Time value={post.publishedAt} /> through {through}.{" "}
        {address ? (
          <a href={address} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ocean-blue hover:underline">
            See it on {platformWords(post.platform)}
          </a>
        ) : null}
      </p>
    );
  }

  const label = post.status === "scheduled" ? "Change" : post.status === "failed" ? "Schedule again" : "Schedule";
  return (
    <div className="space-y-2">
      {post.status === "scheduled" ? (
        <p className="text-sm">
          Goes out <Time value={post.scheduledFor} /> through {through}.
        </p>
      ) : null}
      {!scheduling.ok ? (
        <p className="text-xs text-muted-foreground">{scheduling.reason}</p>
      ) : open ? (
        <ScheduleForm post={post} accounts={scheduling.accounts} onDone={() => setOpen(false)} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass.primary} onClick={() => setOpen(true)}>
            {label}
          </button>
          {post.status === "scheduled" ? (
            <button type="button" className={buttonClass.secondary} disabled={busy} onClick={unschedule}>
              {busy ? "Unscheduling…" : "Unschedule"}
            </button>
          ) : null}
        </div>
      )}
      {problem ? <ErrorNote message={problem} /> : null}
    </div>
  );
}

function ScheduleForm({ post, accounts, onDone }: { post: HeldPost; accounts: SocialAccount[]; onDone: () => void }) {
  const toast = useToast();
  const candidates = accounts.filter((a) => networkOf(a.platform) === post.platform);
  const usable = candidates.filter((a) => a.status === "connected");
  const [accountId, setAccountId] = useState(post.accountId && usable.some((a) => a.id === post.accountId) ? post.accountId : (usable[0]?.id ?? ""));
  const [local, setLocal] = useState("");
  const [privacy, setPrivacy] = useState<YouTubeSettings["privacy"] | "">("");
  const [madeForKids, setMadeForKids] = useState<Answer>(null);
  const [alteredContent, setAlteredContent] = useState<Answer>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const youTube = isYouTubeShort(post.postType, post.platform);

  if (usable.length === 0) {
    return (
      <p className="text-sm">
        {candidates.length === 0
          ? `No ${platformWords(post.platform)} account is connected. `
          : `Every ${platformWords(post.platform)} account must be connected again. `}
        <Link href="/accounts" className="font-semibold text-brand-ocean-blue hover:underline">
          Accounts
        </Link>
      </p>
    );
  }

  const submit = () =>
    run(async () => {
      setProblem(null);
      const chosen = usable.find((a) => a.id === accountId);
      if (!chosen) return setProblem("Choose the account to send it through.");
      const timeProblem = scheduleProblem(local, Date.now(), { reel: isReel(post.postType, post.platform), accessEndsAt: accessEndsAt(chosen) });
      if (timeProblem) return setProblem(timeProblem);
      const at = instantOf(local);
      if (!at) return setProblem("Choose a date and a time.");

      const request: ScheduleRequest = { accountId, scheduledFor: at.toISOString() };
      if (youTube) {
        if (privacy === "") return setProblem("Say who can watch the video on YouTube.");
        if (madeForKids === null) return setProblem("Say whether the video is made for kids.");
        if (alteredContent === null) return setProblem("Say whether the video has altered or synthetic content that looks real.");
        request.youTube = { privacy, madeForKids, alteredContent };
      }

      const answer = await scheduleHeldPost(post.id, request);
      if (!answer.ok) return setProblem(answer.error);
      toast.success("Scheduled.");
      onDone();
    });

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="space-y-1">
        <label htmlFor={`account-${post.id}`} className={labelClass}>
          Account
        </label>
        <select id={`account-${post.id}`} className={fieldClass} value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          {usable.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} ({accountPlatformWords(a.platform)})
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={`time-${post.id}`} className={labelClass}>
          When, in your time zone
        </label>
        <input id={`time-${post.id}`} type="datetime-local" className={fieldClass} value={local} onChange={(event) => setLocal(event.target.value)} />
        {isReel(post.postType, post.platform) ? (
          <p className="text-xs text-muted-foreground">At least 30 minutes ahead: Meta prepares a Reel half an hour before it goes out.</p>
        ) : null}
      </div>

      {youTube ? (
        <>
          <Choices
            legend="Who can watch it on YouTube"
            name={`privacy-${post.id}`}
            value={privacy}
            options={[
              ["public", "Everyone"],
              ["unlisted", "Anyone with the link"],
              ["private", "Only you"],
            ]}
            onChange={(value) => setPrivacy(value as YouTubeSettings["privacy"])}
          />
          <YesNo legend="Is it made for kids?" name={`kids-${post.id}`} value={madeForKids} onChange={setMadeForKids} />
          <YesNo
            legend="Does it have altered or synthetic content that looks real?"
            name={`altered-${post.id}`}
            value={alteredContent}
            onChange={setAlteredContent}
          />
        </>
      ) : null}

      {problem ? <ErrorNote message={problem} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass.primary} disabled={busy} onClick={submit}>
          {busy ? "Scheduling…" : "Schedule"}
        </button>
        <button type="button" className={buttonClass.secondary} disabled={busy} onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Choices({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className={labelClass}>{legend}</legend>
      <div className="flex flex-wrap gap-4">
        {options.map(([option, words]) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} />
            {words}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function YesNo({ legend, name, value, onChange }: { legend: string; name: string; value: Answer; onChange: (value: boolean) => void }) {
  return (
    <Choices
      legend={legend}
      name={name}
      value={value === null ? "" : value ? "yes" : "no"}
      options={[
        ["yes", "Yes"],
        ["no", "No"],
      ]}
      onChange={(option) => onChange(option === "yes")}
    />
  );
}
