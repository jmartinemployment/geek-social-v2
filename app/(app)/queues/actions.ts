"use server";

import { revalidatePath } from "next/cache";
import type { SmartQueuePlatform, SmartQueueSlotSpec } from "@/lib/geekapi/publishing/strategy-queues-types";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";

export async function createSmartQueueAction(payload: {
  name: string;
  category: string;
  platform: SmartQueuePlatform;
  accountId: string;
  evergreenEnabled: boolean;
  minRecycleDays: number;
  timeZone: string;
}): Promise<ActionResult> {
  return act(async () => {
    const created = await actionApi.createSmartQueue(payload);
    revalidatePath("/queues");
    return `Created Smart Queue "${created.queue.name}".`;
  });
}

export async function updateSmartQueueAction(
  queueId: string,
  payload: {
    name: string;
    category: string;
    evergreenEnabled: boolean;
    minRecycleDays: number;
    timeZone: string;
  },
): Promise<ActionResult> {
  return act(async () => {
    const updated = await actionApi.updateSmartQueue(queueId, payload);
    revalidatePath("/queues");
    return `Saved settings for "${updated.queue.name}".`;
  });
}

export async function setSmartQueuePausedAction(queueId: string, isPaused: boolean): Promise<ActionResult> {
  return act(async () => {
    await actionApi.setSmartQueuePaused(queueId, isPaused);
    revalidatePath("/queues");
    return isPaused ? "Smart Queue paused." : "Smart Queue resumed.";
  });
}

export async function deleteSmartQueueAction(queueId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.deleteSmartQueue(queueId);
    revalidatePath("/queues");
    return "Smart Queue deleted.";
  });
}

export async function replaceSmartQueueSlotsAction(queueId: string, slots: SmartQueueSlotSpec[]): Promise<ActionResult> {
  return act(async () => {
    const saved = await actionApi.replaceSmartQueueSlots(queueId, slots);
    revalidatePath("/queues");
    return `Saved ${saved.length} weekly slot(s).`;
  });
}

export async function enqueueSmartQueueItemAction(queueId: string, draftId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.enqueueSmartQueueItem(queueId, draftId);
    revalidatePath("/queues");
    return "Draft added to Smart Queue.";
  });
}

export async function removeSmartQueueItemAction(queueId: string, itemId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.removeSmartQueueItem(queueId, itemId);
    revalidatePath("/queues");
    return "Removed item from Smart Queue.";
  });
}

export async function advanceSmartQueueAction(queueId: string): Promise<ActionResult> {
  return act(async () => {
    const res = await actionApi.advanceSmartQueue(queueId);
    revalidatePath("/queues");
    revalidatePath("/planner");
    return res.message;
  });
}
