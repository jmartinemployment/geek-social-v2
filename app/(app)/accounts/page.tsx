import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AccountRow, ConnectButton, ConnectResultPanel, type WaitingChoice } from "@/app/(app)/accounts/AccountsParts";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, tableClass } from "@/components/ui";
import { ACCOUNT_PLATFORMS, CONNECT_WORDS, type AccountPlatform } from "@/lib/accounts";
import type { SocialAccount } from "@/lib/geekapi/publishing/types";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { connectResultForPage, readConnectResult } from "@/lib/server/connect-result";
import { accountPlatformWords } from "@/lib/words";

export const metadata: Metadata = { title: "Accounts" };

/** The kinds of account, in the order drawing 6-accounts.png shows them: LinkedIn first, then YouTube, Facebook and Instagram. */
const SHOWN_ORDER = ["linkedin_organization", "linkedin_member", "youtube", "facebook", "instagram"] as const satisfies readonly AccountPlatform[];

function AccountTable({ accounts, empty, reconnect }: { accounts: SocialAccount[]; empty: string; reconnect: boolean }) {
  return (
    <table className={`${tableClass.table} min-w-[44rem]`}>
      <thead>
        <tr>
          <th className={tableClass.head}>Account</th>
          <th className={tableClass.head}>Status</th>
          <th className={tableClass.head}>Sign-in</th>
          <th className={`${tableClass.head} text-right`}>Actions</th>
        </tr>
      </thead>
      <tbody>
        {accounts.length === 0 ? (
          <tr>
            <td colSpan={4} className={`${tableClass.cell} border-b-0`}>
              {empty}
            </td>
          </tr>
        ) : (
          accounts.map((account) => <AccountRow key={account.id} account={account} reconnect={reconnect} />)
        )}
      </tbody>
    </table>
  );
}

/** The workspace's connected accounts: the ones scheduled posts go out through, and the buttons to connect more. */
export default function Accounts() {
  return (
    <PageFrame
      title="Accounts"
      intro="The accounts Geek-Social-v2 posts to. You sign in on each platform's own page; GeekAPI keeps its access encrypted and this app never sees it."
    >
      <RefreshOnReturn />
      <Suspense fallback={<Skeleton lines={6} />}>
        <Board />
      </Suspense>
    </PageFrame>
  );
}

async function Board() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const stored = readConnectResult(await cookies());
  const choiceId = stored.kind === "result" ? stored.result.choice?.id : undefined;
  const [view, offered] = await Promise.all([
    outcome(() => renderApi.accounts()),
    choiceId ? outcome(() => renderApi.connectChoice(choiceId)) : Promise.resolve(null),
  ]);
  const waiting: WaitingChoice | null =
    offered === null
      ? null
      : offered.ok
        ? {
            ok: true,
            expiresAt: offered.value.expiresAt,
            accounts: offered.value.accounts.map((account) => ({ id: account.platformAccountId, name: account.displayName })),
          }
        : { ok: false, error: `The accounts to choose from could not be read: ${offered.error.message}` };

  return (
    <div className="space-y-6">
      {stored.kind === "result" ? <ConnectResultPanel result={connectResultForPage(stored.result)} choice={waiting} /> : null}
      {stored.kind === "unreadable" ? (
        <Notice tone="warn">The result of your last sign-in could not be read, so it is not shown. Its accounts, if any were connected, are listed below.</Notice>
      ) : null}

      {!view.ok ? (
        view.error.code === "not_configured" ? (
          <Notice tone="info">{view.error.message}</Notice>
        ) : (
          <ReadFailed what="Your accounts" error={view.error} />
        )
      ) : (
        <>
          {SHOWN_ORDER.map((platform) => {
            const state = view.value.platforms.find((p) => p.platform === platform);
            const accounts = view.value.accounts.filter((account) => account.platform === platform);
            return (
              <Panel
                key={platform}
                title={accountPlatformWords(platform)}
                flush
                help={CONNECT_WORDS[platform].explains}
                actions={
                  state === undefined ? (
                    <span className="text-white">GeekAPI did not say whether this kind of account can be connected.</span>
                  ) : state.configured ? (
                    <ConnectButton platform={platform} tone="onNavy" />
                  ) : (
                    <span className="text-white">{state.problem ?? "It cannot be connected now, and GeekAPI did not say why."}</span>
                  )
                }
              >
                <AccountTable accounts={accounts} empty={`No ${accountPlatformWords(platform)} is connected.`} reconnect={state?.configured === true} />
              </Panel>
            );
          })}
          {view.value.accounts.some((account) => !(ACCOUNT_PLATFORMS as readonly string[]).includes(account.platform)) ? (
            <Panel title="Other accounts" flush help="GeekAPI holds these, but this app does not connect their kind yet.">
              <AccountTable
                accounts={view.value.accounts.filter((account) => !(ACCOUNT_PLATFORMS as readonly string[]).includes(account.platform))}
                empty=""
                reconnect={false}
              />
            </Panel>
          ) : null}
          {view.value.platforms
            .filter((p) => !(ACCOUNT_PLATFORMS as readonly string[]).includes(p.platform))
            .map((p) => (
              <p key={p.platform} className="text-sm text-soft">
                GeekAPI also offers {accountPlatformWords(p.platform)}, which this app does not connect yet.
              </p>
            ))}
        </>
      )}
    </div>
  );
}
