"use client";

import { useActionState, useState, useTransition } from "react";
import {
  inviteMemberByEmail,
  removeWorkspaceMember,
  revokeWorkspaceInvite,
  saveWorkspaceMember,
  updateMemberRole,
} from "@/app/(app)/team/actions";
import { useToast } from "@/components/Toaster";
import { Time } from "@/components/Time";
import { Badge, ErrorNote, Notice, Panel, buttonClass, counted, fieldClass, labelClass, tableClass } from "@/components/ui";
import {
  WORKSPACE_ROLES,
  canManageMembers,
  memberDisplayLabel,
  roleLabel,
  roleSummary,
  type CreatedWorkspaceInvite,
  type WorkspaceInvite,
  type WorkspaceMember,
} from "@/lib/geekapi/team-types";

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
  const displayLabel = memberDisplayLabel(member);

  return (
    <tr className="last:[&>td]:border-b-0">
      <td className={tableClass.cell}>
        <p className="font-medium text-navy">{displayLabel}</p>
        {member.email && member.email !== displayLabel ? (
          <p className="text-xs text-soft">{member.email}</p>
        ) : null}
        <code className="mt-0.5 block break-all font-mono text-[11px] text-soft">{member.userId}</code>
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
              {pending ? "Removing..." : "Confirm remove"}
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

function inviteStatus(invite: WorkspaceInvite): { label: string; tone: "good" | "busy" | "neutral" | "bad" } {
  if (invite.revokedAt) return { label: "Revoked", tone: "neutral" };
  if (invite.acceptedAt) return { label: "Accepted", tone: "good" };
  if (new Date(invite.expiresAt).getTime() <= Date.now()) return { label: "Expired", tone: "bad" };
  return { label: "Pending", tone: "busy" };
}

export function TeamWorkspaceClient({
  members,
  invites = [],
  actorRole,
  workspaceOwnerUserId,
}: {
  members: WorkspaceMember[];
  invites?: WorkspaceInvite[];
  actorRole: string;
  workspaceOwnerUserId: string;
}) {
  const editable = canManageMembers(actorRole);
  const canAssignOwner = actorRole === "owner";
  const ownerCount = members.filter((m) => m.role === "owner").length;
  const [inviteFormKey, setInviteFormKey] = useState(0);
  const [uuidFormKey, setUuidFormKey] = useState(0);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<CreatedWorkspaceInvite | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokePending, startRevoke] = useTransition();
  const toast = useToast();

  const [inviteResult, submitInvite, invitePending] = useActionState(
    async (prev: Awaited<ReturnType<typeof inviteMemberByEmail>> | null, form: FormData) => {
      const answer = await inviteMemberByEmail(prev, form);
      if (answer.ok) {
        setLastCreatedInvite(answer.invite);
        setCopiedLink(false);
        setInviteFormKey((n) => n + 1);
        toast.success(answer.invite.emailSent ? "Invitation email sent." : "Invitation link created.");
      }
      return answer;
    },
    null,
  );

  const [uuidResult, submitUuid, uuidPending] = useActionState(
    async (prev: Awaited<ReturnType<typeof saveWorkspaceMember>> | null, form: FormData) => {
      const answer = await saveWorkspaceMember(prev, form);
      if (answer.ok) {
        toast.success(answer.message ?? "Saved.");
        setUuidFormKey((n) => n + 1);
      }
      return answer;
    },
    null,
  );

  const roleChoices = canAssignOwner ? WORKSPACE_ROLES : WORKSPACE_ROLES.filter((r) => r !== "owner");

  const copyInviteUrl = async (invitePath: string) => {
    const absolute = typeof window !== "undefined" ? `${window.location.origin}${invitePath}` : invitePath;
    try {
      await navigator.clipboard.writeText(absolute);
      setCopiedLink(true);
      toast.success("Invitation link copied.");
    } catch {
      toast.error("Copy failed. Select and copy the link manually.");
    }
  };

  const onRevoke = (inviteId: string) => {
    setRevokingId(inviteId);
    startRevoke(async () => {
      const answer = await revokeWorkspaceInvite(inviteId);
      setRevokingId(null);
      if (answer.ok) toast.success(answer.message ?? "Invitation revoked.");
      else toast.error(answer.error);
    });
  };

  const pendingInvites = invites.filter((i) => !i.revokedAt && !i.acceptedAt);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
      <div className="space-y-6">
        <Panel title={`Workspace roster (${counted(members.length, "member")})`} flush>
          {members.length === 0 ? (
            <div className="p-5">
              <Notice tone="info">No members listed yet.</Notice>
            </div>
          ) : (
            <table className={`${tableClass.table} min-w-[40rem]`}>
              <thead>
                <tr>
                  <th className={tableClass.head}>Member</th>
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

        <Panel title={`Pending invitations (${counted(pendingInvites.length, "invite")})`} flush>
          {invites.length === 0 ? (
            <div className="p-5">
              <Notice tone="info">No invitations sent yet. Invite a teammate by email on the right.</Notice>
            </div>
          ) : (
            <table className={`${tableClass.table} min-w-[36rem]`}>
              <thead>
                <tr>
                  <th className={tableClass.head}>Email</th>
                  <th className={tableClass.head}>Role</th>
                  <th className={tableClass.head}>Status</th>
                  <th className={tableClass.head}>Expires</th>
                  <th className={tableClass.head}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {invites.map((invite) => {
                  const status = inviteStatus(invite);
                  const canRevoke = editable && status.label === "Pending";
                  return (
                    <tr key={invite.id} className="last:[&>td]:border-b-0">
                      <td className={tableClass.cell}>
                        <span className="font-medium text-navy">{invite.email}</span>
                      </td>
                      <td className={tableClass.cell}>
                        <Badge tone="neutral">{roleLabel(invite.role)}</Badge>
                      </td>
                      <td className={tableClass.cell}>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </td>
                      <td className={tableClass.cell}>
                        <Time value={invite.expiresAt} />
                      </td>
                      <td className={`${tableClass.cell} text-right`}>
                        {canRevoke ? (
                          <button
                            type="button"
                            onClick={() => onRevoke(invite.id)}
                            disabled={revokePending && revokingId === invite.id}
                            className={buttonClass.danger}
                          >
                            {revokePending && revokingId === invite.id ? "Revoking..." : "Revoke"}
                          </button>
                        ) : (
                          <span className="text-xs text-soft">Closed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <div className="space-y-6">
        <Panel
          title="Invite teammate by email"
          help={
            editable
              ? "Send a 7-day single-use invite link. When they sign in and accept, they join this workspace automatically."
              : `Signed in as ${roleLabel(actorRole)}. Only workspace owners and admins can manage team membership.`
          }
        >
          {!editable ? (
            <Notice tone="info">You have read-only access to the team roster.</Notice>
          ) : (
            <div className="space-y-4">
              <form key={inviteFormKey} action={submitInvite} className="space-y-4">
                <div className="space-y-1">
                  <label htmlFor="invite-email" className={labelClass}>
                    Work email
                  </label>
                  <input
                    id="invite-email"
                    name="email"
                    type="email"
                    required
                    placeholder="teammate@company.com"
                    className={fieldClass}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="invite-role" className={labelClass}>
                    Role
                  </label>
                  <select id="invite-role" name="role" defaultValue="editor" className={fieldClass}>
                    {roleChoices.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
                  </select>
                </div>
                {inviteResult && !inviteResult.ok ? <ErrorNote message={inviteResult.error} /> : null}
                <button type="submit" disabled={invitePending} className={buttonClass.primary}>
                  {invitePending ? "Creating invite..." : "Send invitation"}
                </button>
              </form>

              {lastCreatedInvite ? (
                <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-navy">
                  <p className="font-semibold text-emerald-900">
                    {lastCreatedInvite.emailSent
                      ? `Invite emailed to ${lastCreatedInvite.invite.email}`
                      : `Invite link ready for ${lastCreatedInvite.invite.email}`}
                  </p>
                  <p className="text-soft">
                    Share this direct link anytime before it expires:
                  </p>
                  <code className="block break-all rounded border border-emerald-200 bg-white px-2 py-1.5 font-mono text-[11px] text-navy">
                    {lastCreatedInvite.invitePath}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyInviteUrl(lastCreatedInvite.invitePath)}
                    className={buttonClass.secondary}
                  >
                    {copiedLink ? "Copied link" : "Copy invite link"}
                  </button>
                </div>
              ) : null}

              <details className="border-t border-line pt-3">
                <summary className="cursor-pointer text-xs font-medium text-soft hover:text-navy">
                  Advanced: add member by user ID
                </summary>
                <form key={uuidFormKey} action={submitUuid} className="mt-3 space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="member-user-id" className={labelClass}>
                      User ID (UUID)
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
                  {uuidResult && !uuidResult.ok ? <ErrorNote message={uuidResult.error} /> : null}
                  <button type="submit" disabled={uuidPending} className={buttonClass.secondary}>
                    {uuidPending ? "Saving..." : "Save member"}
                  </button>
                </form>
              </details>
            </div>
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
