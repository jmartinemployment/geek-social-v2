"use client";

import { useState, useTransition } from "react";
import { chooseAccounts, disconnectAccount, dismissConnectResult, startConnect } from "@/app/(app)/accounts/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, buttonClass, counted, tableClass } from "@/components/ui";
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
export function ConnectButton({ platform, label, tone = "primary" }: { platform: AccountPlatform; label?: string; tone?: "primary" | "onNavy" }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, start] = useTransition();
  const words = CONNECT_WORDS[platform];
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={buttonClass[tone]}
        disabled={starting}
        onClick={() =>
          start(async () => {
            setProblem(null);
            const answer = await startConnect(platform);
            setProblem(answer.error);
          })
        }
      >
        {starting ? `Opening ${words.host}…` : (label ?? words.button)}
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

/** How long the account's sign-in lasts: for good, renewed by GeekAPI, or until a time it cannot be renewed past. */
function signInWords(account: SocialAccount): React.ReactNode {
  if (!account.accessExpiresAt) return "Does not expire";
  if (account.canRenew) return "Renewed on its own";
  return (
    <>
      Ends <Time value={account.accessExpiresAt} />, and cannot be renewed: connect it again before then
    </>
  );
}

/**
 * One connected account as a row of its kind's table: what it is, whether it works and why not, how long its sign-in lasts, and
 * connecting it again or disconnecting it.
 */
export function AccountRow({ account, reconnect }: { account: SocialAccount; reconnect: boolean }) {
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
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <span className="block font-bold">{account.displayName}</span>
        <span className="text-xs text-soft">
          {accountPlatformWords(account.platform)} · connected <Time value={account.connectedAt} />
        </span>
      </td>
      <td className={tableClass.cell}>
        <Badge tone={connected ? "good" : "bad"}>{accountStatusWords(account.status)}</Badge>
        {account.statusReason ? <p className="mt-1 text-[13px] text-status-bad">{account.statusReason}</p> : null}
      </td>
      <td className={tableClass.cell}>{signInWords(account)}</td>
      <td className={`${tableClass.cell} text-right`}>
        <div className="flex flex-wrap justify-end gap-2">
          {!connected && reconnect && isAccountPlatform(account.platform) ? (
            <ConnectButton platform={account.platform} label="Connect again" />
          ) : null}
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
            <button type="button" className={buttonClass.secondary} onClick={() => setConfirming(true)}>
              Disconnect
            </button>
          )}
        </div>
        {confirming ? (
          <p className="mt-2 text-left text-xs text-soft">
            Its scheduled posts are unscheduled, and their drafts stay. A post being sent through it right now stops the disconnect.
          </p>
        ) : null}
        {problem ? (
          <div className="mt-2 text-left">
            <ErrorNote message={problem} />
          </div>
        ) : null}
      </td>
    </tr>
  );
}
