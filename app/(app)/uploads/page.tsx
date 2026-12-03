import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaRow } from "@/app/(app)/uploads/MediaRow";
import { UploadForm } from "@/app/(app)/uploads/UploadForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Uploads" };

/** The workspace's files on the media server, how much of its quota they take, and when each upload is deleted. */
export default function Uploads() {
  return (
    <PageFrame
      title="Uploads"
      intro="Videos for video runs, and the clips cut from them. An upload is kept 14 days so a second run can use it; nothing is deleted while a run or a post uses it."
    >
      <Panel title="Upload a video">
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
  const media = await outcome(() => renderApi.media());
  if (!media.ok) {
    if (media.error.code === "not_configured") {
      return <Notice tone="info">The media server is not set up yet. Uploads open once it is.</Notice>;
    }
    return <ReadFailed what="Your files" error={media.error} />;
  }

  const { usedBytes, quotaBytes } = media.value;
  return (
    <div className="space-y-4">
      <LiveRefresh events={["MediaStored"]} />
      <p className="text-sm text-muted-foreground">
        {bytesWords(usedBytes)} of {bytesWords(quotaBytes)} in use.
      </p>
      {media.value.media.length === 0 ? (
        <Notice tone="info">No files yet.</Notice>
      ) : (
        <ul className="divide-y divide-border">
          {media.value.media.map((item) => (
            <li key={item.mediaId} className="py-4 first:pt-0 last:pb-0">
              <MediaRow item={item} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
