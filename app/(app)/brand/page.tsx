import type { Metadata } from "next";
import { Suspense } from "react";
import {
  addBrandMonitorAction,
  crawlBrandMonitorNowAction,
  refreshBrandStylometricsAction,
  removeBrandMonitorAction,
} from "@/app/(app)/brand/actions";
import {
  BrandDesignTokensSection,
  BrandFactsSection,
  BrandProfileForm,
  PolicyRulesSection,
} from "@/app/(app)/brand/BrandBrainClient";
import { BrandMonitorsSection, BrandStylometricsSection } from "@/components/brand/BrandMonitorsAndStylometricsClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Brand Brain" };

export default function BrandBrainPage() {
  return (
    <PageFrame
      title="Brand Brain"
      intro="Workspace identity, quantified brand voice stylometrics, domain monitors, deterministic copy policy rules, and verified facts."
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <BrandBrainBody />
      </Suspense>
    </PageFrame>
  );
}

async function BrandBrainBody() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [summary, monitorsRes] = await Promise.all([
    outcome(() => renderApi.brandSummary()),
    outcome(() => renderApi.brandMonitors()),
  ]);
  if (!summary.ok) return <ReadFailed what="Your Brand Brain" error={summary.error} />;

  const role = workspace.value.role ?? "owner";
  const { baseProfile, activeRules, facts } = summary.value;
  const monitors = monitorsRes.ok ? monitorsRes.value : [];

  return (
    <div className="space-y-6">
      <BrandProfileForm profile={baseProfile} role={role} />
      <BrandStylometricsSection profile={baseProfile} role={role} onRefresh={refreshBrandStylometricsAction} />
      <BrandMonitorsSection
        monitors={monitors}
        role={role}
        onAddMonitor={addBrandMonitorAction}
        onRemoveMonitor={removeBrandMonitorAction}
        onCrawlMonitorNow={crawlBrandMonitorNowAction}
      />
      <BrandDesignTokensSection profile={baseProfile} role={role} />
      <PolicyRulesSection profileId={baseProfile?.id ?? null} rules={activeRules} role={role} />
      <BrandFactsSection profileId={baseProfile?.id ?? null} facts={facts} role={role} />
    </div>
  );
}
