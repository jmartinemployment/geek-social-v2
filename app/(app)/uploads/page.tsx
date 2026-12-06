import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaRow } from "@/app/(app)/uploads/MediaRow";
import { UploadForm } from "@/app/(app)/uploads/UploadForm";
import { LiveRefresh } from "@/components/LiveRefresh";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, tableClass } from "@/components/ui";
import { bytesWords } from "@/lib/bytes";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { stagingState } from "@/lib/staging";

export const metadata: Metadata = { title: "Media Server" };

/**
 * The Media Server: staging. What is on the media server now, of every kind, how much of the quota it takes, and why each file is
 * still there. A file leaves staging once it is in the Media Library and no run, draft or post waiting needs it.
 */
export default function MediaServer() {
  return (
    <PageFrame
      title="Media Server"
      intro="The files your posts go out with: the videos you send, the clips cut from them, and the carousels' PDFs. Each stays until it is in your Media Library and nothing waiting needs it."
    >
      <Panel title="Send a file">
        <UploadForm />
      </Panel>
      <Suspense
        fallback={
          <Panel title="On the server">
            <Skeleton lines={4} />
          </Panel>
        }
      >
        <MediaList />
      </Suspense>
    </PageFrame>
  );
}

async function MediaList() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <Panel title="On the server">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </Panel>
    );
  }
  const [media, staged] = await Promise.all([outcome(() => renderApi.media()), outcome(() => renderApi.stagedMedia())]);
  if (!media.ok) {
    return (
      <Panel title="On the server">
        {media.error.code === "not_configured" ? (
          <Notice tone="info">The media server is not set up yet. Staging opens once it is.</Notice>
        ) : (
          <ReadFailed what="Your files" error={media.error} />
        )}
      </Panel>
    );
  }
  if (!staged.ok) {
    return (
      <Panel title="On the server">
        <ReadFailed what="Why each file is still here" error={staged.error} />
      </Panel>
    );
  }
  const uses = new Map(staged.value.media.map((use) => [use.mediaId, use]));

  const { usedBytes, quotaBytes } = media.value;
  const share = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 100;
  return (
    <Panel
      title="On the server"
      actions={
        <span className="font-semibold">
          {bytesWords(usedBytes)} of {bytesWords(quotaBytes)}
        </span>
      }
      flush
      help="A file still needed by a run, a draft or a post, or not yet in your Media Library, cannot be deleted."
    >
      <LiveRefresh events={["MediaStored", "MediaMade"]} />
      <div className="h-1.5 bg-line" role="meter" aria-label="Space in use" aria-valuemin={0} aria-valuemax={quotaBytes} aria-valuenow={usedBytes}>
        <div className="h-full bg-orange" style={{ width: `${Math.max(share, usedBytes > 0 ? 1 : 0)}%` }} />
      </div>
      {media.value.media.length === 0 ? (
        <div className="p-5">
          <Notice tone="info">No files yet.</Notice>
        </div>
      ) : (
        <table className={`${tableClass.table} min-w-[48rem]`}>
          <thead>
            <tr>
              <th className={tableClass.head}>File</th>
              <th className={tableClass.head}>Kind</th>
              <th className={tableClass.head}>Size</th>
              <th className={tableClass.head}>Added</th>
              <th className={tableClass.head}>Kept here because</th>
              <th className={tableClass.head}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {media.value.media.map((item) => (
              <MediaRow key={item.mediaId} item={item} state={stagingState(uses.get(item.mediaId))} />
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
