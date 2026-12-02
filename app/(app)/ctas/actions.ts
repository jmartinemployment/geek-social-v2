"use server";

import { refresh } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/repurposing/server";
import type { CtaInput } from "@/lib/repurposing/types";

/** The form's fields as GeekAPI's CTA. GeekAPI checks the lengths and that the address is an absolute https one. */
function ctaFrom(form: FormData): CtaInput | string {
  const label = String(form.get("label") ?? "").trim();
  const purpose = String(form.get("purpose") ?? "").trim();
  const targetUrl = String(form.get("targetUrl") ?? "").trim();
  if (!label) return "Give the CTA a label.";
  if (!targetUrl) return "Give the CTA the address it sends people to.";
  return { label, purpose, targetUrl, isActive: form.get("isActive") === "on" };
}

export async function createCta(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = ctaFrom(form);
  if (typeof input === "string") return { ok: false, error: input };
  const result = await act(async () => {
    await actionApi.createCta(input);
    return `Added "${input.label}".`;
  });
  if (result.ok) refresh();
  return result;
}

export async function updateCta(ctaId: string, _previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const input = ctaFrom(form);
  if (typeof input === "string") return { ok: false, error: input };
  const result = await act(async () => {
    await actionApi.updateCta(ctaId, input);
    return `Saved "${input.label}".`;
  });
  if (result.ok) refresh();
  return result;
}

export async function deleteCta(ctaId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteCta(ctaId);
    return "Deleted.";
  });
  if (result.ok) refresh();
  return result;
}
