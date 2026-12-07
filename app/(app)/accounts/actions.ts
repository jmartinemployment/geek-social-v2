"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { CONNECT_WORDS, isAccountPlatform } from "@/lib/accounts";
import { verifySession } from "@/lib/dal";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import { clearConnectResult, readConnectResult, writeConnectResult } from "@/lib/server/connect-result";

/**
 * Starts connecting an account: asks GeekAPI for the platform's sign-in address and sends the browser there. The kind of
 * account comes from the browser, so it is checked against those this app connects. It returns only when the start failed,
 * with GeekAPI's own sentence; on success the redirect leaves this call. Any earlier sign-in's result is cleared first.
 */
export async function startConnect(platform: string): Promise<{ error: string }> {
  await verifySession();
  if (!isAccountPlatform(platform)) return { error: `"${platform}" is not a kind of account this app connects.` };
  const host = CONNECT_WORDS[platform].host;

  clearConnectResult(await cookies());
  let address = "";
  const started = await act(async () => {
    address = (await actionApi.startConnect(platform)).authorizationUrl;
  });
  if (!started.ok) return { error: started.error };

  let target: URL;
  try {
    target = new URL(address);
  } catch {
    return { error: `GeekAPI answered the connect start with an address that is not a web address, so nobody was sent to ${host}.` };
  }
  if (target.protocol !== "https:") {
    return { error: `GeekAPI answered the connect start with a ${target.protocol} address, not https, so nobody was sent to ${host}.` };
  }
  redirect(target.toString());
}

/**
 * Connects the accounts the person chose from the sign-in's offer. GeekAPI holds the offer; the id it gave for it is read
 * from the cookie the callback wrote, and the browser sends only the accounts it chose. Once made, the choice is cleared
 * and what was connected is shown.
 */
export async function chooseAccounts(platformAccountIds: string[]): Promise<ActionResult> {
  await verifySession();
  const jar = await cookies();
  const stored = readConnectResult(jar);
  if (stored.kind !== "result" || stored.result.choice === null) {
    return { ok: false, error: "There is no choice of accounts waiting: it expired or was already made. Connect again." };
  }
  const { platform, choice } = stored.result;
  if (platformAccountIds.length === 0) return { ok: false, error: "Choose at least one account to connect." };

  let connected: string[] = [];
  const result = await act(async () => {
    connected = (await actionApi.chooseAccounts(platform, choice.id, platformAccountIds)).connected.map((account) => account.displayName);
  });
  if (!result.ok) return result;

  writeConnectResult(jar, { platform, connected, notices: [], error: null, choice: null }, Date.now());
  refresh();
  return { ok: true };
}

/**
 * Adds a demo connection of this kind, named as typed: in the demo account's workspace only (GeekAPI refuses it in any other), with
 * no sign-in at the network, so a post scheduled through it is never sent. The kind comes from the browser, so it is checked
 * against those this app connects.
 */
export async function addDemoConnection(platform: string, displayName: string): Promise<ActionResult> {
  await verifySession();
  if (!isAccountPlatform(platform)) return { ok: false, error: `"${platform}" is not a kind of account this app connects.` };
  const name = displayName.trim();
  if (!name) return { ok: false, error: "Give the demo connection a name." };
  const result = await act(async () => {
    const account = await actionApi.addDemoConnection(platform, name);
    return `Added the demo connection ${account.displayName}. Posts through it are never sent.`;
  });
  if (result.ok) refresh();
  return result;
}

/** Puts away a sign-in's result. */
export async function dismissConnectResult(): Promise<void> {
  await verifySession();
  clearConnectResult(await cookies());
  refresh();
}

/**
 * Disconnects an account. Its scheduled posts are deleted and their drafts stay, and where the platform has a way (Google)
 * its access is withdrawn; the answer says both.
 */
export async function disconnectAccount(accountId: string): Promise<ActionResult> {
  await verifySession();
  const result = await act(async () => {
    const outcome = await actionApi.disconnectAccount(accountId);
    const removed = outcome.removedPostIds.length;
    const posts =
      removed === 0 ? "" : ` ${removed === 1 ? "1 scheduled post was" : `${removed} scheduled posts were`} unscheduled; the drafts stay.`;
    const access =
      outcome.accessRevoked === true
        ? " Its access was withdrawn at the platform."
        : outcome.accessRevoked === false
          ? ` ${outcome.accessNote ?? "The platform was not told to withdraw its access."}`
          : "";
    return `Disconnected ${outcome.displayName}.${posts}${access}`;
  });
  if (result.ok) refresh();
  return result;
}

const side = (least: number) => z.number().int().min(least).max(4096);
const ruleShape = z.strictObject({
  accountKind: z.enum(["linkedin_organization", "linkedin_member", "facebook", "instagram", "youtube"]),
  adWidth: side(200).nullable(),
  adHeight: side(200).nullable(),
  adFormat: z.enum(["jpeg", "png"]).nullable(),
  adLogo: z.enum(["white", "black"]).nullable(),
  logoWidth: side(32),
  logoHeight: side(32),
  logoFormat: z.enum(["png", "jpeg"]),
});

/** Keeps the workspace's own rule for one kind of account (plans/workflow-ready-to-test.md Step 2a, Phase E). */
export async function setAccountRule(rule: unknown): Promise<ActionResult> {
  const checked = ruleShape.safeParse(rule);
  if (!checked.success) return { ok: false, error: "That rule has a size or format this site cannot keep: sizes are whole pixels, up to 4096." };
  const { accountKind, ...change } = checked.data;
  const result = await act(async () => {
    await actionApi.setAccountRule(accountKind, change);
    return "Saved. Ads posted to these accounts from now on follow it.";
  });
  if (result.ok) refresh();
  return result;
}
