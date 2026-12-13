import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountLogoFiles } from "@/app/(app)/library/settings/AccountLogoFiles";
import { LocationPanel } from "@/app/(app)/library/settings/LocationPanel";
import { LogosPanel } from "@/app/(app)/library/settings/LogosPanel";
import { PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { readLibraryWhileRendering } from "@/lib/geekapi/library";
import { renderApi, requireWorkspace } from "@/lib/geekapi/server";
import { ApiError, failed, type Outcome } from "@/lib/api-error";
import type { AccountRule, WorkspaceLogo } from "@/lib/geekapi/library-types";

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
      <Panel title="Logos">
        <Suspense fallback={<Skeleton lines={4} />}>
          <Logos />
        </Suspense>
      </Panel>
      <Panel title="Each account's logo files">
        <p className="mb-3 text-sm text-muted-foreground">
          Each kind of account takes its logo at its own size and format, as the Accounts page says. They are made here from your chosen
          logos and kept beside them, in your Logos folder. After choosing a new logo, delete these and make them again.
        </p>
        <Suspense fallback={<Skeleton lines={4} />}>
          <LogoFiles />
        </Suspense>
      </Panel>
      <Panel title="Folders">
        <p className="mb-3 text-sm text-muted-foreground">Below the location, each kind of file has its own folder. Geek-Social makes a folder the first time it saves into it.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="font-mono font-semibold">video</dt>
          <dd>Videos. The Shorts AI cuts from them go in video/shorts.</dd>
          <dt className="font-mono font-semibold">Images</dt>
          <dd>Your images. The graphics Geek-Social makes for posts go in Images/Post graphics.</dd>
          <dt className="font-mono font-semibold">Documents</dt>
          <dd>Your PDFs. The carousels Geek-Social makes go in Documents/Carousels.</dd>
          <dt className="font-mono font-semibold">Ads</dt>
          <dd>Ads: PNG or JPEG images.</dd>
          <dt className="font-mono font-semibold">Logos</dt>
          <dd>Your logo, white and black: SVG first, and PNG, JPEG, WebP or AVIF. Any folder you choose as your Logos folder above.</dd>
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

/** The white and black logos, and the library they are chosen from. */
async function Logos() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const location = await readLibraryWhileRendering();
  if (!location.ok) return <ReadFailed what="Your Media Library" error={location.error} />;
  const logos = await readLogos();
  if (!logos.ok) return <ReadFailed what="Your logos" error={logos.error} />;
  const at = location.value ? { location: location.value.location, volumeId: location.value.volumeId } : null;
  return <LogosPanel logos={logos.value} location={at} logosFolder={location.value?.logosFolder ?? null} />;
}

/** Each account's logo files, from the chosen logos and the Accounts page's rules. */
async function LogoFiles() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const location = await readLibraryWhileRendering();
  if (!location.ok) return <ReadFailed what="Your Media Library" error={location.error} />;
  const logos = await readLogos();
  if (!logos.ok) return <ReadFailed what="Your logos" error={logos.error} />;
  const rules = await readRules();
  if (!rules.ok) return <ReadFailed what="What each account takes" error={rules.error} />;
  const at = location.value ? { location: location.value.location, volumeId: location.value.volumeId } : null;
  return <AccountLogoFiles logos={logos.value} rules={rules.value} location={at} logosFolder={location.value?.logosFolder ?? null} />;
}

async function readRules(): Promise<Outcome<AccountRule[]>> {
  try {
    return { ok: true, value: await renderApi.accountRules() };
  } catch (err) {
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}

async function readLogos(): Promise<Outcome<WorkspaceLogo[]>> {
  try {
    return { ok: true, value: await renderApi.logos() };
  } catch (err) {
    if (err instanceof ApiError) return failed(err);
    throw err;
  }
}
