import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { ClientReviewList } from "@/app/review/[token]/ClientReviewClient";
import { Time } from "@/components/Time";
import { Notice, Panel, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api-error";
import { fetchPublicReview } from "@/lib/geekapi/public-review";
import { getTenantBrand } from "@/lib/tenant/brand-config";

export const metadata: Metadata = {
  title: "Client review",
  robots: { index: false, follow: false },
};

export default function ClientReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const brand = getTenantBrand();
  return (
    <div className="min-h-screen bg-ground">
      <header className="bg-navy px-4 py-5 text-white sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-white/75">{brand.appName} · External review</p>
            <h1 className="mt-1 font-heading text-2xl font-extrabold">Draft review</h1>
          </div>
          <Image src={brand.logoDarkUrl} alt={`${brand.appName} logo`} width={104} height={42} className="shrink-0 opacity-95" />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-8">
        <Suspense fallback={<Skeleton lines={6} />}>
          <ClientReviewBody params={params} />
        </Suspense>
      </main>
      {!brand.hidePoweredBy ? (
        <footer className="mx-auto max-w-5xl px-4 pb-8 pt-2 text-center text-xs text-soft sm:px-8">
          Shared via {brand.appName} · {brand.supportEmail}
        </footer>
      ) : null}
    </div>
  );
}

async function ClientReviewBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let view: Awaited<ReturnType<typeof fetchPublicReview>> | null = null;
  let errorMessage: string | null = null;

  try {
    view = await fetchPublicReview(token);
  } catch (err) {
    errorMessage =
      err instanceof ApiError && err.status === 404
        ? "This review link is invalid, expired, or has been revoked. Ask your team for a new link."
        : err instanceof ApiError
          ? err.message
          : "This review link could not be loaded right now.";
  }

  if (errorMessage !== null || view === null) {
    return (
      <Panel title="Review link unavailable">
        <Notice tone="warn">{errorMessage ?? "This review link could not be loaded right now."}</Notice>
      </Panel>
    );
  }

  return (
    <div className="space-y-6">
      <Notice tone="info">
        Shared for <span className="font-semibold text-navy">{view.recipientLabel}</span>. Link expires{" "}
        <Time value={view.expiresAt} />. You can leave comments, request revisions or approve these drafts.
      </Notice>
      <ClientReviewList
        token={token}
        recipientLabel={view.recipientLabel}
        drafts={view.drafts}
        comments={view.comments}
      />
    </div>
  );
}
