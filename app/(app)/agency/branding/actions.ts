"use server";

import { revalidatePath } from "next/cache";
import { errorText } from "@/lib/errors";
import type { AgencyPortalAlias, AgencyPortalView, UpsertAgencyPortalInput } from "@/lib/geekapi/agency-types";
import { actionApi } from "@/lib/geekapi/server";

export type BrandingActionResult<T = AgencyPortalView> =
  | { ok: true; data: T; message: string }
  | { ok: false; error: string };

export async function saveAgencyPortalAction(input: UpsertAgencyPortalInput): Promise<BrandingActionResult<AgencyPortalView>> {
  try {
    const saved = await actionApi.saveAgencyPortal(input);
    revalidatePath("/agency/branding");
    return { ok: true, data: saved, message: "White-label branding saved." };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function addPortalDomainAction(host: string, isPrimary: boolean): Promise<BrandingActionResult<AgencyPortalAlias>> {
  try {
    const alias = await actionApi.addPortalDomain(host, isPrimary);
    revalidatePath("/agency/branding");
    return { ok: true, data: alias, message: `Added ${alias.host}. Point your CNAME record to verify.` };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function verifyPortalDomainAction(host: string, setPrimary: boolean): Promise<BrandingActionResult<AgencyPortalAlias>> {
  try {
    const alias = await actionApi.verifyPortalDomain(host, setPrimary);
    revalidatePath("/agency/branding");
    return { ok: true, data: alias, message: `${alias.host} is verified and live.` };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

export async function removePortalDomainAction(host: string): Promise<BrandingActionResult<{ removed: boolean }>> {
  try {
    const removed = await actionApi.removePortalDomain(host);
    revalidatePath("/agency/branding");
    return { ok: true, data: removed, message: `Removed ${host}.` };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}
