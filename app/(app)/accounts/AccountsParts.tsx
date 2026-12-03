"use client";

import { useState, useTransition } from "react";
import { chooseAccounts, disconnectAccount, dismissConnectResult, startConnect } from "@/app/(app)/accounts/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, counted } from "@/components/ui";
import { CONNECT_WORDS, isAccountPlatform, type AccountPlatform } from "@/lib/accounts";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import { accountPlatformWords, accountStatusWords } from "@/lib/words";

/** What a finished sign-in came to, as the callback stored it. Mirrors `ConnectResultView` in lib/server/connect-result.ts. */
interface ConnectResultView {
  platform: string;
  connected: string[];
  notices: string[];
  error: string | null;
}

/** The accounts a sign-in offered, read from GeekAPI by the choice's id, or why they could not be read. */
export type WaitingChoice = { ok: true; expiresAt: string; accounts: { id: string; name: string }[] } | { ok: false; error: string };

/** Sends the browser to the platform's sign-in. Only a failed start comes back, with its reason. */
export function ConnectButton({ platform }: { platform: AccountPlatform }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, start] = useTransition();
  const words = CONNECT_WORDS[platform];
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={buttonClass.primary}
        disabled={starting}
        onClick={() =>
          start(async () => {
            setProblem(null);
            const answer = await startConnect(platform);
            setProblem(answer.error);
          })
        }
      >
        {starting ? `Opening ${words.host}…` : words.button}
      </button>
      {problem ? <ErrorNote message={problem} /> : null}
    </div>
  );
}

/**
 * The last sign-in's result: what was connected, what the platform left out, what went wrong, or the accounts it offered to
 * choose from. GeekAPI holds the offer; this sees only the accounts' names and ids.
 */
export function ConnectResultPanel({ result, choice }: { result: ConnectResultView; choice: WaitingChoice | null }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const kind = isAccountPlatform(result.platform) ? accountPlatformWords(result.platform) : "account";

  const dismiss = () => run(async () => dismissConnectResult());
  const choose = () =>
    run(async () => {
      setProblem(null);
      const answer = await chooseAccounts(chosen);
      if (!answer.ok) setProblem(answer.error);
    });

  return (
    <section className="space-y-3">
      {result.error ? <ErrorNote message={result.error} /> : null}
      {result.connected.length > 0 ? (
        <Notice tone="good">
          Connected {counted(result.connected.length, kind.toLowerCase())}: {result.connected.join(", ")}.
        </Notice>
      ) : null}
      {result.notices.map((notice) => (
        <Notice key={notice} tone="warn">
          {notice}
        </Notice>
      ))}

      {choice && !choice.ok ? <ErrorNote message={choice.error} /> : null}
      {choice?.ok ? (
        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-brand-maastricht-blue">Choose which to connect</legend>
          <p className="text-sm text-muted-foreground">
            The sign-in reaches {counted(choice.accounts.length, kind.toLowerCase())}. Choose before <Time value={choice.expiresAt} />; after
            that, connect again.
          </p>
          <ul className="space-y-2">
            {choice.accounts.map((account) => (
              <li key={account.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={chosen.includes(account.id)}
                    onChange={(event) =>
                      setChosen((current) => (event.target.checked ? [...current, account.id] : current.filter((id) => id !== account.id)))
                    }
                  />
                  {account.name}
                </label>
              </li>
            ))}
          </ul>
          {problem ? <ErrorNote message={problem} /> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass.primary} disabled={busy || chosen.length === 0} onClick={choose}>
              {busy ? "Connecting…" : chosen.length === 0 ? "Connect" : `Connect ${counted(chosen.length, "account")}`}
            </button>
            <button type="button" className={buttonClass.secondary} disabled={busy} onClick={dismiss}>
              Cancel
            </button>
          </div>
        </fieldset>
      ) : (
        <button type="button" className={buttonClass.quiet} disabled={busy} onClick={dismiss}>
          Dismiss
        </button>
      )}
    </section>
  );
}

/** One connected account: what it is, whether it works, when its sign-in ends, and disconnecting it. */
export function AccountRow({ account }: { account: SocialAccount }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, run] = useTransition();

  const disconnect = () =>
    run(async () => {
      setProblem(null);
      const answer = await disconnectAccount(account.id);
      if (answer.ok) toast.success(answer.message ?? `Disconnected ${account.displayName}.`);
      else setProblem(answer.error);
      setConfirming(false);
    });

  const connected = account.status === "connected";
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{account.displayName}</span>
        <Badge tone="neutral">{accountPlatformWords(account.platform)}</Badge>
        <Badge tone={connected ? "good" : "bad"}>{accountStatusWords(account.status)}</Badge>
        <span className="ml-auto flex gap-2">
          {confirming ? (
            <>
              <button type="button" className={buttonClass.danger} disabled={busy} onClick={disconnect}>
                {busy ? "Disconnecting…" : "Disconnect it"}
              </button>
              <button type="button" className={buttonClass.secondary} disabled={busy} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className={buttonClass.danger} onClick={() => setConfirming(true)}>
              Disconnect
            </button>
          )}
        </span>
      </div>
      {account.statusReason ? <p className="text-sm text-red-700">{account.statusReason}</p> : null}
      <p className="text-xs text-muted-foreground">
        Connected <Time value={account.connectedAt} />
        {!account.canRenew && account.accessExpiresAt ? (
          <>
            . Its sign-in ends <Time value={account.accessExpiresAt} /> and cannot be renewed: connect it again before then
          </>
        ) : null}
        .
      </p>
      {confirming ? (
        <p className="text-xs text-muted-foreground">Its scheduled posts are unscheduled, and their drafts stay. A post being sent through it right now stops the disconnect.</p>
      ) : null}
      {problem ? <ErrorNote message={problem} /> : null}
    </li>
  );
}
