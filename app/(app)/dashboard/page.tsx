import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/ui";
import { APP_SECTIONS } from "@/lib/app-sections";

export const metadata: Metadata = { title: "Dashboard" };

/** The dashboard: where the app's sections are. The proxy asks for sign-in before this page is shown. */
export default function Dashboard() {
  return (
    <PageFrame title="Dashboard">
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {APP_SECTIONS.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              className="block h-full rounded border border-line bg-white p-5 no-underline shadow-sm transition-colors hover:border-[#C83803]"
            >
              <span className="block text-lg font-bold text-brand-maastricht-blue">{section.label}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{section.about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </PageFrame>
  );
}
