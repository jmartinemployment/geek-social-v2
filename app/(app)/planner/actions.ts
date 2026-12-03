"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";
import type { ScheduleRequest } from "@/lib/repurposing/types";

/** Deletes a draft. GeekAPI refuses a post that has left the draft column. */
export async function deleteDraft(heldPostId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteHeldPost(heldPostId);
  });
  if (result.ok) refresh();
  return result;
}

/**
 * Schedules a draft, moves a scheduled post, or schedules a failed one again, through one of the workspace's connected
 * accounts. GeekAPI checks every rule (the account's network, a time ahead, a Reel half an hour ahead, YouTube's answers)
 * and its sentence is shown as it is.
 */
export async function scheduleHeldPost(heldPostId: string, request: ScheduleRequest): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.scheduleHeldPost(heldPostId, request);
  });
  if (result.ok) refresh();
  return result;
}

/** Returns a scheduled post to the drafts. GeekAPI refuses one already being sent. */
export async function unscheduleHeldPost(heldPostId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.unscheduleHeldPost(heldPostId);
  });
  if (result.ok) refresh();
  return result;
}
