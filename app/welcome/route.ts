import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ApiError } from "@/lib/api-error";
import { authFailurePage } from "@/lib/auth-failure";
import { oauthConfig } from "@/lib/env";
import { routeApi } from "@/lib/geekapi/server";
import { readSession } from "@/lib/session";

/**
 * Where a signed-in person without a workspace is sent: by every page (requireWorkspace) and by a sign-up's return. An account has
 * exactly one workspace and nothing about it is chosen, so nothing is asked: it is made here, named after the account, and the person
 * goes on to start a run. One who already has a workspace goes to the dashboard.
 */
export async function GET() {
  const session = await readSession(await cookies());
  if (!session) return to("/api/auth/login");

  try {
    await routeApi.workspace();
    return to("/dashboard");
  } catch (err) {
    if (!(err instanceof ApiError && err.code === "not_found")) return failed(err);
  }

  const name = (session.user.name ?? session.user.email ?? "").trim();
  if (!name) {
    return authFailurePage("Workspace not made", "Your sign-in carries no name and no email, so there is nothing to name your workspace after.", 403);
  }
  try {
    await routeApi.createWorkspace(name);
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 409)) return failed(err);
    // 409 is either another tab's first visit having made this account's workspace a moment ago, or GeekAPI refusing a second,
    // empty workspace because the operator's already belongs to another sign-in. Only a workspace that now exists goes on;
    // otherwise GeekAPI's reason is shown, never a redirect that would come straight back here.
    try {
      await routeApi.workspace();
    } catch {
      return failed(err);
    }
  }
  return to("/post");
}

function to(path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, oauthConfig.appOrigin), 303);
  response.headers.set("cache-control", "no-store");
  return response;
}

function failed(err: unknown): NextResponse {
  if (err instanceof ApiError) return authFailurePage("Workspace not made", err.message, err.status, "/welcome");
  throw err;
}
