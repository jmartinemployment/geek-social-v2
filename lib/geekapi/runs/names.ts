import type { AgentRun } from "@/lib/geekapi/runs/types";

/** The words a run was given that name it: its title, or its angle, or the start of its text; null when it was given none. */
export function runTitle(run: Pick<AgentRun, "sourceTitle" | "ragAngle" | "sourceText">): string | null {
  return run.sourceTitle?.trim() || run.ragAngle?.trim() || run.sourceText?.trim().slice(0, 80) || null;
}

/** What a run is called: its title, or its angle, or the start of its text. */
export function runName(run: Pick<AgentRun, "sourceTitle" | "ragAngle" | "sourceText">): string {
  return runTitle(run) ?? "Untitled run";
}
