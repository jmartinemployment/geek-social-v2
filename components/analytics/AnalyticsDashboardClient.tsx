"use client";

import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  ANALYTICS_WINDOWS,
  ANALYTICS_WINDOW_LABELS,
  formatCount,
  formatEngagementRateBps,
  formatNullableCount,
  formatShortDate,
  type AnalyticsOverview,
  type AnalyticsWindow,
  type FormatAnalyticsReport,
  type LineageAnalyticsReport,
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
import { formatPublishingRefusal, platformWords, postTypeWords, sourceTypeWords } from "@/lib/words";

export type RefreshMetricsResult = { ok: true; message?: string } | { ok: false; error: string };
export type RefreshMetricsHandler = (postId: string) => Promise<RefreshMetricsResult>;
export type GenerateStrategyHandler = (days?: number) => Promise<RefreshMetricsResult>;
export type ApplyBestTimesHandler = (queueId: string, slots: SmartQueueSlotSpec[]) => Promise<RefreshMetricsResult>;

function formatBestFormatLabel(bestFormat: string | null): string {
  if (!bestFormat) return "Pending metrics";
  const [platform, postType] = bestFormat.split(":");
  if (!platform || !postType) return bestFormat;
  return `${platformWords(platform)} ${postTypeWords(postType)}`;
}

function sourceTypeLabel(sourceType: string): string {
  if (sourceType === "standalone") return "Standalone";
  if (sourceType === "rag_page") return "Indexed page";
  if (sourceType === "repurpose") return "Repurpose run";
  return sourceTypeWords(sourceType);
}

/**
 * Normalized cross-platform analytics and repurposing lineage dashboard.
 * Built with utilitarian-editorial tables and deterministic math; zero polling (live updates arrive via SignalR).
 */
export function AnalyticsDashboardClient({
  windowKey,
  overview,
  formats,
  lineage,
  onRefreshPostMetrics,
  strategyReport = null,
  bestTimes = null,
  queues = [],
  onGenerateStrategy,
  onApplyBestTimesToQueue,
  workspaceName = "Workspace",
}: {
  windowKey: AnalyticsWindow;
  overview: AnalyticsOverview;
  formats: FormatAnalyticsReport;
  lineage: LineageAnalyticsReport;
  onRefreshPostMetrics: RefreshMetricsHandler;
  strategyReport?: StrategyReport | null;
  bestTimes?: BestTimesReport | null;
  queues?: SmartQueueDetail[];
  onGenerateStrategy?: GenerateStrategyHandler;
  onApplyBestTimesToQueue?: ApplyBestTimesHandler;
  workspaceName?: string;
}) {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [refreshingPostId, setRefreshingPostId] = useState<string | null>(null);
  const [feedbackByPost, setFeedbackByPost] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [strategyFeedback, setStrategyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [bestTimeFeedback, setBestTimeFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedQueueId, setSelectedQueueId] = useState<string>(queues[0]?.queue.id ?? "");
  const [pdfTitle, setPdfTitle] = useState<string>(`${workspaceName} Social Performance Report`);
  const [pdfFooter, setPdfFooter] = useState<string>("");
  const [includeLogo, setIncludeLogo] = useState<boolean>(true);
  const [isPending, startTransition] = useTransition();

  const toggleAsset = (assetKey: string) => {
    setExpandedKeys((prev) => ({ ...prev, [assetKey]: !prev[assetKey] }));
  };

  const handleRefresh = (postId: string) => {
    setRefreshingPostId(postId);
    startTransition(async () => {
      try {
        const res = await onRefreshPostMetrics(postId);
        setFeedbackByPost((prev) => ({
          ...prev,
          [postId]: res.ok
            ? { ok: true, text: res.message ?? "Metrics refreshed." }
            : { ok: false, text: formatPublishingRefusal(res.error) },
        }));
      } catch (err) {
        setFeedbackByPost((prev) => ({
          ...prev,
          [postId]: { ok: false, text: err instanceof Error ? formatPublishingRefusal(err.message) : "Could not refresh metrics." },
        }));
      } finally {
        setRefreshingPostId((current) => (current === postId ? null : current));
      }
    });
  };

  const windowSwitcher = (
    <nav aria-label="Date range" className="flex flex-wrap gap-1.5">
      {ANALYTICS_WINDOWS.map((option) => {
        const active = option === windowKey;
        return (
          <Link
            key={option}
            href={`/analytics?days=${option}`}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold no-underline transition-colors ${
              active
                ? "border-orange bg-orange text-white shadow-2xs"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-navy"
            }`}
          >
            {ANALYTICS_WINDOW_LABELS[option]}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="space-y-6">
      <Panel
        title={`Workspace overview (${ANALYTICS_WINDOW_LABELS[windowKey]})`}
        actions={windowSwitcher}
        help="Engagement rate is computed deterministically in basis points (engagements divided by reach, falling back to impressions or video views). Missing counts stay unavailable rather than zero."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <KpiCell
            label="Published posts"
            value={formatCount(overview.publishedPosts)}
            detail={`${formatCount(overview.postsWithMetrics)} synced`}
          />
          <KpiCell label="Impressions" value={formatCount(overview.impressions)} />
          <KpiCell label="Reach" value={formatCount(overview.reach)} />
          <KpiCell label="Engagements" value={formatCount(overview.engagements)} detail="Likes, comments, shares, saves" />
          <KpiCell
            label="Weighted engagement"
            value={formatEngagementRateBps(overview.weightedEngagementRateBps)}
            detail="Deterministic bps"
          />
          <KpiCell
            label="Clicks and conversions"
            value={formatCount(overview.clicks)}
            detail={counted(overview.conversions, "conversion")}
          />
        </div>

        {overview.byPlatform.length > 0 ? (
          <div className="mt-5 overflow-x-auto border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-soft">By network</h3>
            <table className={tableClass.table}>
              <thead>
                <tr>
                  <th className={tableClass.head}>Network</th>
                  <th className={tableClass.head}>Published</th>
                  <th className={tableClass.head}>Impressions</th>
                  <th className={tableClass.head}>Reach</th>
                  <th className={tableClass.head}>Engagements</th>
                  <th className={tableClass.head}>Weighted ER</th>
                  <th className={tableClass.head}>Clicks</th>
                </tr>
              </thead>
              <tbody>
                {overview.byPlatform.map((row) => (
                  <tr key={row.platform}>
                    <td className={`${tableClass.cell} font-semibold text-navy`}>{platformWords(row.platform)}</td>
                    <td className={tableClass.cell}>
                      {formatCount(row.publishedPosts)} ({formatCount(row.postsWithMetrics)} synced)
                    </td>
                    <td className={tableClass.cell}>{formatCount(row.impressions)}</td>
                    <td className={tableClass.cell}>{formatCount(row.reach)}</td>
                    <td className={tableClass.cell}>{formatCount(row.engagements)}</td>
                    <td className={tableClass.cell}>{formatEngagementRateBps(row.weightedEngagementRateBps)}</td>
                    <td className={tableClass.cell}>{formatCount(row.clicks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4">
            <Notice tone="info">No published posts in this window yet. Metrics sync automatically at 1h, 6h, 24h, 7d, and 30d after publish.</Notice>
          </div>
        )}
      </Panel>

      <Panel
        title="Channel and format ROI"
        flush
        help={`Cohorts with fewer than ${formats.minSampleSize} published posts are flagged as insufficient sample so small-N outliers are never mistaken for winning formats.`}
      >
        {formats.formats.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">Publish across your connected networks to compare format engagement rates.</Notice>
          </div>
        ) : (
          <table className={tableClass.table}>
            <thead>
              <tr>
                <th className={tableClass.head}>Network</th>
                <th className={tableClass.head}>Format</th>
                <th className={tableClass.head}>Sample size</th>
                <th className={tableClass.head}>Mean ER</th>
                <th className={tableClass.head}>Median ER</th>
                <th className={tableClass.head}>Total reach</th>
                <th className={tableClass.head}>Clicks</th>
                <th className={tableClass.head}>Confidence</th>
              </tr>
            </thead>
            <tbody>
              {formats.formats.map((row) => (
                <tr key={`${row.platform}:${row.postType}`}>
                  <td className={`${tableClass.cell} font-semibold text-navy`}>{platformWords(row.platform)}</td>
                  <td className={tableClass.cell}>{postTypeWords(row.postType)}</td>
                  <td className={tableClass.cell}>{formatCount(row.sampleSize)}</td>
                  <td className={tableClass.cell}>{formatEngagementRateBps(row.meanEngagementRateBps)}</td>
                  <td className={tableClass.cell}>{formatEngagementRateBps(row.medianEngagementRateBps)}</td>
                  <td className={tableClass.cell}>{formatCount(row.totalReach)}</td>
                  <td className={tableClass.cell}>{formatCount(row.totalClicks)}</td>
                  <td className={tableClass.cell}>
                    {row.insufficientSample ? (
                      <Badge tone="warn">Insufficient sample (&lt;{formats.minSampleSize})</Badge>
                    ) : (
                      <Badge tone="good">Sufficient sample</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title="Repurposing lineage"
        flush
        help="Each row rolls up every published post, carousel, graphic, and Short derived from one source asset. Expand a row to inspect each published piece or trigger a one-shot metric refresh."
      >
        {lineage.assets.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">No published repurposing lineage in this window yet.</Notice>
          </div>
        ) : (
          <table className={tableClass.table}>
            <thead>
              <tr>
                <th className={tableClass.head}>Source asset</th>
                <th className={tableClass.head}>Derived pieces</th>
                <th className={tableClass.head}>Combined reach</th>
                <th className={tableClass.head}>Engagements</th>
                <th className={tableClass.head}>Clicks</th>
                <th className={tableClass.head}>Best format</th>
                <th className={tableClass.head}>Latest published</th>
              </tr>
            </thead>
            <tbody>
              {lineage.assets.map((asset, index) => {
                const assetKey = asset.runId ?? `standalone-${index}`;
                const expanded = Boolean(expandedKeys[assetKey]);
                return (
                  <Fragment key={assetKey}>
                    <tr>
                      <td className={tableClass.cell}>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => toggleAsset(assetKey)}
                          className="text-left font-semibold text-navy underline-offset-2 hover:text-orange hover:underline"
                        >
                          {expanded ? "Hide" : "Show"} {asset.sourceTitle}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-soft">
                          <Badge tone="neutral">{sourceTypeLabel(asset.sourceType)}</Badge>
                          {asset.runId ? (
                            <Link href={`/post/${asset.runId}`} className="text-brand-ocean-blue underline-offset-2 hover:underline">
                              Open run
                            </Link>
                          ) : null}
                        </div>
                      </td>
                      <td className={tableClass.cell}>{counted(asset.derivedPostCount, "piece")}</td>
                      <td className={tableClass.cell}>{formatCount(asset.combinedReach)}</td>
                      <td className={tableClass.cell}>{formatCount(asset.combinedEngagements)}</td>
                      <td className={tableClass.cell}>{formatCount(asset.combinedClicks)}</td>
                      <td className={tableClass.cell}>{formatBestFormatLabel(asset.bestFormat)}</td>
                      <td className={tableClass.cell}>{formatShortDate(asset.latestPublishedAt)}</td>
                    </tr>
                    {expanded ? (
                      <tr>
                        <td colSpan={7} className="border-b border-line bg-[#fafbfd] px-5 py-4">
                          <div className="overflow-x-auto border border-line bg-white">
                            <table className={tableClass.table}>
                              <thead>
                                <tr>
                                  <th className={tableClass.head}>Published piece</th>
                                  <th className={tableClass.head}>Impressions</th>
                                  <th className={tableClass.head}>Reach</th>
                                  <th className={tableClass.head}>Likes / Comments / Shares / Saves</th>
                                  <th className={tableClass.head}>ER</th>
                                  <th className={tableClass.head}>Clicks</th>
                                  <th className={tableClass.head}>Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {asset.derivedPosts.map((post) => {
                                  const feedback = feedbackByPost[post.postId];
                                  const busy = isPending && refreshingPostId === post.postId;
                                  return (
                                    <tr key={post.postId}>
                                      <td className={tableClass.cell}>
                                        <div className="font-semibold text-navy">
                                          {platformWords(post.platform)} {postTypeWords(post.postType)}
                                        </div>
                                        {post.title ? <div className="text-xs text-navy">{post.title}</div> : null}
                                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-soft">
                                          <span>Published {formatShortDate(post.publishedAt)}</span>
                                          {post.platformUrl ? (
                                            <a
                                              href={post.platformUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="font-semibold text-brand-ocean-blue underline-offset-2 hover:underline"
                                            >
                                              View on {platformWords(post.platform)}
                                            </a>
                                          ) : null}
                                        </div>
                                        {post.metricNote ? <p className="mt-1 text-xs text-soft">{post.metricNote}</p> : null}
                                        {feedback ? (
                                          <div className="mt-2">
                                            {feedback.ok ? (
                                              <Notice tone="good">{feedback.text}</Notice>
                                            ) : (
                                              <ErrorNote message={feedback.text} />
                                            )}
                                          </div>
                                        ) : null}
                                      </td>
                                      <td className={tableClass.cell}>{formatNullableCount(post.impressions)}</td>
                                      <td className={tableClass.cell}>{formatNullableCount(post.reach)}</td>
                                      <td className={tableClass.cell}>
                                        {formatNullableCount(post.likes)} / {formatNullableCount(post.comments)} / {formatNullableCount(post.shares)} /{" "}
                                        {formatNullableCount(post.saves)}
                                      </td>
                                      <td className={tableClass.cell}>{formatEngagementRateBps(post.engagementRateBps)}</td>
                                      <td className={tableClass.cell}>{formatCount(post.clicks)}</td>
                                      <td className={tableClass.cell}>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => handleRefresh(post.postId)}
                                          className={buttonClass.secondary}
                                        >
                                          {busy ? "Refreshing..." : "Refresh metrics"}
                                        </button>
                                        <div className="mt-1 text-[11px] text-soft">Last synced: {formatShortDate(post.lastSyncedAt)}</div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      {/* Sprint 12: Strategy Insights (Performance Attribution & Content Strategist) */}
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

      {/* Sprint 12: Best Times to Post */}
      {bestTimes ? (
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
      ) : null}

      {/* Sprint 12: White-Label Agency PDF Report Export */}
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
    </div>
  );
}

function KpiCell({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="border border-line bg-[#fafbfd] px-3.5 py-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-soft">{label}</div>
      <div className="mt-1 font-heading text-2xl font-extrabold text-navy">{value}</div>
      {detail ? <div className="mt-0.5 text-xs text-soft">{detail}</div> : null}
    </div>
  );
}
