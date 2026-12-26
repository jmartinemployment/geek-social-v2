import type { Metadata } from "next";
import { Suspense } from "react";
import { AgencySubNav } from "@/app/(app)/agency/AgencySubNav";
import { BillingClient } from "@/app/(app)/agency/billing/BillingClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Plans & billing" };

export default function AgencyBillingPage() {
  return (
    <PageFrame
      title="Plans & billing"
      intro="Track client workspace quotas, connected channel usage, and white-label entitlements across tiers."
    >
      <AgencySubNav />
      <Suspense fallback={<Skeleton lines={6} />}>
        <BillingBody />
      </Suspense>
    </PageFrame>
  );
}

async function BillingBody() {
  const active = await requireWorkspace();
  if (!active.ok) return <ReadFailed what="Your workspace" error={active.error} />;

  const billing = await outcome(() => renderApi.agencyBilling());
  if (!billing.ok) return <ReadFailed what="Your billing plan" error={billing.error} />;

  return <BillingClient initial={billing.value} />;
}
