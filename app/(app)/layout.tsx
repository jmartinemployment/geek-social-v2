import { Suspense } from "react";
import { DemoPillMark, SignedInAsMark } from "@/app/(app)/DemoMarks";
import { AppSidebar, AppSidebarList } from "@/components/AppSidebar";
import { LibrarySaver } from "@/components/LibrarySaver";
import { LiveProvider, LiveStatus } from "@/components/LiveProvider";
import { SignOutButton } from "@/components/SignOutButton";
import { SiteNavbar } from "@/components/SiteNavbar";
import { buttonClass } from "@/components/ui";

/**
 * The signed-in app's frame: the site's navbar (Home, and Dashboard, which leads to the app's sections), with the live connection's state and
 * who is signed in and sign-out at its end; the sections down the left (AppSidebar); in the demo account, its pill in the navbar; and, inside the Geek-Social-v2 app, the
 * saving of new files into the Media Library. It reads no session itself, so it is part of the static shell; each page reads the
 * session and its data inside its own <Suspense> boundary, and so does the demo account's pill.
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
            <Suspense fallback={null}>
              <SignedInAsMark />
            </Suspense>
            <SignOutButton className={buttonClass.quiet} />
          </>
        }
      />
      <div className="flex flex-1 flex-col lg:flex-row">
        <Suspense fallback={<AppSidebarList pathname={null} />}>
          <AppSidebar />
        </Suspense>
        <main className="min-w-0 flex-1 bg-ground">{children}</main>
      </div>
    </LiveProvider>
  );
}
