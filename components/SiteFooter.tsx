import Image from "next/image";
import Link from "next/link";
import { getTenantBrand, type TenantBrand } from "@/lib/tenant/brand-config";

const DEFAULT_SITE = "https://geekatyourspot.com";

const HUB_GROUPS = [
  {
    label: "Use Cases",
    links: [
      { label: "All Use Cases", href: "/use-cases" },
      { label: "Marketing Use Cases", href: "/use-cases/marketing" },
      { label: "Accounting Use Cases", href: "/use-cases/accounting" },
    ],
  },
  {
    label: "Tools",
    links: [
      { label: "All Tools", href: "/tools" },
      { label: "Marketing Tools", href: "/tools/marketing" },
      { label: "Accounting Tools", href: "/tools/accounting" },
    ],
  },
  {
    label: "Resources",
    links: [
      { label: "Blog", href: "/blog" },
      { label: "Glossary", href: "/glossary" },
      { label: "Methodology", href: "/methodology" },
    ],
  },
] as const;

const SOCIAL = [
  {
    label: "Geek @ Your Spot LLC on Facebook",
    href: "https://www.facebook.com/GeekAtYourSpot/",
    iconClass: "h-8 w-8",
    path: "M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z",
  },
  {
    label: "Geek @ Your Spot LLC on LinkedIn",
    href: "https://www.linkedin.com/company/geekatyourspot",
    iconClass: "h-8 w-7",
    path: "M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z",
  },
  {
    label: "Geek @ Your Spot LLC on Instagram",
    href: "https://www.instagram.com/geekatyourspot",
    iconClass: "h-8 w-8",
    path: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.351-.2 6.78-2.618 6.98-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z",
  },
] as const;

function HubGroup({ group }: { group: (typeof HUB_GROUPS)[number] }) {
  return (
    <div className="pb-4">
      <h2 className="text-base font-bold uppercase text-white shadow-text">{group.label}</h2>
      <ul className="m-0 list-none p-0">
        {group.links.map((link) => (
          <li key={link.href} className="py-1">
            <a href={`${DEFAULT_SITE}${link.href}`} className="text-sm font-bold text-white no-underline transition-colors hover:text-[#c83803]">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DefaultBrand() {
  return (
    <>
      <a href={DEFAULT_SITE} className="inline-block py-5">
        <Image src="/GeekAtYourSpotWhite.svg" alt="Geek @ Your Spot LLC" width={116} height={48} />
      </a>
      <p className="py-5 text-base text-white shadow-text">
        Design and build AI implementation and automation architectures for brands that refuse to settle for average.
      </p>
      <div className="flex gap-10">
        {SOCIAL.map((social) => (
          <a
            key={social.href}
            href={social.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={social.label}
            className="group inline-block h-8 w-8 cursor-pointer transition-all duration-300"
          >
            <svg className={`${social.iconClass} transition-transform group-hover:scale-110`} fill="#c83803" viewBox="0 0 24 24" aria-hidden="true">
              <path fillRule="evenodd" d={social.path} clipRule="evenodd" />
            </svg>
          </a>
        ))}
      </div>
    </>
  );
}

function Legal({ brand }: { brand: TenantBrand }) {
  const privacyHref = brand.privacyUrl ?? "/privacy";
  const termsHref = brand.termsUrl ?? "/terms";
  const legalLinks = [
    { label: "Privacy Policy", href: privacyHref },
    { label: "Terms of Service", href: termsHref },
  ];
  return (
    <>
      <p className="m-0 inline-block text-center text-xs">&copy; 2026 {brand.companyLegalName}</p>
      <p className="m-0 inline-block text-center text-xs">All rights reserved</p>
      {legalLinks.map((link) => (
        <p key={link.label} className="m-0 inline-block text-center text-xs">
          {link.href.startsWith("/") ? (
            <Link href={link.href} className="text-inherit no-underline transition-colors hover:text-white">
              {link.label}
            </Link>
          ) : (
            <a href={link.href} target="_blank" rel="noopener noreferrer" className="text-inherit no-underline transition-colors hover:text-white">
              {link.label}
            </a>
          )}
        </p>
      ))}
    </>
  );
}

/**
 * White-label-ready site footer.
 * When `hidePoweredBy` is enabled or a non-default tenant brand is active, renders a clean
 * agency-branded footer with zero vendor links or logos. On the default deployment, preserves
 * the primary Geek @ Your Spot LLC footer.
 */
export function SiteFooter({ brand: brandProp }: { brand?: TenantBrand } = {}) {
  const brand = brandProp ?? getTenantBrand();
  const isWhiteLabeled = brand.hidePoweredBy || brand.slug !== "default";

  if (isWhiteLabeled) {
    return (
      <footer className="bg-[var(--brand-primary,#0B162A)] py-8 font-(family-name:--font-figtree) text-white">
        <div className="container mx-auto flex flex-col gap-6 px-5">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-2">
              {brand.marketingUrl ? (
                <a href={brand.marketingUrl} target="_blank" rel="noopener noreferrer" className="inline-block">
                  <Image src={brand.logoDarkUrl} alt={brand.companyLegalName} width={116} height={48} unoptimized />
                </a>
              ) : (
                <Image src={brand.logoDarkUrl} alt={brand.companyLegalName} width={116} height={48} unoptimized />
              )}
              <p className="max-w-md text-sm text-white/80">{brand.tagline}</p>
            </div>
            {brand.supportEmail ? (
              <a
                href={`mailto:${brand.supportEmail}`}
                className="text-sm font-semibold text-white/90 underline hover:text-white"
              >
                {brand.supportEmail}
              </a>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5 uppercase tracking-widest text-slate-400">
            <Legal brand={brand} />
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="bg-[#0B162A] pt-5 font-(family-name:--font-figtree)">
      <div className="container mt-5 flex flex-col justify-center pt-5 lg:hidden">
        <div className="my-5 grid grid-cols-1 gap-8 py-5">
          <div>
            <DefaultBrand />
          </div>
          <div>
            {HUB_GROUPS.map((group) => (
              <HubGroup key={group.label} group={group} />
            ))}
          </div>
        </div>
        <div className="mt-5 flex flex-col items-center justify-center border-t border-white/5 py-5">
          <div className="flex w-full flex-col items-center gap-3 px-5 text-center uppercase tracking-widest text-slate-500">
            <Legal brand={brand} />
          </div>
        </div>
      </div>
      <div className="container mt-5 hidden flex-col justify-center pt-5 lg:flex">
        <div className="container my-5 grid grid-cols-12 gap-4 py-5">
          <div className="col-span-3">
            <DefaultBrand />
          </div>
          <div className="col-span-9">
            <div className="grid grid-cols-3 gap-4">
              {HUB_GROUPS.map((group) => (
                <HubGroup key={group.label} group={group} />
              ))}
            </div>
          </div>
        </div>
        <div className="mt-5 flex flex-col items-center justify-center border-t border-white/5 py-5">
          <div className="flex w-full flex-row items-center justify-between gap-6 px-5 text-center uppercase tracking-widest text-slate-500">
            <Legal brand={brand} />
          </div>
        </div>
      </div>
    </footer>
  );
}
