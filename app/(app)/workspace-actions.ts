"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import { isValidWorkspaceId, writeActiveWorkspaceId } from "@/lib/server/active-workspace";

export async function switchWorkspaceAction(workspaceId: string): Promise<ActionResult> {
  const trimmed = workspaceId.trim();
  if (!isValidWorkspaceId(trimmed)) {
    return { ok: false, error: "Choose a valid workspace." };
  }

  const result = await act(async () => {
    const verified = await actionApi.workspaceById(trimmed);
    const jar = await cookies();
    writeActiveWorkspaceId(jar, verified.workspace.id);
    return `Switched to ${verified.workspace.name}.`;
  });

  if (result.ok) {
    revalidatePath("/", "layout");
  }
  return result;
}

export async function createClientWorkspaceAction(
  _previous: ActionResult | null,
  form: FormData,
): Promise<ActionResult> {
  const name = String(form.get("name") ?? "").trim();
  if (!name) {
    return { ok: false, error: "Enter a client workspace name." };
  }

  const result = await act(async () => {
    const created = await actionApi.createClientWorkspace(name);
    const jar = await cookies();
    writeActiveWorkspaceId(jar, created.workspace.id);
    return `Created ${created.workspace.name}.`;
  });

  if (result.ok) {
    revalidatePath("/", "layout");
  }
  return result;
}
