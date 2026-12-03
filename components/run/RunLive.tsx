"use client";

import { useLiveEvent } from "@/components/LiveProvider";
import { useServerRefresh } from "@/lib/browser/use-server-refresh";
import type { AgentRunUpdatedMessage } from "@/lib/live-protocol";

/**
 * Reads the run's page again on the server when the run's status or step changes (its outputs are written when a step
 * ends) and after a resync. A message about a step alone leaves the page as it is: the timeline catches that up itself.
 */
export function RunLive({ runId, status, currentStep }: { runId: string; status: string; currentStep: string }) {
  const { refresh } = useServerRefresh();
  useLiveEvent("AgentRunUpdated", (body) => {
    const message = body as Partial<AgentRunUpdatedMessage> | null;
    if (message?.runId !== runId) return;
    if (message.status !== status || message.currentStep !== currentStep) refresh();
  });
  useLiveEvent("resync", refresh);
  return null;
}
