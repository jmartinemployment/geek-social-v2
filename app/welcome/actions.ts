"use server";

import { redirect } from "next/navigation";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";

/** The sign-up's second half: makes the person's one workspace, then starts their first run. */
export async function createWorkspace(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { ok: false, error: "Give your workspace a name." };
  const result = await act(async () => {
    await actionApi.createTenant(name);
  });
  if (!result.ok) return result;
  redirect("/repurpose/new");
}
