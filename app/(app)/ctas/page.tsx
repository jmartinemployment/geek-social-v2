import type { Metadata } from "next";
import { Suspense } from "react";
import { CtaRow, NewCtaForm } from "@/app/(app)/ctas/CtaForms";
import { Notice, PageFrame, Panel, ReadFailed, Skeleton, tableClass } from "@/components/ui";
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
      intro="The calls to action a run may close an article on. A run picks the one that fits; a paused one is never picked. An article links nowhere else, and a short piece links only to its long-form piece."
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Panel title="Your CTAs" flush>
          <Suspense fallback={<div className="p-5"><Skeleton lines={4} /></div>}>
            <CtaList />
          </Suspense>
        </Panel>
        <Panel title="Add a CTA">
          <NewCtaForm />
        </Panel>
      </div>
    </PageFrame>
  );
}

async function CtaList() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) {
    return (
      <div className="p-5">
        <ReadFailed what="Your workspace" error={workspace.error} />
      </div>
    );
  }
  const ctas = await outcome(() => renderApi.ctas());
  if (!ctas.ok) {
    return (
      <div className="p-5">
        <ReadFailed what="Your CTAs" error={ctas.error} />
      </div>
    );
  }
  if (ctas.value.length === 0) {
    return (
      <div className="p-5">
        <Notice tone="warn">No CTAs yet. An article with none to close on is written without one.</Notice>
      </div>
    );
  }
  return (
    <table className={`${tableClass.table} min-w-[40rem]`}>
      <thead>
        <tr>
          <th className={tableClass.head}>CTA</th>
          <th className={tableClass.head}>When to use it</th>
          <th className={tableClass.head}>Goes to</th>
          <th className={tableClass.head}>
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {ctas.value.map((cta) => (
          <CtaRow key={cta.id} cta={cta} />
        ))}
      </tbody>
    </table>
  );
}
