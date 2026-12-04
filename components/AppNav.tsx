"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The app's sections, behind the navbar's Dashboard item. The current one is marked for the eye and for a screen reader. */
export const APP_SECTIONS = [
  { href: "/runs", label: "Runs", matches: (path: string) => path === "/runs" || /^\/runs\/(?!new)/.test(path) },
  { href: "/runs/new", label: "New run", matches: (path: string) => path.startsWith("/runs/new") },
  { href: "/planner", label: "Planner", matches: (path: string) => path.startsWith("/planner") },
  { href: "/library", label: "Media Library", matches: (path: string) => path.startsWith("/library") },
  { href: "/uploads", label: "Media Server", matches: (path: string) => path.startsWith("/uploads") },
  { href: "/ctas", label: "CTA library", matches: (path: string) => path.startsWith("/ctas") },
  { href: "/accounts", label: "Accounts", matches: (path: string) => path.startsWith("/accounts") },
] as const;

/** The sections with the current one marked. It reads the address, so the navbar renders it inside <Suspense>. */
export function DashboardLinks({ onNavigate }: { onNavigate: () => void }) {
  return <DashboardLinkList pathname={usePathname()} onNavigate={onNavigate} />;
}

/** The sections. With no address (the static shell, before the address is known) none is marked. Choosing one closes the menu. */
export function DashboardLinkList({ pathname, onNavigate }: { pathname: string | null; onNavigate: () => void }) {
  return (
    <ul className="m-0 flex list-none flex-col items-center gap-1 p-0 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-4">
      {APP_SECTIONS.map((section) => {
        const current = pathname !== null && section.matches(pathname);
        return (
          <li key={section.href}>
            <Link
              href={section.href}
              aria-current={current ? "page" : undefined}
              onClick={onNavigate}
              className={`block rounded px-3 py-2 text-base font-semibold no-underline transition-colors ${
                current ? "bg-[#C83803] text-white" : "text-black hover:text-[#8C2703]"
              }`}
            >
              {section.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
