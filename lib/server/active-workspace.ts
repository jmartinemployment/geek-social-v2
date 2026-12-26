import "server-only";

export const ACTIVE_WORKSPACE_COOKIE = "gs_workspace_id";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReadableCookieStore {
  get(name: string): { value: string } | undefined;
}

export interface WritableCookieStore extends ReadableCookieStore {
  set(
    name: string,
    value: string,
    options?: {
      httpOnly?: boolean;
      sameSite?: "lax" | "strict" | "none";
      secure?: boolean;
      path?: string;
      maxAge?: number;
    },
  ): unknown;
  delete(name: string): unknown;
}

export function isValidWorkspaceId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

export function readActiveWorkspaceId(jar: ReadableCookieStore): string | null {
  const raw = jar.get(ACTIVE_WORKSPACE_COOKIE)?.value?.trim();
  return isValidWorkspaceId(raw) ? raw : null;
}

export function writeActiveWorkspaceId(jar: WritableCookieStore, workspaceId: string): void {
  if (!isValidWorkspaceId(workspaceId)) return;
  jar.set(ACTIVE_WORKSPACE_COOKIE, workspaceId.trim(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export function clearActiveWorkspaceId(jar: WritableCookieStore): void {
  jar.delete(ACTIVE_WORKSPACE_COOKIE);
}
