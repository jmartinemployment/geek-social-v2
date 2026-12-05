import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

const itemClass = "rounded px-3 py-2 text-base font-semibold text-black no-underline hover:text-[#8C2703]";

/**
 * The site's one navbar, on the home page and on every page of the app, drawn as the Geek @ Your Spot style guide draws it: sticky,
 * 4rem tall, white, with a black 10% bottom border and a small shadow. It holds two items, Home and Dashboard. Dashboard is the
 * dashboard page, where the app's sections are; it is behind sign-in, so a person not signed in is asked to sign in first. `end` holds
 * what the page puts at the far right: the live connection and sign-out in the app; the home page puts nothing there.
 */
export function SiteNavbar({ end }: { end?: ReactNode }) {
  return (
    <header className="sticky top-0 z-[60] h-16 border-b border-black/10 bg-white font-(family-name:--font-figtree) shadow-sm">
      <div className="container grid h-full grid-cols-[1fr_auto_1fr] items-center gap-4">
        <Link href="/" aria-label="Geek-Social-v2 home" className="flex shrink-0 items-center justify-self-start">
          <Image src="/GeekAtYourSpot.svg" alt="Geek @ Your Spot logo" width={116} height={48} priority />
        </Link>
        <nav aria-label="Site">
          <ul className="m-0 flex list-none items-center gap-2 p-0">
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
        <div className="flex items-center gap-4 justify-self-end">{end}</div>
      </div>
    </header>
  );
}
