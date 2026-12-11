"use server";

import { revalidatePath } from "next/cache";
import type { SmartQueueSlotSpec } from "@/lib/geekapi/publishing/strategy-queues-types";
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

/**
 * Generates a Performance Strategist report using pre-computed SQL/C# stats (N >= 5 gate).
 */
export async function generateStrategyReportAction(days = 90): Promise<ActionResult> {
  return act(async () => {
    const report = await actionApi.generateStrategyReport(days);
    revalidatePath("/analytics");
    if (report.status === "completed") {
      return `Strategy report generated with ${report.recommendations.length} verified recommendation(s).`;
    }
    return report.statusReason ?? `Strategy report finished with status: ${report.status}.`;
  });
}

/**
 * Applies qualifying Best-Time-to-Post slots directly onto a selected Smart Queue.
 */
export async function applyBestTimesToQueueAction(queueId: string, slots: SmartQueueSlotSpec[]): Promise<ActionResult> {
  return act(async () => {
    const saved = await actionApi.replaceSmartQueueSlots(queueId, slots);
    revalidatePath("/analytics");
    revalidatePath("/queues");
    return `Applied ${saved.length} weekly time slot(s) to Smart Queue.`;
  });
}
