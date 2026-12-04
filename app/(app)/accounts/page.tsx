import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AccountPanels } from "@/app/(app)/accounts/AccountPanels";
import { ConnectResultPanel, type WaitingChoice } from "@/app/(app)/accounts/AccountsParts";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Notice, PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { connectResultForPage, readConnectResult } from "@/lib/server/connect-result";

export const metadata: Metadata = { title: "Accounts" };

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
        <AccountPanels view={view.value} demo={workspace.value.workspace.demo} />
      )}
    </div>
  );
}
