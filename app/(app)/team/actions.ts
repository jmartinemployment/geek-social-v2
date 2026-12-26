"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { CreatedWorkspaceInvite } from "@/lib/geekapi/team-types";

export type InviteActionResult =
  | { ok: true; invite: CreatedWorkspaceInvite }
  | { ok: false; error: string };

async function resolveOrigin(): Promise<string | undefined> {
  const hdrs = await headers();
  const origin = hdrs.get("origin");
  if (origin && /^https?:\/\//i.test(origin)) return origin;
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  if (!host) return undefined;
  const proto = hdrs.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function inviteMemberByEmail(
  _previous: InviteActionResult | null,
  form: FormData,
): Promise<InviteActionResult> {
  const email = String(form.get("email") ?? "").trim();
  const role = String(form.get("role") ?? "editor").trim();
  if (!email) return { ok: false, error: "Enter an email address." };

  const origin = await resolveOrigin();
  try {
    const created = await actionApi.createWorkspaceInvite(email, role, origin);
    refresh();
    return { ok: true, invite: created };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Could not create invitation." };
  }
}

export async function revokeWorkspaceInvite(inviteId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.revokeWorkspaceInvite(inviteId);
    return "Invitation revoked.";
  });
  if (result.ok) refresh();
  return result;
}

export async function saveWorkspaceMember(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const userId = String(form.get("userId") ?? "").trim();
  const role = String(form.get("role") ?? "").trim();
  const result = await act(async () => {
    await actionApi.upsertMember(userId, role);
    return "Team member role saved.";
  });
  if (result.ok) refresh();
  return result;
}

export async function updateMemberRole(userId: string, role: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.upsertMember(userId, role);
    return "Role updated.";
  });
  if (result.ok) refresh();
  return result;
}

export async function removeWorkspaceMember(userId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.removeMember(userId);
    return "Member removed from workspace.";
  });
  if (result.ok) refresh();
  return result;
}
