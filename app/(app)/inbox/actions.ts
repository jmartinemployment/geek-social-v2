"use server";

import { revalidatePath } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";

export async function assignInboxThreadAction(threadId: string, assignedToUserId: string | null): Promise<ActionResult> {
  return act(async () => {
    await actionApi.assignInboxThread(threadId, assignedToUserId);
    revalidatePath("/inbox");
    return assignedToUserId ? "Thread assigned." : "Thread unassigned.";
  });
}

export async function updateInboxThreadStatusAction(threadId: string, status: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.updateInboxThreadStatus(threadId, status);
    revalidatePath("/inbox");
    return `Thread marked ${status.replace("_", " ")}.`;
  });
}

export async function acquireInboxLockAction(threadId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.acquireInboxLock(threadId, 120);
    revalidatePath("/inbox");
    return "Collision lock acquired for 120 seconds.";
  });
}

export async function releaseInboxLockAction(threadId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.releaseInboxLock(threadId);
    revalidatePath("/inbox");
    return "Collision lock released.";
  });
}

export async function sendInboxReplyAction(threadId: string, bodyText: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.sendInboxReply(threadId, bodyText);
    revalidatePath("/inbox");
    return "Reply dispatched and recorded.";
  });
}

export async function resyncInboxAccountAction(accountId: string): Promise<ActionResult> {
  return act(async () => {
    const res = await actionApi.resyncInboxAccount(accountId);
    revalidatePath("/inbox");
    return `Resynced ${res.messagesScanned} comment(s): ${res.messagesInserted} new across ${res.threadsTouched} thread(s).`;
  });
}

export async function createInboxSavedReplyAction(title: string, bodyText: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.createInboxSavedReply(title, bodyText);
    revalidatePath("/inbox");
    return "Saved reply added.";
  });
}

export async function deleteInboxSavedReplyAction(replyId: string): Promise<ActionResult> {
  return act(async () => {
    await actionApi.deleteInboxSavedReply(replyId);
    revalidatePath("/inbox");
    return "Saved reply removed.";
  });
}
