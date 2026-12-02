import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { sendFromAction, sendFromRoute, sendWhileRendering } from "@/lib/api-client";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import { repurposingApi, outcome } from "@/lib/repurposing/api";
import type { TenantView } from "@/lib/repurposing/types";
import { verifySession } from "@/lib/dal";

/** GeekAPI as the signed-in person while a page renders: never renews (see `lib/api-client.ts`). */
export const renderApi = repurposingApi(sendWhileRendering);
/** GeekAPI as the signed-in person from a Server Action. */
export const actionApi = repurposingApi(sendFromAction);
/** GeekAPI as the signed-in person from a Route Handler the browser fetches. */
export const routeApi = repurposingApi(sendFromRoute);

/**
 * The signed-in person's workspace, read once per render. A person with none is sent to /welcome to make it; any other
 * refusal is returned for the page to say. Called inside a page's <Suspense> boundary, because it reads the request.
 */
export const requireTenant = cache(async (): Promise<Outcome<TenantView>> => {
  await verifySession();
  try {
    return { ok: true, value: await renderApi.tenant() };
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") redirect("/welcome");
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
});

export { outcome };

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
