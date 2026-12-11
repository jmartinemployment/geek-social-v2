"use server";

import { revalidatePath } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";

/**
 * Triggers one explicit, user-requested metric sync snapshot for a published post.
 * Enforces workspace RBAC and YouTube shared daily quota guard on GeekAPI.
 */
export async function refreshPostMetricsAction(postId: string): Promise<ActionResult> {
  return act(async () => {
    const answer = await actionApi.refreshPostMetrics(postId);
    revalidatePath("/analytics");
    if (answer.status === "skipped") {
      return answer.note ?? "Metrics are unavailable for this network.";
    }
    return answer.note ? `Metrics refreshed. ${answer.note}` : "Metrics refreshed.";
  });
}
