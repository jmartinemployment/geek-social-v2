import type { AgentRun } from "@/lib/geekapi/runs/types";

/** What a run is called: its title, or its angle, or the start of its text. */
export function runName(run: Pick<AgentRun, "sourceTitle" | "ragAngle" | "sourceText">): string {
  const name = run.sourceTitle?.trim() || run.ragAngle?.trim() || run.sourceText?.trim().slice(0, 80);
  return name || "Untitled run";
}
