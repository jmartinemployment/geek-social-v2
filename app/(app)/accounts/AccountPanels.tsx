import { AccountRow, ConnectButton, DemoConnectionForm } from "@/app/(app)/accounts/AccountsParts";
import { Panel, tableClass } from "@/components/ui";
import { ACCOUNT_PLATFORMS, CONNECT_WORDS, type AccountPlatform } from "@/lib/accounts";
import type { AccountsView, SocialAccount } from "@/lib/geekapi/publishing/types";
import { accountPlatformWords } from "@/lib/words";

/**
 * The kinds of account, in the order drawing 6-accounts.png shows them: LinkedIn first, then YouTube, Facebook and Instagram. Google
 * Business Profile, which the drawing does not show, comes last.
 */
const SHOWN_ORDER = [
  "linkedin_organization",
  "linkedin_member",
  "youtube",
  "facebook",
  "instagram",
  "instagram_direct",
  "threads",
  "google_business",
] as const satisfies readonly AccountPlatform[];

const DM_CAPABILITY_NOTE: Record<AccountPlatform, string> = {
  facebook: "Inbox: Comments + Direct Messages supported (24-hour Meta reply window; requires pages_messaging permission).",
  instagram: "Inbox: Comments + Direct Messages supported (24-hour Meta reply window; requires instagram_manage_messages permission).",
  instagram_direct: "Publish-ready for standalone Instagram Creator and Business accounts without a Facebook Page (images, carousels, and Reels; 60-day auto-renewing token).",
  threads: "Publish-ready for personal and business Threads accounts (text, images, carousels, and short videos; 60-day auto-renewing token).",
  linkedin_organization: "Inbox: Comments supported. LinkedIn does not offer a public Company Page DM API.",
  linkedin_member: "Inbox: Publish-only. LinkedIn does not offer public comment or DM APIs for personal profiles.",
  youtube: "Inbox: Comments supported. YouTube does not offer a private DM API.",
  google_business: "Inbox: Publish-only. Google deprecated Business Messages.",
};

const DEMO_HELP =
  "The demo account connects no real account. A demo connection has a name and no sign-in, and a post scheduled through it is never sent: it ends as Not sent.";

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

/**
 * A panel for each kind of account, with its accounts and how to add one: the network's sign-in, or in the demo account's
 * workspace (`demo`) a demo connection by name, since GeekAPI refuses the demo a real one. Then the accounts and kinds GeekAPI holds
 * that this app does not connect yet.
 */
export function AccountPanels({ view, demo }: { view: AccountsView; demo: boolean }) {
  const unknown = (platform: string) => !(ACCOUNT_PLATFORMS as readonly string[]).includes(platform);
  return (
    <>
      {SHOWN_ORDER.map((platform) => {
        const state = view.platforms.find((p) => p.platform === platform);
        const accounts = view.accounts.filter((account) => account.platform === platform);
        return (
          <Panel
            key={platform}
            title={accountPlatformWords(platform)}
            flush
            help={demo ? DEMO_HELP : CONNECT_WORDS[platform].explains}
            actions={
              demo ? null : state === undefined ? (
                <span className="text-white">GeekAPI did not say whether this kind of account can be connected.</span>
              ) : state.configured ? (
                <ConnectButton platform={platform} tone="onNavy" />
              ) : (
                <span className="text-white">{state.problem ?? "It cannot be connected now, and GeekAPI did not say why."}</span>
              )
            }
          >
            <AccountTable
              accounts={accounts}
              empty={demo ? `No demo ${accountPlatformWords(platform)} yet.` : `No ${accountPlatformWords(platform)} is connected.`}
              reconnect={!demo && state?.configured === true}
            />
            {!demo ? (
              <p className="border-t border-line bg-slate-50/60 px-[22px] py-2.5 text-xs text-soft">
                {DM_CAPABILITY_NOTE[platform]}
              </p>
            ) : null}
            {demo ? (
              <div className="border-t border-line px-[22px] py-4">
                <DemoConnectionForm platform={platform} />
              </div>
            ) : null}
          </Panel>
        );
      })}
      {view.accounts.some((account) => unknown(account.platform)) ? (
        <Panel title="Other accounts" flush help="GeekAPI holds these, but this app does not connect their kind yet.">
          <AccountTable accounts={view.accounts.filter((account) => unknown(account.platform))} empty="" reconnect={false} />
        </Panel>
      ) : null}
      {view.platforms
        .filter((p) => unknown(p.platform))
        .map((p) => (
          <p key={p.platform} className="text-sm text-soft">
            GeekAPI also offers {accountPlatformWords(p.platform)}, which this app does not connect yet.
          </p>
        ))}
    </>
  );
}
