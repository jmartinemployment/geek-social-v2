import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamWorkspaceClient } from "@/app/(app)/team/TeamClient";
import { PageFrame, ReadFailed, Skeleton } from "@/components/ui";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export const metadata: Metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <PageFrame
      title="Team"
      intro="People who share this workspace and the actions each role can perform across Brand Brain, review and publishing."
    >
      <Suspense fallback={<Skeleton lines={5} />}>
        <TeamBody />
      </Suspense>
    </PageFrame>
  );
}

async function TeamBody() {
  const workspace = await requireWorkspace();
  if (!workspace.ok) return <ReadFailed what="Your workspace" error={workspace.error} />;

  const [members, invites] = await Promise.all([
    outcome(() => renderApi.members()),
    outcome(() => renderApi.workspaceInvites()),
  ]);
  if (!members.ok) return <ReadFailed what="Your team" error={members.error} />;

  return (
    <TeamWorkspaceClient
      members={members.value}
      invites={invites.ok ? invites.value : []}
      actorRole={workspace.value.role ?? "owner"}
      workspaceOwnerUserId={workspace.value.workspace.ownerUserId}
    />
  );
}
