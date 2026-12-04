import { DemoBar, DemoPill } from "@/components/DemoMarker";
import { requireWorkspace } from "@/lib/geekapi/server";

/**
 * Whether the signed-in person's workspace is the demo account's, read with the page's own workspace read (one call per render).
 * When the workspace cannot be read, no mark is drawn and the page itself says why.
 */
async function isDemo(): Promise<boolean> {
  const workspace = await requireWorkspace();
  return workspace.ok && workspace.value.workspace.demo;
}

/** The navbar's "Demo account" pill. It reads the request, so the layout places it inside a <Suspense> boundary. */
export async function DemoPillMark() {
  return <DemoPill demo={await isDemo()} />;
}

/** The bar under the navbar in the demo account. It reads the request, so the layout places it inside a <Suspense> boundary. */
export async function DemoBarMark() {
  return <DemoBar demo={await isDemo()} />;
}
