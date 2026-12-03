import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AccountRow, ConnectButton, ConnectResultPanel, type WaitingChoice } from "@/app/(app)/accounts/AccountsParts";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { ACCOUNT_PLATFORMS, CONNECT_WORDS } from "@/lib/accounts";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { connectResultForPage, readConnectResult } from "@/lib/server/connect-result";
import { accountPlatformWords } from "@/lib/words";

export const metadata: Metadata = { title: "Accounts" };

/** The workspace's connected accounts: the ones scheduled posts go out through, and the buttons to connect more. */
export default function Accounts() {
  return (
    <PageFrame
      title="Accounts"
      intro="The accounts your posts go out through. You sign in on each platform's own page; GeekAPI keeps its access encrypted and this app never sees it."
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
          <Panel title="Connected">
            {view.value.accounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No accounts yet. Connect one below to schedule posts.</p>
            ) : (
              <ul className="divide-y divide-border">
                {view.value.accounts.map((account) => (
                  <AccountRow key={account.id} account={account} />
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Connect">
            <ul className="grid gap-4 md:grid-cols-2">
              {ACCOUNT_PLATFORMS.map((platform) => {
                const state = view.value.platforms.find((p) => p.platform === platform);
                return (
                  <li key={platform} className="space-y-2 rounded-lg border border-border p-4">
                    <h3 className="text-sm font-semibold text-brand-maastricht-blue">{accountPlatformWords(platform)}</h3>
                    <p className="text-sm text-muted-foreground">{CONNECT_WORDS[platform].explains}</p>
                    {state === undefined ? (
                      <p className="text-sm text-red-700">GeekAPI did not say whether this kind of account can be connected.</p>
                    ) : state.configured ? (
                      <ConnectButton platform={platform} />
                    ) : (
                      <p className="text-sm text-amber-900">{state.problem ?? "It cannot be connected now, and GeekAPI did not say why."}</p>
                    )}
                  </li>
                );
              })}
            </ul>
            {view.value.platforms
              .filter((p) => !(ACCOUNT_PLATFORMS as readonly string[]).includes(p.platform))
              .map((p) => (
                <p key={p.platform} className="mt-3 text-sm text-muted-foreground">
                  GeekAPI also offers {accountPlatformWords(p.platform)}, which this app does not connect yet.
                </p>
              ))}
          </Panel>
        </>
      )}
    </div>
  );
}
