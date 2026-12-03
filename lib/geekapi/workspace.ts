import "server-only";
import { readAnswer } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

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
  const json = (body: unknown, method: string): RequestInit => ({ method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  return {
    workspace: async () => readAnswer<WorkspaceView>(await send("/api/workspace")),
    createWorkspace: async (name: string) => readAnswer<WorkspaceView>(await send("/api/workspace", json({ name }, "POST"))),
    /** The library's location; not_found (404) when none is set yet. */
    mediaLibrary: async () => readAnswer<MediaLibraryLocation>(await send("/api/workspace/library")),
    setMediaLibrary: async (location: string, volumeId: string) =>
      readAnswer<MediaLibraryLocation>(await send("/api/workspace/library", json({ location, volumeId }, "PUT"))),
  };
}
