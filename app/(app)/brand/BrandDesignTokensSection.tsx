"use client";

import { useActionState, useState } from "react";
import { saveBrandDesignTokens } from "@/app/(app)/brand/actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  CAROUSEL_ASPECT_RATIOS,
  CAROUSEL_LOGO_PLACEMENTS,
  CAROUSEL_RENDER_LIMITS,
  bestInkOn,
  contrastRatio,
  isValidHexColor,
  logoPlacementLabel,
  meetsBodyAA,
  meetsHeadlineAA,
  parseBrandDesignTokens,
  validateBrandDesignTokens,
  type BrandDesignTokens,
} from "@/lib/carousel-layout";
import type { BrandProfile } from "@/lib/geekapi/brand-types";
import { canManageBrandBrain, roleLabel } from "@/lib/geekapi/team-types";

export function BrandDesignTokensSection({ profile, role }: { profile: BrandProfile | null; role: string }) {
  const editable = canManageBrandBrain(role);
  const toast = useToast();
  const [tokens, setTokens] = useState<BrandDesignTokens>(() => parseBrandDesignTokens(profile?.brandDesignTokensJson));
  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveBrandDesignTokens>> | null, form: FormData) => {
    const answer = await saveBrandDesignTokens(prev, form);
    if (answer.ok) toast.success(answer.message ?? "Saved.");
    return answer;
  }, null);

  const violations = validateBrandDesignTokens(tokens);
  const bodyRatio = isValidHexColor(tokens.textHex) && isValidHexColor(tokens.backgroundHex)
    ? contrastRatio(tokens.textHex, tokens.backgroundHex)
    : null;
  const headlineRatio = isValidHexColor(tokens.primaryHex) && isValidHexColor(tokens.backgroundHex)
    ? contrastRatio(tokens.primaryHex, tokens.backgroundHex)
    : null;
  const coverInk = bestInkOn(tokens.primaryHex);
  const coverRatio = isValidHexColor(tokens.primaryHex) ? contrastRatio(coverInk, tokens.primaryHex) : null;
  const accentInk = bestInkOn(tokens.accentHex);
  const accentRatio = isValidHexColor(tokens.accentHex) ? contrastRatio(accentInk, tokens.accentHex) : null;

  const setColor = (key: "primaryHex" | "secondaryHex" | "accentHex" | "backgroundHex" | "textHex") => (value: string) =>
    setTokens((prev) => ({ ...prev, [key]: value.toUpperCase() }));

  const colorFields: Array<{ key: "primaryHex" | "secondaryHex" | "accentHex" | "backgroundHex" | "textHex"; label: string }> = [
    { key: "primaryHex", label: "Primary color (cover & headers)" },
    { key: "secondaryHex", label: "Secondary color (borders & labels)" },
    { key: "accentHex", label: "Accent color (CTA & callouts)" },
    { key: "backgroundHex", label: "Slide background" },
    { key: "textHex", label: "Body text color" },
  ];

  return (
    <Panel
      title="Brand design tokens"
      help={
        editable
          ? "Applied deterministically to LinkedIn PDF and Instagram multi-image carousels. Body text must meet WCAG AA 4.50:1 and large display headlines 3.00:1."
          : `Signed in as ${roleLabel(role)}. Only workspace owners and admins can edit design tokens.`
      }
    >
      {!profile ? (
        <Notice tone="warn">Save your brand profile above before customizing Brand Design Tokens.</Notice>
      ) : (
        <form action={submit} className="space-y-5">
          <input type="hidden" name="displayName" value={profile.displayName} />
          <input type="hidden" name="canonicalBrandName" value={profile.canonicalBrandName} />
          <input type="hidden" name="canonicalDomain" value={profile.canonicalDomain ?? ""} />
          <input type="hidden" name="primaryCtaText" value={profile.primaryCtaText ?? ""} />
          <input type="hidden" name="primaryCtaUrl" value={profile.primaryCtaUrl ?? ""} />

          <fieldset disabled={!editable || pending} className="grid gap-4 md:grid-cols-3 disabled:opacity-75">
            {colorFields.map(({ key, label }) => {
              const value = tokens[key];
              const pickerValue = isValidHexColor(value) ? value : "#0B162A";
              return (
                <div key={key} className="space-y-1">
                  <label htmlFor={`token-${key}`} className={labelClass}>
                    {label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={`${label} swatch`}
                      value={pickerValue}
                      onChange={(event) => setColor(key)(event.currentTarget.value)}
                      className="h-10 w-12 cursor-pointer rounded-[3px] border border-field bg-white p-1"
                    />
                    <input
                      id={`token-${key}`}
                      name={key}
                      value={value}
                      maxLength={7}
                      onChange={(event) => setColor(key)(event.currentTarget.value)}
                      className={`${fieldClass} font-mono`}
                    />
                  </div>
                </div>
              );
            })}

            <div className="space-y-1">
              <label htmlFor="token-safeMarginPx" className={labelClass}>
                Safe margin ({CAROUSEL_RENDER_LIMITS.safeMarginMinPx} to {CAROUSEL_RENDER_LIMITS.safeMarginMaxPx} px)
              </label>
              <input
                id="token-safeMarginPx"
                name="safeMarginPx"
                type="number"
                min={CAROUSEL_RENDER_LIMITS.safeMarginMinPx}
                max={CAROUSEL_RENDER_LIMITS.safeMarginMaxPx}
                value={tokens.safeMarginPx}
                onChange={(event) =>
                  setTokens((prev) => ({
                    ...prev,
                    safeMarginPx: Number.parseInt(event.currentTarget.value || "88", 10),
                  }))
                }
                className={fieldClass}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="token-defaultCarouselAspectRatio" className={labelClass}>
                Default carousel aspect ratio
              </label>
              <select
                id="token-defaultCarouselAspectRatio"
                name="defaultCarouselAspectRatio"
                value={tokens.defaultCarouselAspectRatio}
                onChange={(event) => setTokens((prev) => ({ ...prev, defaultCarouselAspectRatio: event.currentTarget.value }))}
                className={fieldClass}
              >
                {CAROUSEL_ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio === "4:5" ? "4:5 Portrait (1080x1350)" : "1:1 Square (1080x1080)"}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="token-logoPlacement" className={labelClass}>
                Logo placement
              </label>
              <select
                id="token-logoPlacement"
                name="logoPlacement"
                value={tokens.logoPlacement}
                onChange={(event) => setTokens((prev) => ({ ...prev, logoPlacement: event.currentTarget.value }))}
                className={fieldClass}
              >
                {CAROUSEL_LOGO_PLACEMENTS.map((placement) => (
                  <option key={placement} value={placement}>
                    {logoPlacementLabel(placement)}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="border border-line">
              <div className="border-b border-line bg-ground px-4 py-2 text-xs font-semibold text-soft">
                Live WCAG AA contrast checks
              </div>
              <table className={tableClass.table}>
                <tbody>
                  <tr>
                    <td className={tableClass.cell}>Body text on background (&gt;= 4.50:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{bodyRatio !== null ? `${bodyRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={bodyRatio !== null && meetsBodyAA(bodyRatio) ? "good" : "bad"}>
                        {bodyRatio !== null && meetsBodyAA(bodyRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr>
                    <td className={tableClass.cell}>Primary headline on background (&gt;= 3.00:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{headlineRatio !== null ? `${headlineRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={headlineRatio !== null && meetsHeadlineAA(headlineRatio) ? "good" : "bad"}>
                        {headlineRatio !== null && meetsHeadlineAA(headlineRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr>
                    <td className={tableClass.cell}>Cover ink on primary surface (&gt;= 4.50:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{coverRatio !== null ? `${coverRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={coverRatio !== null && meetsBodyAA(coverRatio) ? "good" : "bad"}>
                        {coverRatio !== null && meetsBodyAA(coverRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                  <tr className="last:[&>td]:border-b-0">
                    <td className={tableClass.cell}>Accent callout contrast (&gt;= 3.00:1)</td>
                    <td className={`${tableClass.cell} font-mono text-xs`}>{accentRatio !== null ? `${accentRatio.toFixed(2)}:1` : "Invalid hex"}</td>
                    <td className={`${tableClass.cell} text-right`}>
                      <Badge tone={accentRatio !== null && meetsHeadlineAA(accentRatio) ? "good" : "bad"}>
                        {accentRatio !== null && meetsHeadlineAA(accentRatio) ? "AA pass" : "Below AA"}
                      </Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-2 gap-3 border border-line bg-ground p-4">
              <div
                className="flex flex-col justify-between border border-line p-4"
                style={{ backgroundColor: isValidHexColor(tokens.primaryHex) ? tokens.primaryHex : "#0B162A", color: coverInk }}
              >
                <div className="h-1.5 w-10" style={{ backgroundColor: isValidHexColor(tokens.accentHex) ? tokens.accentHex : "#C83803" }} />
                <p className="mt-3 font-heading text-sm font-bold leading-snug">Cover slide preview</p>
                <p className="mt-2 text-xs opacity-90">{profile.canonicalBrandName}</p>
              </div>
              <div
                className="flex flex-col justify-between border border-line p-4"
                style={{
                  backgroundColor: isValidHexColor(tokens.backgroundHex) ? tokens.backgroundHex : "#FFFFFF",
                  color: isValidHexColor(tokens.textHex) ? tokens.textHex : "#0B162A",
                }}
              >
                <p className="font-heading text-sm font-bold" style={{ color: isValidHexColor(tokens.primaryHex) ? tokens.primaryHex : "#0B162A" }}>
                  Interior slide
                </p>
                <p className="mt-2 text-xs leading-relaxed">Body text rendered at 28pt minimum floor.</p>
                <span
                  className="mt-3 inline-block px-2 py-1 text-center text-xs font-bold"
                  style={{ backgroundColor: isValidHexColor(tokens.accentHex) ? tokens.accentHex : "#C83803", color: accentInk }}
                >
                  Call to action
                </span>
              </div>
            </div>
          </div>

          {violations.length > 0 ? <ErrorNote message={violations.map((v) => v.message).join(" ")} /> : null}
          {result && !result.ok ? <ErrorNote message={result.error} /> : null}

          {editable ? (
            <button type="submit" disabled={pending || violations.length > 0} className={buttonClass.primary}>
              {pending ? "Saving design tokens…" : "Save design tokens"}
            </button>
          ) : null}
        </form>
      )}
    </Panel>
  );
}
