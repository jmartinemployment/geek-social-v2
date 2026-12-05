import { redirect } from "next/navigation";

/**
 * Runs and New run are one screen in two states (plans/screens.md, Stage 2 item 8; Jeff, 5 Dec 2026), so there is no list of runs:
 * /runs opens New run, whose "Open an earlier run" opens any run of the workspace.
 */
export default function Runs() {
  redirect("/runs/new");
}
