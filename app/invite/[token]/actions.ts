"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import { writeActiveWorkspaceId } from "@/lib/server/active-workspace";

export async function acceptWorkspaceInviteAction(token: string): Promise<ActionResult> {
  const result = await act(async () => {
    const joined = await actionApi.acceptWorkspaceInvite(token);
    const jar = await cookies();
    writeActiveWorkspaceId(jar, joined.workspace.id);
    return `Joined ${joined.workspace.name}.`;
  });

  if (result.ok) {
    revalidatePath("/", "layout");
  }
  return result;
}
