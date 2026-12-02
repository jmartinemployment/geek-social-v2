import { Badge, type BadgeTone } from "@/components/ui";
import { stepWords, workflowStatusWords } from "@/lib/words";

const TONE: Record<string, BadgeTone> = {
  queued: "neutral",
  waiting_for_vps: "warn",
  in_progress: "busy",
  completed: "good",
  failed: "bad",
};

/** A run's status, and the step it is on while it is not finished. */
export function RunStatus({ status, step }: { status: string; step: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Badge tone={TONE[status] ?? "neutral"}>{workflowStatusWords(status)}</Badge>
      {status === "completed" || status === "failed" ? null : <span className="text-xs text-muted-foreground">{stepWords(step)}</span>}
    </span>
  );
}
