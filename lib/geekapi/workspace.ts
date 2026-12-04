import "server-only";
import { z } from "zod";
import { readAnswer, readChecked } from "@/lib/api-error";
import type { Send } from "@/lib/api-client";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

/** The person's workspace: one per GeekOAuth user, holding their runs, drafts, CTA library, accounts and posts. */
export interface Workspace {
  id: string;
  ownerUserId: string;
  name: string;
  storageQuotaBytes: number;
  createdAt: string;
  /** The demo account's workspace (demo@geekatyourspot.com): a post scheduled from it is never sent, and it holds demo connections only. */
  demo: boolean;
}

/** GET/POST api/workspace. */
export interface WorkspaceView {
  workspace: Workspace;
  /** True only for the workspace whose owner may use the RAG library. */
  ragAccess: boolean;
}

const workspaceViewSchema = z.object({
  workspace: z.object({
    id: z.string().min(1),
    ownerUserId: z.string().min(1),
    name: z.string(),
    storageQuotaBytes: z.number(),
    createdAt: z.string().min(1),
    demo: z.boolean(),
  }),
  ragAccess: z.boolean(),
}) satisfies z.ZodType<WorkspaceView>;

/** GeekAPI's api/workspace. The workspace is never named: GeekAPI finds it from the token's subject. */
export function workspaceApi(send: Send) {
  const json = (body: unknown, method: string): RequestInit => ({ method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  return {
    workspace: async () => readChecked(await send("/api/workspace"), workspaceViewSchema, "your workspace"),
    createWorkspace: async (name: string) => readChecked(await send("/api/workspace", json({ name }, "POST")), workspaceViewSchema, "your new workspace"),
    /** The library's location; not_found (404) when none is set yet. */
    mediaLibrary: async () => readAnswer<MediaLibraryLocation>(await send("/api/workspace/library")),
    setMediaLibrary: async (location: string, volumeId: string) =>
      readAnswer<MediaLibraryLocation>(await send("/api/workspace/library", json({ location, volumeId }, "PUT"))),
  };
}
