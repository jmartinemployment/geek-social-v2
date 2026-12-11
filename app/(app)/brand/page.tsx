import type { Metadata } from "next";
import { Suspense } from "react";
import {
  BrandDesignTokensSection,
  BrandFactsSection,
  BrandProfileForm,
  PolicyRulesSection,
} from "@/app/(app)/brand/BrandBrainClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Brand Brain" };

export default function BrandBrainPage() {
  return (
    <PageFrame
      title="Brand Brain"
      intro="Workspace identity, deterministic copy policy rules and verified facts enforced before any draft enters review or publishing."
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

  const summary = await outcome(() => renderApi.brandSummary());
  if (!summary.ok) return <ReadFailed what="Your Brand Brain" error={summary.error} />;

  const role = workspace.value.role ?? "owner";
  const { baseProfile, activeRules, facts } = summary.value;

  return (
    <div className="space-y-6">
      <BrandProfileForm profile={baseProfile} role={role} />
      <BrandDesignTokensSection profile={baseProfile} role={role} />
      <PolicyRulesSection profileId={baseProfile?.id ?? null} rules={activeRules} role={role} />
      <BrandFactsSection profileId={baseProfile?.id ?? null} facts={facts} role={role} />
    </div>
  );
}
