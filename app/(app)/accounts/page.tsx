import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AccountPanels } from "@/app/(app)/accounts/AccountPanels";
import { AccountRulesPanel } from "@/app/(app)/accounts/AccountRulesPanel";
import { ConnectResultPanel, type WaitingChoice } from "@/app/(app)/accounts/AccountsParts";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { connectResultForPage, readConnectResult } from "@/lib/server/connect-result";

export const metadata: Metadata = { title: "Accounts" };

/** The workspace's connected accounts: the ones scheduled posts go out through, and the buttons to connect more. */
export default function Accounts() {
  return (
    <PageFrame
      title="Accounts"
      intro="The social accounts this workspace posts to. You sign in on each platform's own page; access tokens are kept encrypted and never exposed to the browser."
    >
      <RefreshOnReturn />
      <Suspense fallback={<Skeleton lines={6} />}>
        <Board />
      </Suspense>
      <Panel title="What each account takes">
        <p className="mb-3 text-sm text-soft">
          Each Ad is drawn for the account it is posted to: at this size and format, carrying this logo. The logo sizes are what each
          network asks for. Filled in from each network&apos;s published sizes; change any and save.
        </p>
        <Suspense fallback={<Skeleton lines={5} />}>
          <Rules />
        </Suspense>
      </Panel>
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

/** Each kind of account's rule, as it holds for this workspace. */
async function Rules() {
  const rules = await outcome(() => renderApi.accountRules());
  if (!rules.ok) return <ReadFailed what="What each account takes" error={rules.error} />;
  return <AccountRulesPanel rules={rules.value} />;
}
