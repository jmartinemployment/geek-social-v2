import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { OnboardingChecklist } from "@/app/(app)/dashboard/OnboardingChecklist";
import { SectionIcon } from "@/components/NavIcons";
import { PageFrame, buttonClass } from "@/components/ui";
import { APP_SECTIONS } from "@/lib/app-sections";

export const metadata: Metadata = { title: "Dashboard" };

/** The dashboard: quick actions and themed overview of every section of the workspace. */
export default function Dashboard() {
  return (
    <PageFrame
      title="Dashboard"
      intro="Create, schedule, respond, and analyze across every connected channel from one workspace."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/post" className={buttonClass.primary}>
            Create Post
          </Link>
          <Link href="/planner" className={buttonClass.onNavy}>
            Calendar
          </Link>
          <Link href="/agency" className={buttonClass.onNavy}>
            Clients
          </Link>
          <Link href="/uploads" className={buttonClass.onNavy}>
            Upload Media
          </Link>
        </div>
      }
    >
      <Suspense fallback={null}>
        <OnboardingChecklist />
      </Suspense>
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {APP_SECTIONS.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              className="group flex h-full flex-col rounded-xl border border-slate-200/80 bg-white p-5 no-underline shadow-[0_1px_2px_rgba(11,22,42,0.04),0_4px_12px_rgba(11,22,42,0.03)] transition-all hover:-translate-y-0.5 hover:border-orange/60 hover:shadow-md"
            >
              <div className="mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-navy transition-colors group-hover:bg-orange/10 group-hover:text-orange">
                <SectionIcon href={section.href} />
              </div>
              <span className="block font-heading text-base font-bold tracking-tight text-navy transition-colors group-hover:text-orange">
                {section.label}
              </span>
              <span className="mt-1.5 block text-sm leading-relaxed text-soft">{section.about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </PageFrame>
  );
}
