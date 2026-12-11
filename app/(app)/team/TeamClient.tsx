"use client";

import { useActionState, useState, useTransition } from "react";
import { removeWorkspaceMember, saveWorkspaceMember, updateMemberRole } from "@/app/(app)/team/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import { WORKSPACE_ROLES, canManageMembers, roleLabel, roleSummary, type WorkspaceMember } from "@/lib/geekapi/team-types";

function MemberRow({
  member,
  actorRole,
  ownerCount,
  isWorkspaceOwner,
}: {
  member: WorkspaceMember;
  actorRole: string;
  ownerCount: number;
  isWorkspaceOwner: boolean;
}) {
  const editable = canManageMembers(actorRole);
  const canAssignOwner = actorRole === "owner";
  const lastOwner = member.role === "owner" && ownerCount <= 1;
  const [role, setRole] = useState(member.role);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const onSaveRole = () =>
    startTransition(async () => {
      setError(null);
      const answer = await updateMemberRole(member.userId, role);
      if (answer.ok) toast.success(answer.message ?? "Updated.");
      else setError(answer.error);
    });

  const onRemove = () =>
    startTransition(async () => {
      setError(null);
      const answer = await removeWorkspaceMember(member.userId);
      if (answer.ok) toast.success(answer.message ?? "Removed.");
      else setError(answer.error);
      setConfirming(false);
    });

  const roleChoices = canAssignOwner ? WORKSPACE_ROLES : WORKSPACE_ROLES.filter((r) => r !== "owner");

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <code className="break-all font-mono text-xs text-navy">{member.userId}</code>
        {isWorkspaceOwner ? (
          <span className="mt-1 block">
            <Badge tone="good">Workspace owner</Badge>
          </span>
        ) : null}
      </td>
      <td className={tableClass.cell}>
        {editable && !lastOwner ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={`Role for ${member.userId}`}
              value={role}
              onChange={(e) => setRole(e.currentTarget.value)}
              disabled={pending}
              className="rounded-[3px] border border-field bg-white px-2.5 py-1.5 text-sm text-navy"
            >
              {roleChoices.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </select>
            {role !== member.role ? (
              <button type="button" onClick={onSaveRole} disabled={pending} className={buttonClass.secondary}>
                Save
              </button>
            ) : null}
          </div>
        ) : (
          <Badge tone={member.role === "owner" ? "good" : member.role === "admin" ? "busy" : "neutral"}>{roleLabel(member.role)}</Badge>
        )}
        <p className="mt-1 text-xs text-soft">{roleSummary(member.role)}</p>
        {error ? (
          <div className="mt-2">
            <ErrorNote message={error} />
          </div>
        ) : null}
      </td>
      <td className={tableClass.cell}>
        <Time value={member.createdAt} />
      </td>
      <td className={`${tableClass.cell} text-right`}>
        {!editable ? (
          <span className="text-xs text-soft">Read only</span>
        ) : lastOwner ? (
          <span className="text-xs text-soft">Last owner</span>
        ) : confirming ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onRemove} disabled={pending} className={buttonClass.danger}>
              {pending ? "Removing…" : "Confirm remove"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={buttonClass.secondary}>
              Keep
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={buttonClass.danger}>
            Remove
          </button>
        )}
      </td>
    </tr>
  );
}

export function TeamWorkspaceClient({
  members,
  actorRole,
  workspaceOwnerUserId,
}: {
  members: WorkspaceMember[];
  actorRole: string;
  workspaceOwnerUserId: string;
}) {
  const editable = canManageMembers(actorRole);
  const canAssignOwner = actorRole === "owner";
  const ownerCount = members.filter((m) => m.role === "owner").length;
  const [formKey, setFormKey] = useState(0);
  const toast = useToast();

  const [result, submit, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveWorkspaceMember>> | null, form: FormData) => {
    const answer = await saveWorkspaceMember(prev, form);
    if (answer.ok) {
      toast.success(answer.message ?? "Saved.");
      setFormKey((n) => n + 1);
    }
    return answer;
  }, null);

  const roleChoices = canAssignOwner ? WORKSPACE_ROLES : WORKSPACE_ROLES.filter((r) => r !== "owner");

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <Panel title={`Workspace roster (${counted(members.length, "member")})`} flush>
        {members.length === 0 ? (
          <div className="p-5">
            <Notice tone="info">No members listed yet.</Notice>
          </div>
        ) : (
          <table className={`${tableClass.table} min-w-[40rem]`}>
            <thead>
              <tr>
                <th className={tableClass.head}>User ID</th>
                <th className={tableClass.head}>Role</th>
                <th className={tableClass.head}>Added</th>
                <th className={tableClass.head}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <MemberRow
                  key={member.userId}
                  member={member}
                  actorRole={actorRole}
                  ownerCount={ownerCount}
                  isWorkspaceOwner={member.userId === workspaceOwnerUserId}
                />
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <div className="space-y-6">
        <Panel
          title="Add or update a member"
          help={
            editable
              ? "Paste the person's GeekOAuth user UUID and choose their role."
              : `Signed in as ${roleLabel(actorRole)}. Only workspace owners and admins can manage team membership.`
          }
        >
          {!editable ? (
            <Notice tone="info">You have read-only access to the team roster.</Notice>
          ) : (
            <form key={formKey} action={submit} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="member-user-id" className={labelClass}>
                  GeekOAuth user ID (UUID)
                </label>
                <input
                  id="member-user-id"
                  name="userId"
                  required
                  placeholder="00000000-0000-0000-0000-000000000000"
                  className={`${fieldClass} font-mono text-sm`}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="member-role" className={labelClass}>
                  Role
                </label>
                <select id="member-role" name="role" defaultValue="editor" className={fieldClass}>
                  {roleChoices.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
              {result && !result.ok ? <ErrorNote message={result.error} /> : null}
              <button type="submit" disabled={pending} className={buttonClass.primary}>
                {pending ? "Saving…" : "Save member"}
              </button>
            </form>
          )}
        </Panel>

        <Panel title="Role permissions">
          <dl className="space-y-3 text-sm">
            {WORKSPACE_ROLES.map((r) => (
              <div key={r} className="border-b border-line pb-2.5 last:border-b-0 last:pb-0">
                <dt className="font-semibold text-navy">{roleLabel(r)}</dt>
                <dd className="mt-0.5 text-xs text-soft">{roleSummary(r)}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </div>
  );
}
