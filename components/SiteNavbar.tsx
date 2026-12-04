"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { DashboardLinkList, DashboardLinks } from "@/components/AppNav";

/**
 * The site's one navbar, on the home page and on every page of the app, drawn as the Geek @ Your Spot style guide draws it: sticky,
 * 4rem tall, white, with a black 10% bottom border and a small shadow. The app's sections are behind its one Dashboard item, which
 * opens as a white panel fixed under the bar, above a 30% black scrim. Escape, the scrim or a chosen section closes it. `end` holds
 * what the page puts at the far right: the live connection and sign-out in the app; the home page puts nothing there.
 */
export function SiteNavbar({ end }: { end?: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    // The page scrolls on <html> as well as <body>, so both are held while the menu is open.
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <>
      <header className="sticky top-0 z-[60] h-16 border-b border-black/10 bg-white font-(family-name:--font-figtree) shadow-sm">
        <div className="container grid h-full grid-cols-[1fr_auto_1fr] items-center gap-4">
          <Link href="/" aria-label="Geek-Social-v2 home" className="flex shrink-0 items-center justify-self-start">
            <Image src="/GeekAtYourSpot.svg" alt="Geek @ Your Spot logo" width={116} height={48} priority />
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="dashboard-menu"
            onClick={() => setOpen((was) => !was)}
            className="flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-2 py-2 text-base font-semibold text-black hover:text-[#8C2703]"
          >
            Dashboard
            <svg width="16" height="16" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true" className={open ? "rotate-180" : undefined}>
              <path
                fillRule="evenodd"
                d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"
              />
            </svg>
          </button>
          <div className="flex items-center gap-4 justify-self-end">{end}</div>
        </div>
      </header>

      <nav
        id="dashboard-menu"
        aria-label="Dashboard"
        hidden={!open}
        className="fixed inset-x-0 top-16 z-[60] max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain border-b border-black/10 bg-white font-(family-name:--font-figtree) shadow-md"
      >
        <div className="container py-4">
          <Suspense fallback={<DashboardLinkList pathname={null} onNavigate={close} />}>
            <DashboardLinks onNavigate={close} />
          </Suspense>
        </div>
      </nav>

      <div hidden={!open} aria-hidden="true" onClick={close} className="fixed inset-x-0 bottom-0 top-16 z-[59] bg-black/30" />
    </>
  );
}
