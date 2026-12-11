import type { Metadata } from "next";
import { Suspense } from "react";
import { refreshPostMetricsAction } from "@/app/(app)/analytics/actions";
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
      intro="Normalized cross-platform engagement metrics, format confidence cohorts, and repurposing lineage ROI from every source asset."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <AnalyticsBody searchParams={searchParams} />
      </Suspense>
      <LiveRefresh events={["MetricsUpdated", "PostUpdated", "AccountUpdated"]} />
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

  const [overview, formats, lineage] = await Promise.all([
    outcome(() => renderApi.analyticsOverview(windowKey)),
    outcome(() => renderApi.analyticsFormats(windowKey)),
    outcome(() => renderApi.analyticsLineage(windowKey)),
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
    />
  );
}
