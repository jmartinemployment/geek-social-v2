"use client";

import { useState, useTransition } from "react";
import { Time } from "@/components/Time";
import { useToast } from "@/components/Toaster";
import { ErrorNote, Notice, Panel, buttonClass, fieldClass, labelClass } from "@/components/ui";
import { isValidHexColor } from "@/lib/carousel-layout";
import { canManageBrandBrain, roleLabel } from "@/lib/geekapi/team-types";
import type { TenantBrand, UpsertTenantBrandInput } from "@/lib/geekapi/video/types";

export type VideoBrandActionResult = { ok: true; message?: string } | { ok: false; error: string };

export const VIDEO_BRAND_ASSET_SLOTS = [
  { key: "logo_light", label: "Light logo", placeholder: "Images/logo-light.png or media URL" },
  { key: "mascot_front", label: "Mascot front", placeholder: "Images/robot/robot-facing-front.png or media URL" },
  { key: "mascot_left", label: "Mascot left", placeholder: "Images/robot/robot-facing-left.png or media URL" },
  { key: "mascot_right", label: "Mascot right", placeholder: "Images/robot/robot-facing-right.png or media URL" },
  {
    key: "mascot_greenscreen",
    label: "Mascot greenscreen",
    placeholder: "Images/robot/robot-greenscreen.mp4 or media URL",
  },
  { key: "outro_card", label: "Outro card", placeholder: "Images/outro-card.png or media URL" },
] as const;

const KNOWN_ASSET_KEYS = new Set<string>(VIDEO_BRAND_ASSET_SLOTS.map((slot) => slot.key));
const STANDARD_FPS_OPTIONS = [24, 30, 60] as const;
const STANDARD_RESOLUTIONS = ["1920x1080", "2560x1440", "3840x2160", "1280x720"] as const;

export function VideoBrandKitSection({
  brand,
  role,
  loadError = null,
  onSave,
}: {
  brand: TenantBrand | null;
  role: string;
  loadError?: string | null;
  onSave: (input: UpsertTenantBrandInput) => Promise<VideoBrandActionResult>;
}) {
  const editable = canManageBrandBrain(role);
  const toast = useToast();

  const [appName, setAppName] = useState(brand?.appName ?? "");
  const [slug, setSlug] = useState(brand?.slug ?? "");
  const [defaultVoiceId, setDefaultVoiceId] = useState(brand?.defaultVoiceId ?? "");
  const [defaultFps, setDefaultFps] = useState<number>(brand?.defaultFps ?? 30);
  const [defaultResolution, setDefaultResolution] = useState(
    brand?.defaultResolution ?? "1920x1080",
  );

  const [canvasColor, setCanvasColor] = useState(brand?.themeTokens?.canvasColor ?? "");
  const [accentColor, setAccentColor] = useState(brand?.themeTokens?.accentColor ?? "");
  const [accentHoverColor, setAccentHoverColor] = useState(
    brand?.themeTokens?.accentHoverColor ?? "",
  );
  const [headingFont, setHeadingFont] = useState(brand?.themeTokens?.headingFont ?? "");
  const [bodyFont, setBodyFont] = useState(brand?.themeTokens?.bodyFont ?? "");
  const [footerText, setFooterText] = useState(brand?.themeTokens?.footerText ?? "");

  const [assetSlots, setAssetSlots] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const slot of VIDEO_BRAND_ASSET_SLOTS) {
      initial[slot.key] = brand?.brandAssets?.[slot.key] ?? "";
    }
    return initial;
  });

  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();

  const fpsOptions = STANDARD_FPS_OPTIONS.includes(defaultFps as 24 | 30 | 60)
    ? [...STANDARD_FPS_OPTIONS]
    : [...STANDARD_FPS_OPTIONS, defaultFps].sort((a, b) => a - b);

  const resolutionOptions = STANDARD_RESOLUTIONS.includes(
    defaultResolution as (typeof STANDARD_RESOLUTIONS)[number],
  )
    ? [...STANDARD_RESOLUTIONS]
    : [defaultResolution, ...STANDARD_RESOLUTIONS];

  const submitSave = () => {
    if (!editable) return;

    const trimmedAppName = appName.trim();
    const trimmedSlug = slug.trim();
    if (!trimmedAppName || !trimmedSlug) {
      setSaveError("Enter both a video brand name and a brand slug before saving.");
      return;
    }

    const cleanedAssets: Record<string, string> = {};
    for (const slot of VIDEO_BRAND_ASSET_SLOTS) {
      const value = (assetSlots[slot.key] ?? "").trim();
      if (value) cleanedAssets[slot.key] = value;
    }
    if (brand?.brandAssets) {
      for (const [key, value] of Object.entries(brand.brandAssets)) {
        if (!KNOWN_ASSET_KEYS.has(key) && value.trim()) {
          cleanedAssets[key] = value.trim();
        }
      }
    }

    const payload: UpsertTenantBrandInput = {
      slug: trimmedSlug,
      appName: trimmedAppName,
      customDomain: brand?.customDomain ?? null,
      logoMediaId: brand?.logoMediaId ?? null,
      faviconMediaId: brand?.faviconMediaId ?? null,
      watermarkMediaId: brand?.watermarkMediaId ?? null,
      defaultVoiceId: defaultVoiceId.trim() || null,
      defaultFps,
      defaultResolution: defaultResolution.trim() || null,
      themeTokens: {
        canvasColor: canvasColor.trim() || null,
        accentColor: accentColor.trim() || null,
        accentHoverColor: accentHoverColor.trim() || null,
        headingFont: headingFont.trim() || null,
        bodyFont: bodyFont.trim() || null,
        footerText: footerText.trim() || null,
      },
      brandAssets: cleanedAssets,
    };

    startSave(async () => {
      setSaveError(null);
      const answer = await onSave(payload);
      if (answer.ok) {
        toast.success(answer.message ?? "Video brand kit saved.");
      } else {
        setSaveError(answer.error);
      }
    });
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitSave();
  };

  const colorFields = [
    {
      id: "video-brand-canvas-color",
      label: "Canvas color",
      value: canvasColor,
      setValue: setCanvasColor,
      fallbackSwatch: "#0B162A",
    },
    {
      id: "video-brand-accent-color",
      label: "Accent color",
      value: accentColor,
      setValue: setAccentColor,
      fallbackSwatch: "#C83803",
    },
    {
      id: "video-brand-accent-hover-color",
      label: "Accent hover color",
      value: accentHoverColor,
      setValue: setAccentHoverColor,
      fallbackSwatch: "#A92F02",
    },
  ];

  return (
    <Panel
      title="Video brand kit"
      help={
        editable
          ? "Controls default voice, frame rate, resolution, theme colors, typography, and named visual asset slots used by long-form storyboards and local renders."
          : `Signed in as ${roleLabel(role)}. Only workspace owners and admins can edit the video brand kit.`
      }
    >
      <div className="space-y-5">
        {loadError ? <ErrorNote message={loadError} /> : null}

        {!brand && !loadError ? (
          <Notice tone="info">
            No video brand kit is saved for this workspace yet. Configure the defaults below to style storyboards and local video renders.
          </Notice>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-6">
          <fieldset disabled={!editable || saving} className="space-y-6 disabled:opacity-75">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor="video-brand-app-name" className={labelClass}>
                  Video brand name
                </label>
                <input
                  id="video-brand-app-name"
                  type="text"
                  required
                  maxLength={120}
                  value={appName}
                  onChange={(event) => setAppName(event.currentTarget.value)}
                  placeholder="Your workspace brand name"
                  className={fieldClass}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="video-brand-slug" className={labelClass}>
                  Brand slug
                </label>
                <input
                  id="video-brand-slug"
                  type="text"
                  required
                  maxLength={80}
                  value={slug}
                  onChange={(event) => setSlug(event.currentTarget.value)}
                  placeholder="workspace-brand"
                  className={`${fieldClass} font-mono text-sm`}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="video-brand-voice" className={labelClass}>
                  Default voice ID
                </label>
                <input
                  id="video-brand-voice"
                  type="text"
                  maxLength={80}
                  value={defaultVoiceId}
                  onChange={(event) => setDefaultVoiceId(event.currentTarget.value)}
                  placeholder="am_mark"
                  className={`${fieldClass} font-mono text-sm`}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="video-brand-fps" className={labelClass}>
                  Default frame rate (FPS)
                </label>
                <select
                  id="video-brand-fps"
                  value={String(defaultFps)}
                  onChange={(event) => setDefaultFps(Number.parseInt(event.currentTarget.value, 10))}
                  className={fieldClass}
                >
                  {fpsOptions.map((fps) => (
                    <option key={fps} value={String(fps)}>
                      {fps} fps
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="video-brand-resolution" className={labelClass}>
                  Default resolution
                </label>
                <select
                  id="video-brand-resolution"
                  value={defaultResolution}
                  onChange={(event) => setDefaultResolution(event.currentTarget.value)}
                  className={fieldClass}
                >
                  {resolutionOptions.map((resolution) => (
                    <option key={resolution} value={resolution}>
                      {resolution}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="video-brand-footer-text" className={labelClass}>
                  Footer text
                </label>
                <input
                  id="video-brand-footer-text"
                  type="text"
                  maxLength={200}
                  value={footerText}
                  onChange={(event) => setFooterText(event.currentTarget.value)}
                  placeholder="Optional footer line for video overlays"
                  className={fieldClass}
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-5">
              <h3 className="font-heading text-sm font-bold text-navy">Theme tokens</h3>
              <div className="grid gap-4 md:grid-cols-3">
                {colorFields.map(({ id, label, value, setValue, fallbackSwatch }) => {
                  const swatchValue = isValidHexColor(value) ? value : fallbackSwatch;
                  return (
                    <div key={id} className="space-y-1">
                      <label htmlFor={id} className={labelClass}>
                        {label}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={`${label} swatch`}
                          value={swatchValue}
                          onChange={(event) => setValue(event.currentTarget.value.toUpperCase())}
                          className="h-10 w-12 cursor-pointer rounded-[3px] border border-field bg-white p-1"
                        />
                        <input
                          id={id}
                          type="text"
                          maxLength={7}
                          value={value}
                          onChange={(event) => setValue(event.currentTarget.value.toUpperCase())}
                          placeholder={fallbackSwatch}
                          className={`${fieldClass} font-mono`}
                        />
                      </div>
                    </div>
                  );
                })}

                <div className="space-y-1">
                  <label htmlFor="video-brand-heading-font" className={labelClass}>
                    Heading font
                  </label>
                  <input
                    id="video-brand-heading-font"
                    type="text"
                    maxLength={80}
                    value={headingFont}
                    onChange={(event) => setHeadingFont(event.currentTarget.value)}
                    placeholder="Sora"
                    className={fieldClass}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="video-brand-body-font" className={labelClass}>
                    Body font
                  </label>
                  <input
                    id="video-brand-body-font"
                    type="text"
                    maxLength={80}
                    value={bodyFont}
                    onChange={(event) => setBodyFont(event.currentTarget.value)}
                    placeholder="Figtree"
                    className={fieldClass}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 border-t border-line pt-5">
              <div className="space-y-0.5">
                <h3 className="font-heading text-sm font-bold text-navy">Named brand asset slots</h3>
                <p className="m-0 text-xs text-soft">
                  Map each visual slot to a local library alias (such as Images/robot/robot-facing-front.png) or a media URL.
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {VIDEO_BRAND_ASSET_SLOTS.map((slot) => (
                  <div key={slot.key} className="space-y-1">
                    <label htmlFor={`video-asset-${slot.key}`} className={labelClass}>
                      {slot.label}
                    </label>
                    <input
                      id={`video-asset-${slot.key}`}
                      type="text"
                      maxLength={500}
                      value={assetSlots[slot.key] ?? ""}
                      onChange={(event) => {
                        const next = event.currentTarget.value;
                        setAssetSlots((prev) => ({ ...prev, [slot.key]: next }));
                      }}
                      placeholder={slot.placeholder}
                      className={`${fieldClass} font-mono text-sm`}
                    />
                  </div>
                ))}
              </div>
            </div>
          </fieldset>

          {saveError ? <ErrorNote message={saveError} /> : null}

          {editable ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={submitSave} disabled={saving} className={buttonClass.primary}>
                {saving ? "Saving video brand kit..." : "Save video brand kit"}
              </button>
              {brand ? (
                <span className="text-xs text-soft">
                  Updated <Time value={brand.updatedAt} />
                </span>
              ) : null}
            </div>
          ) : null}
        </form>
      </div>
    </Panel>
  );
}
