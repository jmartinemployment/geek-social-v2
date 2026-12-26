"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/agency", label: "Client workspaces" },
  { href: "/agency/branding", label: "White-label branding" },
  { href: "/agency/alerts", label: "Alerts & reports" },
  { href: "/agency/billing", label: "Plans & billing" },
] as const;

export function AgencySubNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Agency sections" className="mb-6 flex flex-wrap gap-2 border-b border-line pb-3">
      {TABS.map((tab) => {
        const active = tab.href === "/agency" ? pathname === "/agency" : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              active
                ? "bg-navy text-white shadow-xs"
                : "border border-line bg-white text-ink hover:bg-surface"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
