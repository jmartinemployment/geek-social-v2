import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LibraryView } from "@/app/(app)/library/LibraryView";
import { Notice, PageFrame, ReadFailed, Skeleton, buttonClass } from "@/components/ui";
import { readLibraryWhileRendering } from "@/lib/geekapi/library";
import { requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Media Library" };

/**
 * The Media Library: the files on the person's own drive, by folder (Video, Images, Documents, Ads). Inside the Geek-Social-v2 app
 * each is listed and can be sent to the media server for a run or a post; in an ordinary browser the page says the files are seen
 * in the app.
 */
export default function Library() {
  return (
    <PageFrame
      title="Media Library"
      intro="Every file you and AI make, kept on your own drive as the file it is. Nothing here is ever deleted by Geek-Social."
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
  const location = await readLibraryWhileRendering();
  if (!location.ok) return <ReadFailed what="Your Media Library" error={location.error} />;
  if (location.value === null) {
    return (
      <Notice tone="info">
        No Media Library is set yet. Choose its folder in{" "}
        <Link href="/library/settings" className="font-semibold underline">
          Settings
        </Link>
        .
      </Notice>
    );
  }
  return <LibraryView location={{ location: location.value.location, volumeId: location.value.volumeId }} />;
}
