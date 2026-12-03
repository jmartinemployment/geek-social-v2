import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { AppNav, AppNavLinks } from "@/components/AppNav";
import { LibrarySaver } from "@/components/LibrarySaver";
import { LiveProvider, LiveStatus } from "@/components/LiveProvider";
import { SignOutButton } from "@/components/SignOutButton";
import { buttonClass } from "@/components/ui";

/**
 * The signed-in app's frame: the sections, the live connection's state and sign-out, and, inside the Geek-Social-v2 app, the saving of
 * new files into the Media Library. It reads no session itself, so it is part of the static shell; each page reads the session and
 * its data inside its own <Suspense> boundary.
 */
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <LiveProvider>
      <LibrarySaver />
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/runs" aria-label="Geek-Social-v2, your runs" className="shrink-0">
            <Image src="/GeekAtYourSpot.svg" alt="Geek @ Your Spot logo" width={97} height={40} priority />
          </Link>
          <Suspense fallback={<AppNavLinks pathname={null} />}>
            <AppNav />
          </Suspense>
          <div className="ml-auto flex items-center gap-4">
            <LiveStatus />
            <SignOutButton className={buttonClass.quiet} />
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
    </LiveProvider>
  );
}
