import { runTitle } from "@/lib/geekapi/runs/names";
import type { AgentRun } from "@/lib/geekapi/runs/types";
import { startWords } from "@/lib/run-pieces";
import { runStatusWords } from "@/lib/words";

/**
 * "Open an earlier run", at the top of the run screen in both its states: Runs and New run are one screen, so the workspace's runs are
 * reached from it rather than from a list page of their own. Each run is kept to what tells it from the others (plans/screens.md,
 * Stage 2 item 8): when it started, what it started from, the words it was given, and its state. Read on the server; only these few
 * fields reach the browser.
 */
export interface EarlierRun {
  id: string;
  createdAt: string;
  /** What it started from, in the words Start from offers: "The brief", "A page", "Text", "A video". */
  start: string;
  /** The title, angle or start of the text it was given, or null when it was given none. */
  title: string | null;
  /** Its state, in the words every screen uses for it. */
  state: string;
}

/**
 * The workspace's runs as the picker lists them, in GeekAPI's order, which is newest first (GET agent-runs). `current` is the run the
 * screen shows: always listed, so the picker can say which run is open. One missing from GeekAPI's answer is older than every run it
 * answered (the answer is the newest runs), so it goes last.
 */
export function earlierRuns(runs: AgentRun[], current: AgentRun | null = null): EarlierRun[] {
  const all = current && !runs.some((run) => run.id === current.id) ? [...runs, current] : runs;
  return all.map((run) => ({
    id: run.id,
    createdAt: run.createdAt,
    start: startWords(run),
    title: runTitle(run),
    state: runStatusWords(run.status),
  }));
}

/** A run as the picker labels it: when it started, then what it started from, its words, and its state. */
export function earlierRunWords(run: EarlierRun, started: string): string {
  return [started, run.start, run.title, run.state].filter((part): part is string => Boolean(part)).join(" · ");
}
