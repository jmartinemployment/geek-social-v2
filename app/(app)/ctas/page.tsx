import type { Metadata } from "next";
import { Suspense } from "react";
import { CtaRow, NewCtaForm } from "@/app/(app)/ctas/CtaForms";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "CTA library" };

/**
 * The workspace's CTAs: assessments and offers an article may close on. The article's agent chooses from the ones that are
 * on, and the judge passes an article's link only when it is one of their addresses.
 */
export default function Ctas() {
  return (
    <PageFrame
      title="CTA library"
      intro="Long-form pieces close on one of these. An article links nowhere else, and a short piece links only to its long-form piece."
    >
      <Panel title="Add a CTA">
        <NewCtaForm />
      </Panel>
      <Panel title="Your CTAs">
        <Suspense fallback={<Skeleton lines={4} />}>
          <CtaList />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function CtaList() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;
  const ctas = await outcome(() => renderApi.ctas());
  if (!ctas.ok) return <ReadFailed what="Your CTAs" error={ctas.error} />;
  if (ctas.value.length === 0) {
    return <Notice tone="warn">No CTAs yet. An article with none to close on is written without one.</Notice>;
  }
  return (
    <ul className="divide-y divide-border">
      {ctas.value.map((cta) => (
        <li key={cta.id} className="py-4 first:pt-0 last:pb-0">
          <CtaRow cta={cta} />
        </li>
      ))}
    </ul>
  );
}
