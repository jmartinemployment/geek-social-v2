"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";

/** Deletes one of the workspace's files. GeekAPI refuses while a run or a post still uses it, and that refusal is shown as it is. */
export async function deleteMedia(mediaId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteMedia(mediaId);
    return "Deleted.";
  });
  if (result.ok) refresh();
  return result;
}
