import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { getTenantBrand } from "@/lib/tenant/brand-config";

const itemClass =
  "rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 no-underline transition-colors hover:bg-slate-100 hover:text-navy";

/**
 * The site's one navbar, shared by the public front door and every signed-in app page.
 * Holds only Home and Dashboard in `<nav aria-label="Site">` and renders `end` at the far right
 * (demo pill, live status, signed-in identity, and sign-out inside the app).
 */
export function SiteNavbar({ end }: { end?: ReactNode }) {
  const brand = getTenantBrand();
  return (
    <header className="sticky top-0 z-[60] h-16 border-b border-line bg-white/95 font-(family-name:--font-figtree) backdrop-blur-md">
      <div className="mx-auto grid h-full max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 sm:px-6">
        <Link
          href="/"
          aria-label={`${brand.appName} home`}
          className="flex shrink-0 items-center justify-self-start rounded-lg transition-opacity hover:opacity-85"
        >
          <Image src={brand.logoLightUrl} alt={`${brand.appName} logo`} width={116} height={48} priority />
        </Link>
        <nav aria-label="Site">
          <ul className="m-0 flex list-none items-center gap-1 p-0">
            <li>
              <Link href="/" className={itemClass}>
                Home
              </Link>
            </li>
            <li>
              <Link href="/dashboard" className={itemClass}>
                Dashboard
              </Link>
            </li>
          </ul>
        </nav>
        <div className="flex items-center gap-3 justify-self-end">{end}</div>
      </div>
    </header>
  );
}
