"use client";

import Image from "next/image";
import { useState } from "react";
import { Badge } from "@/components/ui";
import { isWarningIssue } from "@/components/videos/storyboard-helpers";
import type { GuardrailIssue } from "@/lib/geekapi/video/types";

export function GeneratedMediaPreview({
  mediaId,
  alt,
  width,
  height,
  testId,
}: {
  mediaId: string;
  alt: string;
  width: number;
  height: number;
  testId: string;
}) {
  const [failedMediaId, setFailedMediaId] = useState<string | null>(null);
  const broken = failedMediaId === mediaId;
  const src = `/api/videos/media/${encodeURIComponent(mediaId)}`;

  if (broken) {
    return (
      <div
        data-testid={`${testId}-fallback`}
        className="flex aspect-video w-full flex-col items-center justify-center rounded-lg border border-line bg-white px-4 py-6 text-center text-xs text-soft"
      >
        <p className="m-0 font-semibold text-navy">Preview image could not be loaded.</p>
        <p className="m-0 mt-1 font-mono text-[11px]">{mediaId}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-white">
      <Image
        data-testid={testId}
        src={src}
        alt={alt}
        width={width}
        height={height}
        unoptimized
        onError={() => setFailedMediaId(mediaId)}
        className="aspect-video h-auto w-full object-cover"
      />
    </div>
  );
}

export function FieldGuardrailIssues({
  fieldKey,
  issues,
}: {
  fieldKey: string;
  issues: GuardrailIssue[];
}) {
  if (issues.length === 0) return null;

  return (
    <ul data-testid={`guardrail-field-${fieldKey}`} className="mt-1.5 space-y-1.5 text-xs">
      {issues.map((issue, idx) => {
        const warning = isWarningIssue(issue);
        return (
          <li
            key={`${issue.code}-${idx}`}
            className={`rounded-md border px-2.5 py-1.5 ${
              warning
                ? "border-status-wait/35 bg-status-wait-bg text-[#744200]"
                : "border-status-bad/35 bg-status-bad-bg text-status-bad"
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={warning ? "warn" : "bad"}>{warning ? "Warning" : "Blocker"}</Badge>
              <span className="font-medium">{issue.message}</span>
            </div>
            {issue.suggestion ? (
              <p className="m-0 mt-0.5 text-[11px] opacity-90">Suggestion: {issue.suggestion}</p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
