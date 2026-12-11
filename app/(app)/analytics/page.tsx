import type { Metadata } from "next";
import { Suspense } from "react";
import {
  applyBestTimesToQueueAction,
  generateStrategyReportAction,
  refreshPostMetricsAction,
} from "@/app/(app)/analytics/actions";
import { AnalyticsDashboardClient } from "@/components/analytics/AnalyticsDashboardClient";
import { LiveRefresh } from "@/components/LiveRefresh";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { parseAnalyticsWindow } from "@/lib/geekapi/publishing/analytics-types";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <PageFrame
      title="Analytics"
      intro="Normalized cross-platform engagement metrics, format confidence cohorts, repurposing lineage ROI, verified strategy insights, best times to post, and white-label PDF reports."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <AnalyticsBody searchParams={searchParams} />
      </Suspense>
      <LiveRefresh events={["MetricsUpdated", "PostUpdated", "AccountUpdated", "StrategyReportUpdated", "SmartQueueUpdated"]} />
    </PageFrame>
  );
}

async function AnalyticsBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const windowKey = parseAnalyticsWindow(params.days);

  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [overview, formats, lineage, latestStrategy, bestTimes, queues] = await Promise.all([
    outcome(() => renderApi.analyticsOverview(windowKey)),
    outcome(() => renderApi.analyticsFormats(windowKey)),
    outcome(() => renderApi.analyticsLineage(windowKey)),
    outcome(() => renderApi.latestStrategy()),
    outcome(() => renderApi.bestTimes(null, windowKey === "all" ? "90" : windowKey)),
    outcome(() => renderApi.smartQueues()),
  ]);

  if (!overview.ok) return <ReadFailed what="Your analytics overview" error={overview.error} />;
  if (!formats.ok) return <ReadFailed what="Your format performance" error={formats.error} />;
  if (!lineage.ok) return <ReadFailed what="Your repurposing lineage" error={lineage.error} />;

  return (
    <AnalyticsDashboardClient
      windowKey={windowKey}
      overview={overview.value}
      formats={formats.value}
      lineage={lineage.value}
      onRefreshPostMetrics={refreshPostMetricsAction}
      strategyReport={latestStrategy.ok ? latestStrategy.value : null}
      bestTimes={bestTimes.ok ? bestTimes.value : null}
      queues={queues.ok ? queues.value : []}
      onGenerateStrategy={generateStrategyReportAction}
      onApplyBestTimesToQueue={applyBestTimesToQueueAction}
      workspaceName={workspace.value.workspace.name}
    />
  );
}
