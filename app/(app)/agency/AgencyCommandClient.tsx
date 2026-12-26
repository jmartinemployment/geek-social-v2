"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClientWorkspaceAction, switchWorkspaceAction } from "@/app/(app)/workspace-actions";
import { useToast } from "@/components/Toaster";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import { roleLabel, type AgencyWorkspaceSummary } from "@/lib/geekapi/team-types";

export function AgencyCommandClient({
  activeWorkspaceId,
  summaries,
  canCreateClient,
}: {
  activeWorkspaceId: string;
  summaries: AgencyWorkspaceSummary[];
  canCreateClient: boolean;
}) {
  const [formKey, setFormKey] = useState(0);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, startSwitch] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const [createResult, submitCreate, creating] = useActionState(
    async (prev: Awaited<ReturnType<typeof createClientWorkspaceAction>> | null, form: FormData) => {
      const answer = await createClientWorkspaceAction(prev, form);
      if (answer.ok) {
        toast.success(answer.message ?? "Client workspace created.");
        setFormKey((n) => n + 1);
        router.refresh();
      }
      return answer;
    },
    null,
  );

  const totalReconnects = summaries.reduce((sum, s) => sum + s.needsReconnectCount, 0);
  const totalFailed = summaries.reduce((sum, s) => sum + s.failedPostsCount, 0);
  const totalPending = summaries.reduce((sum, s) => sum + s.pendingReviewDraftsCount, 0);
  const totalScheduled = summaries.reduce((sum, s) => sum + s.scheduledPostsCount, 0);

  const onOpenWorkspace = (workspaceId: string, destination = "/planner") => {
    setSwitchError(null);
    if (workspaceId === activeWorkspaceId) {
      router.push(destination);
      return;
    }
    setSwitchingId(workspaceId);
    startSwitch(async () => {
      const answer = await switchWorkspaceAction(workspaceId);
      setSwitchingId(null);
      if (answer.ok) {
        toast.success(answer.message ?? "Workspace switched.");
        router.push(destination);
        router.refresh();
      } else {
        setSwitchError(answer.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-soft">Client workspaces</p>
          <p className="mt-1 font-heading text-2xl font-bold text-navy">{summaries.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-soft">Scheduled posts</p>
          <p className="mt-1 font-heading text-2xl font-bold text-navy">{totalScheduled}</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-soft">Pending approval</p>
          <p className="mt-1 font-heading text-2xl font-bold text-navy">{totalPending}</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-soft">Attention needed</p>
          <p className={`mt-1 font-heading text-2xl font-bold ${totalFailed + totalReconnects > 0 ? "text-red-700" : "text-emerald-700"}`}>
            {totalFailed + totalReconnects}
          </p>
          <p className="mt-0.5 text-xs text-soft">
            {counted(totalReconnects, "reconnect")} / {counted(totalFailed, "failed post")}
          </p>
        </div>
      </div>

      {switchError ? <ErrorNote message={switchError} /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title={`All workspaces (${counted(summaries.length, "workspace")})`} flush>
          {summaries.length === 0 ? (
            <div className="p-5">
              <Notice tone="info">No workspaces found yet.</Notice>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={`${tableClass.table} min-w-[44rem]`}>
                <thead>
                  <tr>
                    <th className={tableClass.head}>Workspace</th>
                    <th className={tableClass.head}>Channels</th>
                    <th className={tableClass.head}>Scheduled</th>
                    <th className={tableClass.head}>Approvals</th>
                    <th className={tableClass.head}>Health</th>
                    <th className={tableClass.head}>
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summaries.map((item) => {
                    const isCurrent = item.workspace.id === activeWorkspaceId;
                    const busy = switching && switchingId === item.workspace.id;
                    return (
                      <tr key={item.workspace.id} className="last:[&>td]:border-b-0">
                        <td className={tableClass.cell}>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-navy">{item.workspace.name}</span>
                            {isCurrent ? <Badge tone="good">Active</Badge> : null}
                            <Badge tone="neutral">{roleLabel(item.role)}</Badge>
                          </div>
                        </td>
                        <td className={tableClass.cell}>
                          <span className="text-sm text-navy">{counted(item.connectedAccountsCount, "connected")}</span>
                          {item.needsReconnectCount > 0 ? (
                            <span className="mt-1 block">
                              <Badge tone="bad">{counted(item.needsReconnectCount, "needs reconnect")}</Badge>
                            </span>
                          ) : null}
                        </td>
                        <td className={tableClass.cell}>
                          <span className="text-sm font-medium text-navy">{item.scheduledPostsCount}</span>
                        </td>
                        <td className={tableClass.cell}>
                          {item.pendingReviewDraftsCount > 0 ? (
                            <Badge tone="busy">{counted(item.pendingReviewDraftsCount, "pending")}</Badge>
                          ) : (
                            <span className="text-xs text-soft">All clear</span>
                          )}
                        </td>
                        <td className={tableClass.cell}>
                          {item.failedPostsCount > 0 ? (
                            <Badge tone="bad">{counted(item.failedPostsCount, "failed")}</Badge>
                          ) : item.needsReconnectCount > 0 ? (
                            <Badge tone="bad">Reconnect needed</Badge>
                          ) : (
                            <Badge tone="good">Healthy</Badge>
                          )}
                        </td>
                        <td className={`${tableClass.cell} text-right`}>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenWorkspace(item.workspace.id, "/post")}
                              disabled={switching}
                              className={buttonClass.secondary}
                            >
                              {busy ? "Switching..." : isCurrent ? "Post" : "Open"}
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenWorkspace(item.workspace.id, "/planner")}
                              disabled={switching}
                              className={buttonClass.quiet}
                            >
                              Calendar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel
          title="Add a client workspace"
          help={
            canCreateClient
              ? "Each client workspace keeps its own social accounts, Brand Brain, media library, team roster, and calendar completely isolated."
              : "Only workspace owners and admins can add client workspaces."
          }
        >
          {!canCreateClient ? (
            <Notice tone="info">Ask a workspace owner or admin to create additional client workspaces.</Notice>
          ) : (
            <form key={formKey} action={submitCreate} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="agency-client-name" className={labelClass}>
                  Client brand or business name
                </label>
                <input
                  id="agency-client-name"
                  name="name"
                  required
                  maxLength={120}
                  placeholder="e.g. Summit Orthopedic Clinic"
                  className={fieldClass}
                />
              </div>
              {createResult && !createResult.ok ? <ErrorNote message={createResult.error} /> : null}
              <button type="submit" disabled={creating} className={`${buttonClass.primary} w-full`}>
                {creating ? "Creating workspace..." : "Create client workspace"}
              </button>
            </form>
          )}
        </Panel>
      </div>
    </div>
  );
}
