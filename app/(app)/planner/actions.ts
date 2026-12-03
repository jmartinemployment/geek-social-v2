"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { ScheduleRequest } from "@/lib/geekapi/publishing/types";

/** Deletes a draft. GeekAPI refuses while a post from it is scheduled or being sent; its sent and failed posts stay. */
export async function deleteDraft(draftId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteDraft(draftId);
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Schedules a draft through one of the workspace's connected accounts: GeekAPI copies the draft into a post. GeekAPI checks
 * every rule (the account's network, a time ahead, a Reel half an hour ahead, YouTube's answers, one post under way per draft
 * and account) and its sentence is shown as it is.
 */
export async function schedulePost(request: ScheduleRequest): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.schedule(request);
  });
  if (result.ok) refresh();
  return result;
}

/** Deletes a post: a scheduled one (unscheduling it) or a failed one. The draft stays. GeekAPI refuses one being sent or sent. */
export async function deletePost(postId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deletePost(postId);
  });
  if (result.ok) refresh();
  return result;
}
