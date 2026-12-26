"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SectionIcon } from "@/components/NavIcons";
import { APP_SECTIONS } from "@/lib/app-sections";

const NAV_GROUPS = [
  { label: "Create & Publish", hrefs: ["/post", "/videos", "/planner", "/queues"] as readonly string[] },
  { label: "Engage & Insights", hrefs: ["/analytics", "/inbox", "/ideas"] as readonly string[] },
  { label: "Brand & Assets", hrefs: ["/brand", "/team", "/library", "/uploads", "/ctas"] as readonly string[] },
  { label: "Connections", hrefs: ["/accounts", "/agency"] as readonly string[] },
] as const;

/** The section a path belongs to: each holds everything under its own address (Post holds every earlier post, /post/<id>). */
export function sectionOf(path: string): string | null {
  const found = APP_SECTIONS.find((section) => path === section.href || path.startsWith(`${section.href}/`));
  return found ? found.href : null;
}

/**
 * The app's grouped navigation rail down the left of every signed-in page, with crisp stroke icons and
 * soft-orange active pill states. On narrow screens it collapses into a scrollable horizontal strip.
 */
export function AppSidebar({ header }: { header?: React.ReactNode } = {}) {
  return <AppSidebarList pathname={usePathname()} header={header} />;
}

/** The sections, grouped visually while preserving the exact APP_SECTIONS link order and label text. */
export function AppSidebarList({ pathname, header }: { pathname: string | null; header?: React.ReactNode }) {
  const current = pathname === null ? null : sectionOf(pathname);
  const byHref = new Map<string, (typeof APP_SECTIONS)[number]>(APP_SECTIONS.map((s) => [s.href, s]));
  const groupedHrefs = new Set(NAV_GROUPS.flatMap((g) => g.hrefs));
  const extraSections = APP_SECTIONS.filter((s) => !groupedHrefs.has(s.href));

  return (
    <nav
      aria-label="Sections"
      className="border-b border-line bg-white font-(family-name:--font-figtree) lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0"
    >
      <div className="flex gap-1.5 overflow-x-auto px-3 py-2.5 lg:sticky lg:top-16 lg:flex-col lg:gap-5 lg:overflow-visible lg:px-3.5 lg:py-5">
        {header ? <div className="hidden lg:block">{header}</div> : null}
        {NAV_GROUPS.map((group) => {
          const items = group.hrefs
            .map((href) => byHref.get(href))
            .filter((s): s is (typeof APP_SECTIONS)[number] => Boolean(s));
          if (items.length === 0) return null;

          return (
            <div key={group.label} className="flex shrink-0 items-center gap-1 lg:block">
              <p className="hidden px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-soft/80 lg:block">
                {group.label}
              </p>
              <ul className="m-0 flex list-none items-center gap-1 p-0 lg:flex-col lg:items-stretch lg:gap-0.5">
                {items.map((section) => {
                  const here = section.href === current;
                  return (
                    <li key={section.href} className="shrink-0">
                      <Link
                        href={section.href}
                        aria-current={here ? "page" : undefined}
                        className={`relative flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                          here
                            ? "bg-orange/10 font-semibold text-orange"
                            : "font-medium text-slate-700 hover:bg-slate-100/80 hover:text-navy"
                        }`}
                      >
                        {here ? (
                          <span
                            aria-hidden="true"
                            className="hidden h-4 w-[3px] rounded-full bg-orange lg:absolute lg:left-0 lg:block"
                          />
                        ) : null}
                        <SectionIcon
                          href={section.href}
                          className={`shrink-0 ${here ? "text-orange" : "text-slate-500"}`}
                        />
                        {section.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {extraSections.length > 0 ? (
          <ul className="m-0 flex list-none items-center gap-1 p-0 lg:flex-col lg:items-stretch lg:gap-0.5">
            {extraSections.map((section) => {
              const here = section.href === current;
              return (
                <li key={section.href} className="shrink-0">
                  <Link
                    href={section.href}
                    aria-current={here ? "page" : undefined}
                    className={`relative flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm no-underline transition-colors ${
                      here
                        ? "bg-[#c83803]/10 font-semibold text-[#c83803]"
                        : "font-medium text-slate-700 hover:bg-slate-100/80 hover:text-navy"
                    }`}
                  >
                    <SectionIcon
                      href={section.href}
                      className={`shrink-0 ${here ? "text-[#c83803]" : "text-slate-500"}`}
                    />
                    {section.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </nav>
  );
}
