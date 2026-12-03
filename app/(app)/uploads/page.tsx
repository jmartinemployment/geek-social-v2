import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaRow } from "@/app/(app)/uploads/MediaRow";
import { UploadForm } from "@/app/(app)/uploads/UploadForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Media Server" };

/**
 * The Media Server: staging. What is on the media server now, of every kind, how much of the quota it takes, and whether each file
 * is in the Media Library yet. A file leaves staging once it is in the library and no run, draft or post waiting needs it.
 */
export default function MediaServer() {
  return (
    <PageFrame
      title="Media Server"
      intro="Staging: the files runs work on and posts send. Each stays until it is in your Media Library and nothing waiting needs it. A file still needed, or not yet in your library, cannot be deleted."
    >
      <Panel title="Send a file">
        <UploadForm />
      </Panel>
      <Panel title="Your files">
        <Suspense fallback={<Skeleton lines={4} />}>
          <MediaList />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function MediaList() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const [media, unsaved] = await Promise.all([outcome(() => renderApi.media()), outcome(() => renderApi.unsavedMedia())]);
  if (!media.ok) {
    if (media.error.code === "not_configured") {
      return <Notice tone="info">The media server is not set up yet. Staging opens once it is.</Notice>;
    }
    return <ReadFailed what="Your files" error={media.error} />;
  }
  if (!unsaved.ok) return <ReadFailed what="Which files are in your Media Library" error={unsaved.error} />;
  const notInLibrary = new Set(unsaved.value.media.map((item) => item.mediaId));

  const { usedBytes, quotaBytes } = media.value;
  return (
    <div className="space-y-4">
      <LiveRefresh events={["MediaStored", "MediaMade"]} />
      <p className="text-sm text-muted-foreground">
        {bytesWords(usedBytes)} of {bytesWords(quotaBytes)} in use.
      </p>
      {media.value.media.length === 0 ? (
        <Notice tone="info">No files yet.</Notice>
      ) : (
        <ul className="divide-y divide-border">
          {media.value.media.map((item) => (
            <li key={item.mediaId} className="py-4 first:pt-0 last:pb-0">
              <MediaRow item={item} inLibrary={!notInLibrary.has(item.mediaId)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
