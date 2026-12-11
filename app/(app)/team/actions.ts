"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";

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
