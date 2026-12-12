"use server";

import { refresh, revalidatePath } from "next/cache";
import { act, actionApi, type ActionResult } from "@/lib/geekapi/server";
import type { UpsertTenantBrandInput } from "@/lib/geekapi/video/types";

const textOf = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optionalTextOf = (form: FormData, key: string) => {
  const value = textOf(form, key);
  return value.length > 0 ? value : null;
};

export async function saveBrandProfile(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.upsertBrandProfile({
      displayName: textOf(form, "displayName"),
      canonicalBrandName: textOf(form, "canonicalBrandName"),
      canonicalDomain: optionalTextOf(form, "canonicalDomain"),
      primaryCtaText: optionalTextOf(form, "primaryCtaText"),
      primaryCtaUrl: optionalTextOf(form, "primaryCtaUrl"),
    });
    return "Brand profile saved.";
  });
  if (result.ok) refresh();
  return result;
}

export async function saveBrandDesignTokens(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    const safeMarginRaw = Number.parseInt(textOf(form, "safeMarginPx"), 10);
    await actionApi.upsertBrandProfile({
      displayName: textOf(form, "displayName"),
      canonicalBrandName: textOf(form, "canonicalBrandName"),
      canonicalDomain: optionalTextOf(form, "canonicalDomain"),
      primaryCtaText: optionalTextOf(form, "primaryCtaText"),
      primaryCtaUrl: optionalTextOf(form, "primaryCtaUrl"),
      brandDesignTokensJson: {
        primaryHex: textOf(form, "primaryHex").toUpperCase(),
        secondaryHex: textOf(form, "secondaryHex").toUpperCase(),
        accentHex: textOf(form, "accentHex").toUpperCase(),
        backgroundHex: textOf(form, "backgroundHex").toUpperCase(),
        textHex: textOf(form, "textHex").toUpperCase(),
        safeMarginPx: Number.isFinite(safeMarginRaw) ? safeMarginRaw : 88,
        defaultCarouselAspectRatio: textOf(form, "defaultCarouselAspectRatio") || "4:5",
        logoPlacement: textOf(form, "logoPlacement") || "bottom_left",
      },
    });
    return "Brand design tokens saved.";
  });
  if (result.ok) refresh();
  return result;
}

export async function addBrandRule(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.createBrandRule({
      brandProfileId: textOf(form, "brandProfileId"),
      ruleType: textOf(form, "ruleType"),
      pattern: textOf(form, "pattern"),
      platformScope: optionalTextOf(form, "platformScope"),
      replacementOrHint: optionalTextOf(form, "replacementOrHint"),
      severity: textOf(form, "severity") || "blocker",
    });
    return "Policy rule added.";
  });
  if (result.ok) refresh();
  return result;
}

export async function removeBrandRule(ruleId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteBrandRule(ruleId);
    return "Policy rule removed.";
  });
  if (result.ok) refresh();
  return result;
}

export async function addBrandFact(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.createBrandFact({
      brandProfileId: textOf(form, "brandProfileId"),
      category: textOf(form, "category"),
      claimText: textOf(form, "claimText"),
      sourceUrl: optionalTextOf(form, "sourceUrl"),
    });
    return "Fact added as draft.";
  });
  if (result.ok) refresh();
  return result;
}

export async function setBrandFactStatus(factId: string, status: "approved" | "deprecated" | "draft"): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.updateBrandFactStatus(factId, status);
    return status === "approved" ? "Fact approved." : status === "deprecated" ? "Fact deprecated." : "Fact returned to draft.";
  });
  if (result.ok) refresh();
  return result;
}

export async function refreshBrandStylometricsAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    const crawlRunId = textOf(form, "crawlRunId");
    await actionApi.refreshBrandStylometrics(crawlRunId);
    return "Brand voice stylometrics refreshed from crawl blocks.";
  });
  if (result.ok) refresh();
  return result;
}

export async function addBrandMonitorAction(_previous: ActionResult | null, form: FormData): Promise<ActionResult> {
  const result = await act(async () => {
    const kind = textOf(form, "kind") === "competitor" ? "competitor" : "brand_site";
    const rawCadence = textOf(form, "cadence");
    const cadence = rawCadence === "biweekly" || rawCadence === "monthly" ? rawCadence : "weekly";
    await actionApi.createBrandMonitor({
      kind,
      label: textOf(form, "label"),
      seedUrl: textOf(form, "seedUrl"),
      cadence,
    });
    return "Domain monitor added.";
  });
  if (result.ok) refresh();
  return result;
}

export async function removeBrandMonitorAction(monitorId: string): Promise<ActionResult> {
  const result = await act(async () => {
    await actionApi.deleteBrandMonitor(monitorId);
    return "Domain monitor removed.";
  });
  if (result.ok) refresh();
  return result;
}

export async function crawlBrandMonitorNowAction(monitorId: string): Promise<ActionResult> {
  return act(async () => {
    const woke = await actionApi.crawlBrandMonitorNow(monitorId);
    return `Wake signal sent for ${woke.seedUrl} (${woke.crawlType}).`;
  });
}

export async function saveVideoBrandAction(input: UpsertTenantBrandInput): Promise<ActionResult> {
  const slug = input.slug.trim();
  const appName = input.appName.trim();
  if (!appName || !slug) {
    return { ok: false, error: "Enter both a video brand name and a brand slug before saving." };
  }

  const result = await act(async () => {
    await actionApi.updateVideoBrand({
      ...input,
      slug,
      appName,
    });
    return "Video brand kit saved.";
  });
  if (result.ok) {
    revalidatePath("/brand");
    revalidatePath("/videos");
  }
  return result;
}
