import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { sendFromAction, sendFromRoute, sendWhileRendering, type Send } from "@/lib/api-client";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import { verifySession } from "@/lib/dal";
import { publishingApi } from "@/lib/geekapi/publishing/api";
import { runsApi } from "@/lib/geekapi/runs/api";
import { videoApi } from "@/lib/geekapi/video/api";
import { workspaceApi, type WorkspaceView } from "@/lib/geekapi/workspace";

/** GeekAPI's areas this app calls: the workspace, Content Creator's runs and drafts, Publishing's posts and accounts, and Geek-Video. */
function geekApi(send: Send) {
  return { ...workspaceApi(send), ...runsApi(send), ...publishingApi(send), ...videoApi(send) };
}

export type GeekApi = ReturnType<typeof geekApi>;

/** GeekAPI as the signed-in person while a page renders: never renews (see `lib/api-client.ts`). */
export const renderApi = geekApi(sendWhileRendering);
/** GeekAPI as the signed-in person from a Server Action. */
export const actionApi = geekApi(sendFromAction);
/** GeekAPI as the signed-in person from a Route Handler the browser fetches. */
export const routeApi = geekApi(sendFromRoute);

/**
 * A read whose refusal the page shows in place. Only an ApiError becomes a failed Outcome: a redirect (how an ended
 * sign-in leaves a render) and a bug in this app still throw.
 */
export async function outcome<T>(read: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await read() };
  } catch (err) {
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}

/**
 * The signed-in person's workspace, read once per render. A person with none is sent to /welcome, which makes it; any other
 * refusal is returned for the page to say. Called inside a page's <Suspense> boundary, because it reads the request.
 */
export const requireWorkspace = cache(async (): Promise<Outcome<WorkspaceView>> => {
  await verifySession();
  try {
    return { ok: true, value: await renderApi.workspace() };
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") redirect("/welcome");
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
});

/** What a Server Action answers a form with: done, or the sentence that says why not. */
export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/** Runs a Server Action's call; an ApiError becomes the form's error, a redirect and a bug still throw. */
export async function act(run: () => Promise<string | void>): Promise<ActionResult> {
  try {
    const message = await run();
    return message ? { ok: true, message } : { ok: true };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    throw err;
  }
}
