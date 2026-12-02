import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui";

export const metadata: Metadata = { title: "Signed out" };

/** Where signing out lands: a public page, so it does not bounce straight back into a sign-in prompt. */
export default function SignedOut() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-16">
      <h1 className="text-2xl font-bold text-brand-maastricht-blue">You are signed out</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your sign-in to Geek-Social-v2 has ended on this browser.</p>
      <div className="mt-6">
        <Link href="/api/auth/login" className={buttonClass.primary}>
          Sign in again
        </Link>
      </div>
    </main>
  );
}
