import type { Metadata } from "next";
import { Suspense } from "react";
import { LocationPanel } from "@/app/(app)/library/settings/LocationPanel";
import { PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { readLibraryWhileRendering } from "@/lib/geekapi/library";
import { requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Media Library settings" };

/** The Media Library's control panel: where the workspace's library is, the drive it is on, and the fixed folders below it. */
export default function LibrarySettings() {
  return (
    <PageFrame
      title="Media Library settings"
      intro="Your Media Library is a folder on your own drive, the permanent home of every file you and AI make. Geek-Social never deletes or renames anything in it."
    >
      <Panel title="Location">
        <Suspense fallback={<Skeleton lines={3} />}>
          <Location />
        </Suspense>
      </Panel>
      <Panel title="Folders">
        <p className="mb-3 text-sm text-muted-foreground">Below the location, each kind of file has its own folder. Geek-Social makes a folder the first time it saves into it.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="font-mono font-semibold">video</dt>
          <dd>Videos. The Shorts AI cuts from them go in video/shorts.</dd>
          <dt className="font-mono font-semibold">Images</dt>
          <dd>Images, the image generator&apos;s included.</dd>
          <dt className="font-mono font-semibold">Documents</dt>
          <dd>PDFs: carousels, and any you make.</dd>
          <dt className="font-mono font-semibold">Ads</dt>
          <dd>Ads: PNG or JPEG images.</dd>
          <dt className="font-mono font-semibold">Logos</dt>
          <dd>Your logo, white and black: SVG first, and PNG, JPEG, WebP or AVIF.</dd>
          <dt className="font-mono font-semibold">Post-History</dt>
          <dd>Yours. Geek-Social never reads or writes it.</dd>
        </dl>
      </Panel>
    </PageFrame>
  );
}

async function Location() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const location = await readLibraryWhileRendering();
  if (!location.ok) return <ReadFailed what="Your Media Library" error={location.error} />;
  return <LocationPanel saved={location.value} />;
}
