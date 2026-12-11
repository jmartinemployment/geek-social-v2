"use server";

import { revalidatePath } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";

export type PromoteIdeaActionResult =
  | { ok: true; runId: string; message: string }
  | { ok: false; error: string };

export async function generateIdeasNowAction(): Promise<ActionResult> {
  return act(async () => {
    const res = await actionApi.generateIdeasNow();
    revalidatePath("/ideas");
    if (res.digest.status === "blocked_policy") {
      return res.digest.statusReason ?? "Signal scan held by workspace AI policy.";
    }
    if (res.digest.status === "no_signals") {
      return "Scan finished: no fresh competitor diff or inbox intent signals in the active window.";
    }
    if (res.digest.status === "failed") {
      return res.digest.statusReason ?? "Signal scan failed.";
    }
    return `Scanned ${res.digest.inputSignalCount} signal(s): created ${res.ideas.length} idea(s), deduplicated ${res.digest.deduplicatedCount}, rejected ${res.digest.rejectedCount}.`;
  });
}

export async function promoteIdeaAction(ideaId: string): Promise<PromoteIdeaActionResult> {
  try {
    const res = await actionApi.promoteIdea(ideaId);
    revalidatePath("/ideas");
    revalidatePath("/post");
    return {
      ok: true,
      runId: res.runId,
      message: `Sent to repurposing pipeline (run ${res.runId.slice(0, 8)}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not send idea to repurposing.",
    };
  }
}

export async function updateIdeaStatusAction(ideaId: string, status: "new" | "dismissed" | "archived"): Promise<ActionResult> {
  return act(async () => {
    await actionApi.updateIdeaStatus(ideaId, status);
    revalidatePath("/ideas");
    return status === "dismissed" ? "Idea dismissed." : status === "archived" ? "Idea archived." : "Idea restored to New.";
  });
}
