"use server";

import { revalidatePath } from "next/cache";
import { errorText } from "@/lib/errors";
import type { AgencyBillingView } from "@/lib/geekapi/agency-types";
import { actionApi } from "@/lib/geekapi/server";

export type BillingActionResult<T = AgencyBillingView> =
  | { ok: true; data: T; message: string }
  | { ok: false; error: string };

export async function selectAgencyPlanAction(planCode: string): Promise<BillingActionResult<AgencyBillingView>> {
  try {
    const updated = await actionApi.selectAgencyPlan(planCode);
    revalidatePath("/agency/billing");
    revalidatePath("/agency/branding");
    return { ok: true, data: updated, message: `Switched active plan to ${updated.activeTier.displayName}.` };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function startBillingCheckoutAction(planCode: string): Promise<BillingActionResult<{ url: string }>> {
  try {
    const res = await actionApi.createBillingCheckout(planCode);
    return { ok: true, data: res, message: "Redirecting to checkout..." };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function openBillingPortalAction(): Promise<BillingActionResult<{ url: string }>> {
  try {
    const res = await actionApi.createBillingPortal();
    return { ok: true, data: res, message: "Opening billing portal..." };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}
