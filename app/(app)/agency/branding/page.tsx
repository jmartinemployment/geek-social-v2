import type { Metadata } from "next";
import { Suspense } from "react";
import { AgencySubNav } from "@/app/(app)/agency/AgencySubNav";
import { BrandingStudioClient } from "@/app/(app)/agency/branding/BrandingStudioClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "White-label branding" };

export default function AgencyBrandingPage() {
  return (
    <PageFrame
      title="White-label branding"
      intro="Customize your agency portal name, logos, theme colors, legal links, and custom white-label domains."
    >
      <AgencySubNav />
      <Suspense fallback={<Skeleton lines={6} />}>
        <BrandingBody />
      </Suspense>
    </PageFrame>
  );
}

async function BrandingBody() {
  const active = await requireWorkspace();
  if (!active.ok) return <ReadFailed what="Your workspace" error={active.error} />;

  const portal = await outcome(() => renderApi.agencyPortal());
  if (!portal.ok) return <ReadFailed what="Your white-label branding" error={portal.error} />;

  return <BrandingStudioClient initial={portal.value} />;
}
