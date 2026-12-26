import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { outcome, renderApi, requireWorkspace } from "@/lib/geekapi/server";

export async function WorkspaceSwitcherSlot() {
  const active = await requireWorkspace();
  if (!active.ok) return null;

  const all = await outcome(() => renderApi.workspaces());
  const list = all.ok && all.value.length > 0 ? all.value : [active.value];

  const options = list.map((item) => ({
    id: item.workspace.id,
    name: item.workspace.name,
    role: item.role ?? "owner",
    demo: item.workspace.demo,
  }));

  const canCreateClient =
    !active.value.workspace.demo &&
    options.some((item) => item.role === "owner" || item.role === "admin");

  return (
    <WorkspaceSwitcher
      activeId={active.value.workspace.id}
      workspaces={options}
      canCreateClient={canCreateClient}
    />
  );
}
