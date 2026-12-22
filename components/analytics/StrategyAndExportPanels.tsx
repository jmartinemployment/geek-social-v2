"use client";

import { useState, useTransition } from "react";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  formatCount,
  formatEngagementRateBps,
  type AnalyticsWindow,
} from "@/lib/geekapi/publishing/analytics-types";
import {
  buildPdfReportUrl,
  dayOfWeekLabel,
  formatDeltaBps,
  formatSlotTime,
  strategyStatusLabel,
  type BestTimesReport,
  type SmartQueueDetail,
  type SmartQueueSlotSpec,
  type StrategyReport,
} from "@/lib/geekapi/publishing/strategy-queues-types";
import { platformWords } from "@/lib/words";

export type StrategyActionResult = { ok: true; message?: string } | { ok: false; error: string };
export type GenerateStrategyHandler = (days?: number) => Promise<StrategyActionResult>;
export type ApplyBestTimesHandler = (queueId: string, slots: SmartQueueSlotSpec[]) => Promise<StrategyActionResult>;

export function StrategyInsightsPanel({
  windowKey,
  strategyReport,
  onGenerateStrategy,
}: {
  windowKey: AnalyticsWindow;
  strategyReport: StrategyReport | null;
  onGenerateStrategy?: GenerateStrategyHandler;
}) {
  const [strategyFeedback, setStrategyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <Panel
      title="Strategy insights"
      help="Recommendations are generated strictly from cohorts with at least 5 published posts. Every cohort key and metric delta is verified in C# code."
      actions={
        onGenerateStrategy ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              setStrategyFeedback(null);
              startTransition(async () => {
                try {
                  const daysNum = windowKey === "all" ? 90 : Number(windowKey);
                  const res = await onGenerateStrategy(daysNum);
                  setStrategyFeedback(
                    res.ok
                      ? { ok: true, text: res.message ?? "Strategy report generated." }
                      : { ok: false, text: res.error },
                  );
                } catch (err) {
                  setStrategyFeedback({
                    ok: false,
                    text: err instanceof Error ? err.message : "Could not generate strategy report.",
                  });
                }
              });
            }}
            className={buttonClass.primary}
          >
            {isPending ? "Generating..." : "Generate Strategy Report"}
          </button>
        ) : null
      }
    >
      <div className="space-y-4">
        {strategyFeedback ? (
          strategyFeedback.ok ? (
            <Notice tone="good">{strategyFeedback.text}</Notice>
          ) : (
            <ErrorNote message={strategyFeedback.text} />
          )
        ) : null}

        {!strategyReport ? (
          <Notice tone="info">
            No strategy report has been generated yet. Click Generate Strategy Report once you have at least 5
            published posts in a format, time slot, or lineage cohort.
          </Notice>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-soft">
              <Badge
                tone={
                  strategyReport.status === "completed"
                    ? "good"
                    : strategyReport.status === "failed"
                      ? "bad"
                      : "warn"
                }
              >
                {strategyStatusLabel(strategyReport.status)}
              </Badge>
              <span>
                Period: {strategyReport.periodStart} to {strategyReport.periodEnd}
              </span>
              {strategyReport.suppressedCohortCount > 0 ? (
                <Badge tone="warn">
                  {counted(strategyReport.suppressedCohortCount, "small-sample cohort")} suppressed (N &lt; 5)
                </Badge>
              ) : null}
            </div>

            {strategyReport.status === "failed" ? (
              <ErrorNote message={strategyReport.statusReason ?? "Strategy report generation failed."} />
            ) : strategyReport.status !== "completed" ? (
              <Notice tone="warn">
                {strategyReport.statusReason ??
                  "Not enough qualifying cohorts (N >= 5) exist yet to make data-backed strategy recommendations."}
              </Notice>
            ) : strategyReport.recommendations.length === 0 ? (
              <Notice tone="info">
                {strategyReport.statusReason ?? "No verified recommendations were produced for this window."}
              </Notice>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {strategyReport.recommendations.map((rec) => (
                  <article key={rec.supportingCohortKey} className="space-y-2 border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="m-0 font-heading text-base font-bold text-navy">{rec.title}</h3>
                      <Badge tone={rec.priority === "high" ? "warn" : "neutral"}>{rec.priority}</Badge>
                    </div>
                    <p className="m-0 text-sm text-navy">{rec.action}</p>
                    <p className="m-0 text-xs text-soft">{rec.rationale}</p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Badge tone="neutral">{rec.supportingCohortLabel}</Badge>
                      <Badge tone="neutral">N={rec.sampleSize}</Badge>
                      <Badge tone={rec.supportingMetricDeltaBps >= 0 ? "good" : "warn"}>
                        {formatDeltaBps(rec.supportingMetricDeltaBps)}
                      </Badge>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

export function BestTimesPanel({
  bestTimes,
  queues,
  onApplyBestTimesToQueue,
}: {
  bestTimes: BestTimesReport;
  queues: SmartQueueDetail[];
  onApplyBestTimesToQueue?: ApplyBestTimesHandler;
}) {
  const [bestTimeFeedback, setBestTimeFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedQueueId, setSelectedQueueId] = useState<string>(queues[0]?.queue.id ?? "");
  const [isPending, startTransition] = useTransition();

  return (
    <Panel
      title="Best times to post"
      help={`Deterministic local-time engagement scoring (${bestTimes.timeZone}). Slots with fewer than 5 published posts are explicitly flagged as insufficient sample.`}
      actions={
        onApplyBestTimesToQueue && queues.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target Smart Queue"
              value={selectedQueueId}
              onChange={(e) => setSelectedQueueId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-navy shadow-2xs"
            >
              {queues.map((q) => (
                <option key={q.queue.id} value={q.queue.id}>
                  {q.queue.name} ({platformWords(q.queue.platform)})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={
                isPending ||
                !selectedQueueId ||
                bestTimes.slots.filter((s) => !s.insufficientSample).length === 0
              }
              onClick={() => {
                const target = queues.find((q) => q.queue.id === selectedQueueId);
                if (!target) return;
                const qualifying = bestTimes.slots
                  .filter((s) => !s.insufficientSample && s.platform === target.queue.platform)
                  .slice(0, 7);
                const fallbackQualifying =
                  qualifying.length > 0
                    ? qualifying
                    : bestTimes.slots.filter((s) => !s.insufficientSample).slice(0, 5);
                if (fallbackQualifying.length === 0) {
                  setBestTimeFeedback({
                    ok: false,
                    text: "No qualifying (N >= 5) time slots exist yet to apply.",
                  });
                  return;
                }
                const specs: SmartQueueSlotSpec[] = fallbackQualifying.map((s) => ({
                  dayOfWeek: s.dayOfWeek,
                  localHour: s.localHour,
                  localMinute: 0,
                  isActive: true,
                }));
                setBestTimeFeedback(null);
                startTransition(async () => {
                  const res = await onApplyBestTimesToQueue(target.queue.id, specs);
                  setBestTimeFeedback(
                    res.ok
                      ? { ok: true, text: res.message ?? "Applied slots to Smart Queue." }
                      : { ok: false, text: res.error },
                  );
                });
              }}
              className={buttonClass.primary}
            >
              Apply Slots to Smart Queue
            </button>
          </div>
        ) : null
      }
    >
      <div className="space-y-3">
        {bestTimeFeedback ? (
          bestTimeFeedback.ok ? (
            <Notice tone="good">{bestTimeFeedback.text}</Notice>
          ) : (
            <ErrorNote message={bestTimeFeedback.text} />
          )
        ) : null}

        {bestTimes.slots.length === 0 ? (
          <Notice tone="info">No published posts in this window yet to score posting times.</Notice>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass.table}>
              <thead>
                <tr>
                  <th className={tableClass.head}>Platform</th>
                  <th className={tableClass.head}>Local slot</th>
                  <th className={tableClass.head}>Posts (N)</th>
                  <th className={tableClass.head}>Median ER</th>
                  <th className={tableClass.head}>Delta vs median</th>
                  <th className={tableClass.head}>Confidence</th>
                </tr>
              </thead>
              <tbody>
                {bestTimes.slots.slice(0, 12).map((slot) => (
                  <tr key={slot.cohortKey}>
                    <td className={tableClass.cell}>{platformWords(slot.platform)}</td>
                    <td className={tableClass.cell}>
                      {dayOfWeekLabel(slot.dayOfWeek)} {formatSlotTime(slot.localHour, 0)}
                    </td>
                    <td className={tableClass.cell}>{formatCount(slot.sampleSize)}</td>
                    <td className={tableClass.cell}>{formatEngagementRateBps(slot.medianEngagementRateBps)}</td>
                    <td className={tableClass.cell}>{formatDeltaBps(slot.deltaVsWorkspaceMedianBps)}</td>
                    <td className={tableClass.cell}>
                      {slot.insufficientSample ? (
                        <Badge tone="warn">Insufficient sample (N &lt; 5)</Badge>
                      ) : (
                        <Badge tone="good">Qualifying (N &gt;= 5)</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function PdfReportExportPanel({
  windowKey,
  workspaceName,
}: {
  windowKey: AnalyticsWindow;
  workspaceName: string;
}) {
  const [pdfTitle, setPdfTitle] = useState<string>(`${workspaceName} Social Performance Report`);
  const [pdfFooter, setPdfFooter] = useState<string>("");
  const [includeLogo, setIncludeLogo] = useState<boolean>(true);

  return (
    <Panel
      title="White-label agency PDF report"
      help="Deterministic QuestPDF report styled with your Brand Brain design tokens, KPI summary, format confidence table, top lineages, and verified strategy recommendations."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="pdf-report-title">
            Report title
          </label>
          <input
            id="pdf-report-title"
            type="text"
            value={pdfTitle}
            onChange={(e) => setPdfTitle(e.target.value)}
            maxLength={120}
            className={fieldClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="pdf-report-footer">
            White-label footer (optional)
          </label>
          <input
            id="pdf-report-footer"
            type="text"
            value={pdfFooter}
            onChange={(e) => setPdfFooter(e.target.value)}
            placeholder="Prepared by Your Agency Name"
            maxLength={180}
            className={fieldClass}
          />
        </div>
        <div className="flex flex-col justify-end gap-2">
          <label className="flex items-center gap-2 text-sm text-navy">
            <input
              type="checkbox"
              checked={includeLogo}
              onChange={(e) => setIncludeLogo(e.target.checked)}
            />
            <span>Include workspace logo in header</span>
          </label>
          <a
            href={buildPdfReportUrl({
              days: windowKey,
              title: pdfTitle,
              footer: pdfFooter,
              includeLogo,
            })}
            download
            className={`${buttonClass.primary} text-center no-underline`}
          >
            Download White-Label PDF Report
          </a>
        </div>
      </div>
    </Panel>
  );
}
