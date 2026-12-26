import { Suspense } from "react";
import { DemoPillMark, SignedInAsMark } from "@/app/(app)/DemoMarks";
import { WorkspaceSwitcherSlot } from "@/app/(app)/WorkspaceSwitcherSlot";
import { AppSidebar, AppSidebarList } from "@/components/AppSidebar";
import { LibrarySaver } from "@/components/LibrarySaver";
import { LiveProvider, LiveStatus } from "@/components/LiveProvider";
import { SignOutButton } from "@/components/SignOutButton";
import { SiteNavbar } from "@/components/SiteNavbar";
import { buttonClass } from "@/components/ui";

/**
 * The signed-in app shell: translucent sticky top navbar with live status and identity controls,
 * grouped left navigation rail (AppSidebar), and cool-neutral canvas main surface.
 */
export default function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <LiveProvider>
      <LibrarySaver />
      <SiteNavbar
        end={
          <div className="flex items-center gap-3">
            <Suspense fallback={null}>
              <DemoPillMark />
            </Suspense>
            <LiveStatus />
            <span aria-hidden="true" className="hidden h-4 w-px bg-line sm:inline-block" />
            <Suspense fallback={null}>
              <SignedInAsMark />
            </Suspense>
            <SignOutButton className={buttonClass.quiet} />
          </div>
        }
      />
      <div className="flex flex-1 flex-col lg:flex-row">
        <Suspense fallback={<AppSidebarList pathname={null} />}>
          <AppSidebar
            header={
              <Suspense fallback={null}>
                <WorkspaceSwitcherSlot />
              </Suspense>
            }
          />
        </Suspense>
        <main className="min-w-0 flex-1 bg-ground">{children}</main>
      </div>
    </LiveProvider>
  );
}
