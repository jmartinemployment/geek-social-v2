import type { Metadata } from "next";
import { Suspense } from "react";
import { NewRunForm } from "@/app/(app)/repurpose/new/NewRunForm";
import { PageFrame, Panel, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireTenant } from "@/lib/repurposing/server";

export const metadata: Metadata = { title: "New run" };

export default function NewRun({ searchParams }: PageProps<"/repurpose/new">) {
  return (
    <PageFrame title="New run" intro="Choose what the pieces are written from. The run starts as soon as you submit.">
      <Panel>
        <Suspense fallback={<Skeleton lines={6} />}>
          <NewRunBody searchParams={searchParams} />
        </Suspense>
      </Panel>
    </PageFrame>
  );
}

async function NewRunBody({ searchParams }: { searchParams: PageProps<"/repurpose/new">["searchParams"] }) {
  const tenant = await requireTenant();
  if (!tenant.ok) return <ReadFailed what="Your workspace" error={tenant.error} />;
  const { ragAccess } = tenant.value;

  const query = await searchParams;
  const asked = typeof query.project === "string" && query.project ? query.project : null;
  const projects = ragAccess ? await outcome(() => renderApi.ragProjects()) : null;
  const projectId = asked && projects?.ok && projects.value.some((project) => project.id === asked) ? asked : null;
  const pages = projectId ? await outcome(() => renderApi.ragPages(projectId)) : null;
  const media = await outcome(() => renderApi.media());

  return <NewRunForm ragAccess={ragAccess} projects={projects} projectId={projectId} pages={pages} media={media} />;
}
