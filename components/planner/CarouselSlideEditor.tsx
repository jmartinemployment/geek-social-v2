"use client";

import { useState, useTransition } from "react";
import type { EditCarouselResult } from "@/app/(app)/planner/actions";
import { Badge, ErrorNote, Notice, buttonClass, fieldClass, labelClass } from "@/components/ui";
import {
  CAROUSEL_ASPECT_RATIOS,
  CAROUSEL_LAYOUT_TYPES,
  CAROUSEL_SLOT_LIMITS,
  blueprintFromDraft,
  layoutTypeLabel,
  parseRenderPreflight,
  slideEditorHints,
  slideRangeForPlatform,
  validateCarouselBlueprint,
  type CarouselBlueprint,
  type CarouselBlueprintSlide,
} from "@/lib/carousel-layout";
import { errorText } from "@/lib/errors";
import type { AgentRunDraft } from "@/lib/geekapi/runs/types";

interface CarouselSlideEditorProps {
  draft: AgentRunDraft;
  caption: string;
  readOnly: boolean;
  onEditCarousel?: (
    draftId: string,
    request: { title: string | null; bodyText: string; blueprint: CarouselBlueprint },
  ) => Promise<EditCarouselResult>;
  onRendered: (draft: AgentRunDraft) => void;
}

export function CarouselSlideEditor({
  draft,
  caption,
  readOnly,
  onEditCarousel,
  onRendered,
}: CarouselSlideEditorProps) {
  const [blueprint, setBlueprint] = useState<CarouselBlueprint>(() => blueprintFromDraft(draft));
  const [rendering, startRender] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);

  const preflight = parseRenderPreflight(draft.renderPreflightJson);
  const range = slideRangeForPlatform(draft.platform);
  const deckViolations = validateCarouselBlueprint(blueprint, draft.platform);
  const isPdf = draft.postType === "carousel_pdf";
  const stagedSlideIds = preflight?.stagedSlideMediaIds ?? [];

  const updateSlide = (index: number, patch: Partial<CarouselBlueprintSlide>) => {
    setBlueprint((prev) => ({
      ...prev,
      slides: prev.slides.map((slide, idx) => (idx === index ? { ...slide, ...patch } : slide)),
    }));
  };

  const addSlide = () => {
    if (blueprint.slides.length >= range.max) return;
    setBlueprint((prev) => ({
      ...prev,
      slides: [
        ...prev.slides,
        {
          layoutType: "bullet_list",
          headline: `Slide ${prev.slides.length + 1}`,
          bullets: ["Key point"],
          altText: `Slide ${prev.slides.length + 1} key point.`,
        },
      ],
    }));
  };

  const removeSlide = (index: number) => {
    if (blueprint.slides.length <= range.min) return;
    setBlueprint((prev) => ({
      ...prev,
      slides: prev.slides.filter((_, idx) => idx !== index),
    }));
  };

  const onRenderAndSave = () => {
    if (readOnly || !onEditCarousel || rendering || deckViolations.length > 0) return;
    setError(null);
    setNotice(null);
    startRender(async () => {
      try {
        const answer = await onEditCarousel(draft.id, {
          title: blueprint.title.trim() || draft.title,
          bodyText: caption,
          blueprint,
        });
        if (!answer.ok) {
          setError(answer.error);
          return;
        }
        onRendered(answer.draft);
        setPreviewRevision((n) => n + 1);
        setNotice("Carousel rendered, preflight passed, and draft saved for approval.");
      } catch (err) {
        setError(`Carousel could not be rendered: ${errorText(err)}`);
      }
    });
  };

  return (
    <section aria-label="Carousel slides and render preview" className="grid gap-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-soft">
            Carousel slides ({blueprint.slides.length} of {range.min} to {range.max})
          </h3>
          {preflight ? (
            <Badge tone={preflight.passed ? "good" : "bad"}>
              {preflight.passed
                ? `Preflight pass (${preflight.bodyContrastRatio.toFixed(1)}:1 AA, ${preflight.zeroOverflow ? "zero overflow" : "overflow"})`
                : "Preflight failed"}
            </Badge>
          ) : null}
        </div>
        {isPdf && draft.mediaId ? (
          <a
            href={`/api/drafts/${encodeURIComponent(draft.id)}/carousel.pdf?v=${previewRevision}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass.quiet}
          >
            Preview rendered PDF
          </a>
        ) : null}
      </div>

      {!isPdf && stagedSlideIds.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {stagedSlideIds.map((mediaId, idx) => (
            <div key={mediaId} className="border border-line bg-ground p-1">
              <img
                src={`/api/drafts/${encodeURIComponent(draft.id)}/carousel/slides/${idx}?v=${previewRevision}`}
                alt={blueprint.slides[idx]?.altText || `Carousel slide ${idx + 1}`}
                className="aspect-[4/5] w-full object-cover"
              />
              <p className="mt-1 text-center text-[11px] text-soft">Slide {idx + 1}</p>
            </div>
          ))}
        </div>
      ) : null}

      {readOnly ? (
        <ol className="grid gap-2">
          {blueprint.slides.map((slide, idx) => (
            <li key={idx} className="rounded-[3px] border border-line bg-ground px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-navy">
                  Slide {idx + 1}: {slide.headline || "(untitled)"}
                </span>
                <Badge tone="neutral">{layoutTypeLabel(slide.layoutType)}</Badge>
              </div>
              {slide.bullets && slide.bullets.length > 0 ? (
                <ul className="mt-1 list-disc pl-4 text-soft">
                  {slide.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              ) : slide.body ? (
                <p className="mt-1 text-soft">{slide.body}</p>
              ) : null}
              <p className="mt-1 text-[11px] text-soft">Alt text: {slide.altText}</p>
            </li>
          ))}
        </ol>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <label htmlFor={`carousel-aspect-${draft.id}`} className={labelClass}>
                Aspect ratio
              </label>
              <select
                id={`carousel-aspect-${draft.id}`}
                value={blueprint.aspectRatio}
                onChange={(e) => setBlueprint((prev) => ({ ...prev, aspectRatio: e.currentTarget.value }))}
                className={fieldClass}
              >
                {CAROUSEL_ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={addSlide}
              disabled={blueprint.slides.length >= range.max}
              className={buttonClass.secondary}
            >
              Add slide
            </button>
          </div>

          {blueprint.slides.map((slide, idx) => {
            const hints = slideEditorHints(slide, idx, draft.platform);
            return (
              <div key={idx} className="grid gap-2.5 rounded-[3px] border border-line bg-[#fafbfd] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-navy">Slide {idx + 1}</span>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Slide ${idx + 1} layout type`}
                      value={slide.layoutType}
                      onChange={(e) => updateSlide(idx, { layoutType: e.currentTarget.value })}
                      className="rounded-[3px] border border-field bg-white px-2 py-1 text-xs text-navy"
                    >
                      {CAROUSEL_LAYOUT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {layoutTypeLabel(type)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeSlide(idx)}
                      disabled={blueprint.slides.length <= range.min}
                      className={buttonClass.quiet}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor={`slide-${idx}-headline`} className="block text-xs font-semibold text-navy">
                    Headline ({slide.headline.length}/{CAROUSEL_SLOT_LIMITS.cover.headlineMaxChars})
                  </label>
                  <input
                    id={`slide-${idx}-headline`}
                    type="text"
                    value={slide.headline}
                    onChange={(e) => updateSlide(idx, { headline: e.currentTarget.value })}
                    className={fieldClass}
                  />
                </div>

                {slide.layoutType === "stat_callout" ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor={`slide-${idx}-statValue`} className="block text-xs font-semibold text-navy">
                        Stat value ({(slide.statValue ?? "").length}/{CAROUSEL_SLOT_LIMITS.stat_callout.statValueMaxChars})
                      </label>
                      <input
                        id={`slide-${idx}-statValue`}
                        type="text"
                        value={slide.statValue ?? ""}
                        onChange={(e) => updateSlide(idx, { statValue: e.currentTarget.value })}
                        className={fieldClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`slide-${idx}-statLabel`} className="block text-xs font-semibold text-navy">
                        Stat label ({(slide.statLabel ?? "").length}/{CAROUSEL_SLOT_LIMITS.stat_callout.statLabelMaxChars})
                      </label>
                      <input
                        id={`slide-${idx}-statLabel`}
                        type="text"
                        value={slide.statLabel ?? ""}
                        onChange={(e) => updateSlide(idx, { statLabel: e.currentTarget.value })}
                        className={fieldClass}
                      />
                    </div>
                  </div>
                ) : null}

                {slide.layoutType === "bullet_list" ? (
                  <div className="space-y-1">
                    <label htmlFor={`slide-${idx}-bullets`} className="block text-xs font-semibold text-navy">
                      Bullets (one per line, max {CAROUSEL_SLOT_LIMITS.bullet_list.maxBullets} x {CAROUSEL_SLOT_LIMITS.bullet_list.bulletMaxChars} chars)
                    </label>
                    <textarea
                      id={`slide-${idx}-bullets`}
                      rows={3}
                      value={(slide.bullets ?? []).join("\n")}
                      onChange={(e) =>
                        updateSlide(idx, {
                          bullets: e.currentTarget.value.split("\n"),
                        })
                      }
                      className={fieldClass}
                    />
                  </div>
                ) : slide.layoutType === "quote" ? (
                  <div className="grid gap-2">
                    <div className="space-y-1">
                      <label htmlFor={`slide-${idx}-quote`} className="block text-xs font-semibold text-navy">
                        Quote ({(slide.quoteText ?? "").length}/{CAROUSEL_SLOT_LIMITS.quote.quoteMaxChars})
                      </label>
                      <textarea
                        id={`slide-${idx}-quote`}
                        rows={2}
                        value={slide.quoteText ?? ""}
                        onChange={(e) => updateSlide(idx, { quoteText: e.currentTarget.value })}
                        className={fieldClass}
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`slide-${idx}-attr`} className="block text-xs font-semibold text-navy">
                        Verified citation attribution ({(slide.quoteAttribution ?? "").length}/{CAROUSEL_SLOT_LIMITS.quote.attributionMaxChars})
                      </label>
                      <input
                        id={`slide-${idx}-attr`}
                        type="text"
                        value={slide.quoteAttribution ?? ""}
                        onChange={(e) => updateSlide(idx, { quoteAttribution: e.currentTarget.value })}
                        className={fieldClass}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label htmlFor={`slide-${idx}-body`} className="block text-xs font-semibold text-navy">
                      Body ({(slide.body ?? "").length}/{CAROUSEL_SLOT_LIMITS.cover.subtitleMaxChars})
                    </label>
                    <textarea
                      id={`slide-${idx}-body`}
                      rows={2}
                      value={slide.body ?? ""}
                      onChange={(e) => updateSlide(idx, { body: e.currentTarget.value })}
                      className={fieldClass}
                    />
                  </div>
                )}

                {slide.layoutType === "cta" ? (
                  <div className="space-y-1">
                    <label htmlFor={`slide-${idx}-cta`} className="block text-xs font-semibold text-navy">
                      CTA button label ({(slide.ctaLabel ?? "").length}/{CAROUSEL_SLOT_LIMITS.cta.ctaLabelMaxChars})
                    </label>
                    <input
                      id={`slide-${idx}-cta`}
                      type="text"
                      value={slide.ctaLabel ?? ""}
                      onChange={(e) => updateSlide(idx, { ctaLabel: e.currentTarget.value })}
                      className={fieldClass}
                    />
                  </div>
                ) : null}

                <div className="space-y-1">
                  <label htmlFor={`slide-${idx}-alt`} className="block text-xs font-semibold text-navy">
                    Accessible alt text ({slide.altText.length}/{CAROUSEL_SLOT_LIMITS.altTextMaxChars})
                  </label>
                  <input
                    id={`slide-${idx}-alt`}
                    type="text"
                    value={slide.altText}
                    onChange={(e) => updateSlide(idx, { altText: e.currentTarget.value })}
                    className={fieldClass}
                  />
                </div>

                {hints.length > 0 ? (
                  <div aria-live="polite" className="grid gap-0.5 text-xs font-semibold text-status-wait">
                    {hints.map((hint) => (
                      <p key={hint}>{hint}</p>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}

          {notice ? <Notice tone="good">{notice}</Notice> : null}
          {error ? <ErrorNote message={error} /> : null}

          {onEditCarousel ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRenderAndSave}
                disabled={rendering || deckViolations.length > 0}
                className={buttonClass.primary}
              >
                {rendering ? "Rendering carousel…" : "Render and save carousel"}
              </button>
              <span className="text-xs text-soft">Re-runs copy guardrails, WCAG contrast, and 28pt zero-overflow check.</span>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
