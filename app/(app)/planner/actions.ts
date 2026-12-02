"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";

/** Deletes a draft. GeekAPI refuses a post that has left the draft column. */
export async function deleteDraft(heldPostId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteHeldPost(heldPostId);
  });
  if (result.ok) refresh();
  return result;
}
