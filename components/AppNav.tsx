"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The app's sections. The current one is marked for the eye and for a screen reader. */
export const APP_SECTIONS = [
  { href: "/runs", label: "Runs", matches: (path: string) => path === "/runs" || /^\/runs\/(?!new)/.test(path) },
  { href: "/runs/new", label: "New run", matches: (path: string) => path.startsWith("/runs/new") },
  { href: "/planner", label: "Planner", matches: (path: string) => path.startsWith("/planner") },
  { href: "/library", label: "Media Library", matches: (path: string) => path.startsWith("/library") },
  { href: "/uploads", label: "Media Server", matches: (path: string) => path.startsWith("/uploads") },
  { href: "/ctas", label: "CTA library", matches: (path: string) => path.startsWith("/ctas") },
  { href: "/accounts", label: "Accounts", matches: (path: string) => path.startsWith("/accounts") },
] as const;

/** The sections with the current one marked. It reads the address, so the layout renders it inside <Suspense>. */
export function AppNav() {
  return <AppNavLinks pathname={usePathname()} />;
}

/** The sections. With no address (the static shell, before the address is known) none is marked. */
export function AppNavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Sections" className="flex flex-wrap gap-1">
      {APP_SECTIONS.map((section) => {
        const current = pathname !== null && section.matches(pathname);
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={current ? "page" : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
              current ? "bg-[#c83803] text-white" : "text-brand-maastricht-blue hover:bg-muted"
            }`}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
