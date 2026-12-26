import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CloudLibraryClient } from "@/app/(app)/library/CloudLibraryClient";
import { PageFrame, ReadFailed, Skeleton, buttonClass } from "@/components/ui";
import { readLibraryWhileRendering } from "@/lib/geekapi/library";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Media Library" };

/**
 * Universal Media Library: displays all uploaded images, videos, and PDFs from the workspace's
 * cloud media server in any browser with 1-click Create post, alongside optional local drive sync.
 */
export default function Library() {
  return (
    <PageFrame
      title="Media Library"
      intro="Browse your uploaded images, videos, and PDFs in any browser and create a post in one click."
      actions={
        <Link href="/library/settings" className={buttonClass.secondary}>
          Settings
        </Link>
      }
    >
      <Suspense fallback={<Skeleton lines={6} />}>
        <Contents />
      </Suspense>
    </PageFrame>
  );
}

async function Contents() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [mediaOutcome, accountsOutcome, locationOutcome] = await Promise.all([
    outcome(() => renderApi.media()),
    outcome(() => renderApi.accounts()),
    readLibraryWhileRendering(),
  ]);

  const accounts = accountsOutcome.ok ? accountsOutcome.value.accounts : null;
  const localLocation =
    locationOutcome.ok && locationOutcome.value !== null
      ? { location: locationOutcome.value.location, volumeId: locationOutcome.value.volumeId }
      : null;

  if (!mediaOutcome.ok && mediaOutcome.error.code !== "not_configured") {
    return <ReadFailed what="Your Media Library" error={mediaOutcome.error} />;
  }

  return (
    <CloudLibraryClient
      initialMedia={mediaOutcome.ok ? mediaOutcome.value.media : []}
      accounts={accounts}
      localLocation={localLocation}
      mediaUnavailableReason={
        !mediaOutcome.ok && mediaOutcome.error.code === "not_configured"
          ? "The cloud media server is not configured yet."
          : null
      }
    />
  );
}
