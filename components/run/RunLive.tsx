"use client";

import { useLiveEvent } from "@/components/LiveProvider";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";
import type { WorkflowProgressMessage } from "@/lib/live-protocol";

/**
 * Reads the run's page again on the server when the run's status or step changes (its outputs are written when a step
 * ends) and after a resync. A message about a log alone leaves the page as it is: the timeline catches that up itself.
 */
export function RunLive({ workflowId, status, currentStep }: { workflowId: string; status: string; currentStep: string }) {
  const { refresh } = useServerRefresh();
  useLiveEvent("WorkflowProgressUpdated", (body) => {
    const message = body as Partial<WorkflowProgressMessage> | null;
    if (message?.workflowId !== workflowId) return;
    if (message.status !== status || message.currentStep !== currentStep) refresh();
  });
  useLiveEvent("resync", refresh);
  return null;
}
