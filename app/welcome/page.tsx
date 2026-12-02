import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ReadFailed, Skeleton } from "@/components/ui";
import { ApiError } from "@/lib/api-error";
import { verifySession } from "@/lib/dal";
import { renderApi } from "@/lib/repurposing/server";
import { WorkspaceForm } from "@/app/welcome/WorkspaceForm";

export const metadata: Metadata = { title: "Welcome" };

/** The sign-up: a signed-in person without a workspace makes one here. One who has one goes on to their runs. */
export default function Welcome() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-16">
      <h1 className="text-2xl font-bold text-brand-maastricht-blue">Welcome to Geek-Social-v2</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Your workspace holds your runs, your CTA library and your drafts. Nobody else&apos;s workspace can see them.
      </p>
      <div className="mt-6">
        <Suspense fallback={<Skeleton lines={2} />}>
          <WelcomeBody />
        </Suspense>
      </div>
    </main>
  );
}

async function WelcomeBody() {
  const person = await verifySession();
  try {
    await renderApi.tenant();
  } catch (err) {
    if (err instanceof ApiError && err.code === "not_found") {
      return <WorkspaceForm suggestedName={person.name ?? person.email ?? ""} />;
    }
    if (err instanceof ApiError) return <ReadFailed what="Your workspace" error={err} />;
    throw err;
  }
  redirect("/repurpose");
}
