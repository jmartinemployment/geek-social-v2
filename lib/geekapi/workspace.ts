import "server-only";
import { readAnswer } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";

/** The person's workspace: one per GeekOAuth user, holding their runs, drafts, CTA library, accounts and posts. */
export interface Workspace {
  id: string;
  ownerUserId: string;
  name: string;
  storageQuotaBytes: number;
  createdAt: string;
}

/** GET/POST api/workspace. */
export interface WorkspaceView {
  workspace: Workspace;
  /** True only for the workspace whose owner may use the RAG library. */
  ragAccess: boolean;
}

/** GeekAPI's api/workspace. The workspace is never named: GeekAPI finds it from the token's subject. */
export function workspaceApi(send: Send) {
  return {
    workspace: async () => readAnswer<WorkspaceView>(await send("/api/workspace")),
    createWorkspace: async (name: string) =>
      readAnswer<WorkspaceView>(
        await send("/api/workspace", { method: "POST", body: JSON.stringify({ name }), headers: { "Content-Type": "application/json" } }),
      ),
  };
}
