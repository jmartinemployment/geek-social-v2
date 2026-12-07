import { DemoPill } from "@/components/DemoMarker";
import { verifySession } from "@/lib/dal";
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

/**
 * The navbar's "Signed in as …": which GeekOAuth account this is, since one person can have more than one, and what each sees
 * (the Content Creator projects, for one) follows that account's roles. The email, or the name when the token has no email.
 */
export async function SignedInAsMark() {
  const { email, name } = await verifySession();
  const who = email ?? name;
  if (!who) return null;
  return (
    <span className="hidden max-w-64 truncate text-sm text-soft sm:inline" title={who}>
      Signed in as <span className="font-semibold text-navy">{who}</span>
    </span>
  );
}
