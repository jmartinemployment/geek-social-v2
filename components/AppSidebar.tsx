"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_SECTIONS } from "@/lib/app-sections";

/** The section a path belongs to: Runs holds every run page, the others hold everything under their own address. */
export function sectionOf(path: string): string | null {
  if (path === "/runs" || path.startsWith("/runs/")) return "/runs/new";
  const found = APP_SECTIONS.find((section) => section.href !== "/runs/new" && (path === section.href || path.startsWith(`${section.href}/`)));
  return found ? found.href : null;
}

/**
 * The app's sections down the left of every signed-in page, the current one marked for the eye and for a screen reader. On a narrow
 * screen it is a row across the top. It reads the address, so the layout renders it inside <Suspense>, with the unmarked list first.
 */
export function AppSidebar() {
  return <AppSidebarList pathname={usePathname()} />;
}

/** The sections. With no address (the static shell, before the address is known) none is marked. */
export function AppSidebarList({ pathname }: { pathname: string | null }) {
  const current = pathname === null ? null : sectionOf(pathname);
  return (
    <nav aria-label="Sections" className="border-b border-line bg-white font-(family-name:--font-figtree) lg:w-56 lg:shrink-0 lg:border-r lg:border-b-0">
      <ul className="m-0 flex list-none gap-1 overflow-x-auto p-2 lg:sticky lg:top-16 lg:flex-col lg:overflow-visible lg:p-4">
        {APP_SECTIONS.map((section) => {
          const here = section.href === current;
          return (
            <li key={section.href} className="shrink-0">
              <Link
                href={section.href}
                aria-current={here ? "page" : undefined}
                className={`block whitespace-nowrap rounded px-3 py-2 text-base font-semibold no-underline transition-colors ${
                  here ? "bg-[#C83803] text-white" : "text-black hover:text-[#8C2703]"
                }`}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
