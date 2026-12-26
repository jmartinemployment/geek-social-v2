import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { AcceptInviteClient } from "@/app/invite/[token]/AcceptInviteClient";
import { SiteNavbar } from "@/components/SiteNavbar";
import { Time } from "@/components/Time";
import { Badge, Notice, Panel, Skeleton, buttonClass } from "@/components/ui";
import { fetchPublicInvitePreview } from "@/lib/geekapi/public-review";
import { outcome } from "@/lib/geekapi/server";
import { roleLabel, roleSummary } from "@/lib/geekapi/team-types";
import { readSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Workspace invitation",
  robots: { index: false, follow: false },
};

export default function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-ground">
      <SiteNavbar />
      <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-5 py-12">
        <div className="w-full">
          <Suspense
            fallback={
              <Panel title="Workspace invitation">
                <Skeleton lines={5} />
              </Panel>
            }
          >
            <AcceptInviteBody params={params} />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function AcceptInviteBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [preview, session] = await Promise.all([
    outcome(() => fetchPublicInvitePreview(token)),
    readSession(await cookies()),
  ]);

  const returnTo = `/invite/${encodeURIComponent(token)}`;
  const loginHref = `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

  if (!preview.ok) {
    return (
      <Panel title="Invitation unavailable">
        <div className="space-y-4">
          <Notice tone="warn">{preview.error.message}</Notice>
          <Link href="/" className={buttonClass.secondary}>
            Back to home
          </Link>
        </div>
      </Panel>
    );
  }

  if (!preview.value.valid) {
    return (
      <Panel title={`Invitation ${preview.value.status}`}>
        <div className="space-y-4 text-sm text-navy">
          <Notice tone="info">
            This invitation to <strong>{preview.value.workspaceName}</strong> is {preview.value.status} and can no longer be accepted.
          </Notice>
          <p className="text-xs text-soft">Ask a workspace owner or admin to send a fresh invite link.</p>
          <Link href={session ? "/post" : "/"} className={buttonClass.secondary}>
            {session ? "Go to your workspace" : "Back to home"}
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title={`Join ${preview.value.workspaceName}`}>
      <div className="space-y-5 text-sm text-navy">
        <p>
          You have been invited to collaborate in <strong>{preview.value.workspaceName}</strong>.
        </p>

        <dl className="space-y-2 rounded-md border border-line bg-slate-50/70 p-3.5 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-soft">Invited email</dt>
            <dd className="font-medium text-navy">{preview.value.email}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-soft">Assigned role</dt>
            <dd>
              <Badge tone="good">{roleLabel(preview.value.role)}</Badge>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-soft">Expires</dt>
            <dd className="text-navy">
              <Time value={preview.value.expiresAt} />
            </dd>
          </div>
        </dl>

        <p className="text-xs text-soft">{roleSummary(preview.value.role)}</p>

        {session ? (
          <AcceptInviteClient token={token} workspaceName={preview.value.workspaceName} />
        ) : (
          <div className="space-y-3">
            <a href={loginHref} className={`${buttonClass.primary} block w-full text-center no-underline`}>
              Sign in to accept invitation
            </a>
            <p className="text-center text-xs text-soft">You will return right back here after signing in.</p>
          </div>
        )}
      </div>
    </Panel>
  );
}
