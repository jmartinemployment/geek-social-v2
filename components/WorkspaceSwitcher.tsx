"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClientWorkspaceAction, switchWorkspaceAction } from "@/app/(app)/workspace-actions";
import { useToast } from "@/components/Toaster";
import { ErrorNote, buttonClass, fieldClass } from "@/components/ui";
import { roleLabel } from "@/lib/geekapi/team-types";

export interface WorkspaceOption {
  id: string;
  name: string;
  role: string;
  demo: boolean;
}

export function WorkspaceSwitcher({
  activeId,
  workspaces,
  canCreateClient,
}: {
  activeId: string;
  workspaces: WorkspaceOption[];
  canCreateClient: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, startSwitching] = useTransition();
  const router = useRouter();
  const toast = useToast();

  const active = workspaces.find((w) => w.id === activeId) ?? workspaces[0];

  const [createResult, submitCreate, creatingPending] = useActionState(
    async (prev: Awaited<ReturnType<typeof createClientWorkspaceAction>> | null, form: FormData) => {
      const answer = await createClientWorkspaceAction(prev, form);
      if (answer.ok) {
        toast.success(answer.message ?? "Client workspace created.");
        setCreating(false);
        setOpen(false);
        router.refresh();
      }
      return answer;
    },
    null,
  );

  if (!active) return null;

  const onSelect = (id: string) => {
    if (id === active.id) {
      setOpen(false);
      return;
    }
    setSwitchError(null);
    startSwitching(async () => {
      const answer = await switchWorkspaceAction(id);
      if (answer.ok) {
        toast.success(answer.message ?? "Workspace switched.");
        setOpen(false);
        router.refresh();
      } else {
        setSwitchError(answer.error);
      }
    });
  };

  return (
    <div className="relative mb-1 border-b border-line pb-3 lg:mb-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={switching}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-slate-50/80 px-3 py-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-100/70"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-soft">Workspace</p>
          <p className="truncate text-sm font-semibold text-navy">{active.name}</p>
        </div>
        <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-soft ring-1 ring-line">
          {roleLabel(active.role)}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open ? (
        <div className="mt-2 space-y-2 rounded-lg border border-line bg-white p-2 shadow-sm">
          <ul role="listbox" aria-label="Switch workspace" className="m-0 max-h-56 list-none space-y-0.5 overflow-y-auto p-0">
            {workspaces.map((ws) => {
              const current = ws.id === active.id;
              return (
                <li key={ws.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={current}
                    disabled={switching}
                    onClick={() => onSelect(ws.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      current ? "bg-orange/10 font-semibold text-orange" : "text-slate-700 hover:bg-slate-100 hover:text-navy"
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    <span className="shrink-0 text-[10px] text-soft">{roleLabel(ws.role)}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {switchError ? <ErrorNote message={switchError} /> : null}

          {canCreateClient ? (
            <div className="border-t border-line pt-2">
              {!creating ? (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 px-2.5 py-1.5 text-xs font-medium text-navy transition-colors hover:border-navy hover:bg-slate-50"
                >
                  + New client workspace
                </button>
              ) : (
                <form action={submitCreate} className="space-y-2">
                  <label htmlFor="new-client-workspace-name" className="block text-[11px] font-medium text-navy">
                    Client brand name
                  </label>
                  <input
                    id="new-client-workspace-name"
                    name="name"
                    required
                    maxLength={120}
                    placeholder="e.g. Beacon Dental Group"
                    className={`${fieldClass} py-1.5 text-xs`}
                  />
                  {createResult && !createResult.ok ? <ErrorNote message={createResult.error} /> : null}
                  <div className="flex items-center gap-1.5">
                    <button type="submit" disabled={creatingPending} className={`${buttonClass.primary} flex-1 py-1 text-xs`}>
                      {creatingPending ? "Creating..." : "Create"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreating(false)}
                      disabled={creatingPending}
                      className={`${buttonClass.secondary} py-1 text-xs`}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
