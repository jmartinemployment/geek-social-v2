import { Suspense } from "react";
import { DemoBarMark, DemoPillMark } from "@/app/(app)/DemoMarks";
import { LibrarySaver } from "@/components/LibrarySaver";
import { LiveProvider, LiveStatus } from "@/components/LiveProvider";
import { SignOutButton } from "@/components/SignOutButton";
import { SiteNavbar } from "@/components/SiteNavbar";
import { buttonClass } from "@/components/ui";

/**
 * The signed-in app's frame: the site's navbar (Home, and Dashboard, which leads to the app's sections), with the live connection's state and
 * sign-out at its end; in the demo account, its pill in the navbar and its bar under it; and, inside the Geek-Social-v2 app, the
 * saving of new files into the Media Library. It reads no session itself, so it is part of the static shell; each page reads the
 * session and its data inside its own <Suspense> boundary, and so do the demo account's two marks.
 */
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <LiveProvider>
      <LibrarySaver />
      <SiteNavbar
        end={
          <>
            <Suspense fallback={null}>
              <DemoPillMark />
            </Suspense>
            <LiveStatus />
            <SignOutButton className={buttonClass.quiet} />
          </>
        }
      />
      <Suspense fallback={null}>
        <DemoBarMark />
      </Suspense>
      <main className="flex-1 bg-ground">{children}</main>
    </LiveProvider>
  );
}
