"use client";

import { useId } from "react";
import { fieldClass, labelClass } from "@/components/ui";
import type { UtmParams } from "@/lib/geekapi/publishing/types";
import { DEFAULT_UTM_MEDIUM, buildUtmPreview } from "@/lib/utm";
import { platformWords } from "@/lib/words";

export interface UtmParamsFieldProps {
  linkUrl: string | null | undefined;
  platforms: string[];
  draftId?: string | null;
  value: UtmParams;
  onChange: (next: UtmParams) => void;
  disabled?: boolean;
}

/**
 * Standardized UTM parameters editor shared across ScheduleControls and PostComposer.
 * Displays UTM campaign at top level, optional overrides for source/medium/content/term,
 * and live standardized outgoing URL previews per non-Instagram platform.
 */
export function UtmParamsField({
  linkUrl,
  platforms,
  draftId = null,
  value,
  onChange,
  disabled = false,
}: UtmParamsFieldProps) {
  const idPrefix = useId();
  const previews = platforms
    .map((platform) => ({
      platform,
      url: buildUtmPreview(linkUrl, platform, draftId, value),
    }))
    .filter((entry): entry is { platform: string; url: string } => entry.url !== null);

  if (previews.length === 0) return null;

  const update = (key: keyof UtmParams, raw: string) => {
    onChange({ ...value, [key]: raw });
  };

  return (
    <div className="space-y-2 rounded-xl border border-line bg-slate-50/60 p-3">
      <div className="space-y-1">
        <label htmlFor={`${idPrefix}-campaign`} className={labelClass}>
          UTM campaign (optional)
        </label>
        <input
          id={`${idPrefix}-campaign`}
          type="text"
          disabled={disabled}
          className={fieldClass}
          value={value.campaign ?? ""}
          onChange={(event) => update("campaign", event.target.value)}
          placeholder="e.g. q4-launch"
        />
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer font-semibold text-navy hover:text-orange">
          More UTM parameters (source, medium, content, term)
        </summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-source`} className="mb-1 block text-xs font-semibold text-navy">
              UTM source
            </label>
            <input
              id={`${idPrefix}-source`}
              type="text"
              disabled={disabled}
              className={fieldClass}
              value={value.source ?? ""}
              onChange={(event) => update("source", event.target.value)}
              placeholder="Defaults to platform name"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-medium`} className="mb-1 block text-xs font-semibold text-navy">
              UTM medium
            </label>
            <input
              id={`${idPrefix}-medium`}
              type="text"
              disabled={disabled}
              className={fieldClass}
              value={value.medium ?? ""}
              onChange={(event) => update("medium", event.target.value)}
              placeholder={`Default: ${DEFAULT_UTM_MEDIUM}`}
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-content`} className="mb-1 block text-xs font-semibold text-navy">
              UTM content
            </label>
            <input
              id={`${idPrefix}-content`}
              type="text"
              disabled={disabled}
              className={fieldClass}
              value={value.content ?? ""}
              onChange={(event) => update("content", event.target.value)}
              placeholder="Defaults to draft id"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-term`} className="mb-1 block text-xs font-semibold text-navy">
              UTM term
            </label>
            <input
              id={`${idPrefix}-term`}
              type="text"
              disabled={disabled}
              className={fieldClass}
              value={value.term ?? ""}
              onChange={(event) => update("term", event.target.value)}
              placeholder="Optional keyword"
            />
          </div>
        </div>
      </details>

      <div className="space-y-1 text-xs text-soft">
        <p className="font-semibold text-navy">
          Outgoing link preview{previews.length > 1 ? "s" : ""}:
        </p>
        {previews.map(({ platform, url }) => (
          <p key={platform} className="m-0">
            {previews.length > 1 ? <span className="font-semibold text-navy">{platformWords(platform)}: </span> : null}
            <code className="break-all font-mono text-[11px] text-navy">{url}</code>
          </p>
        ))}
      </div>
    </div>
  );
}
