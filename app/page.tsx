import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SiteNavbar } from "@/components/SiteNavbar";
import { readSession } from "@/lib/session";
import { getTenantBrand } from "@/lib/tenant/brand-config";

const homeBrand = getTenantBrand();

export const metadata: Metadata = {
  title: `${homeBrand.appName} by ${homeBrand.companyLegalName}`,
  description:
    "Multi-channel social publishing, Brand Brain copy governance, team approvals, and scheduled distribution for LinkedIn, Facebook Pages, Instagram Professional, and YouTube.",
};

const PLATFORMS = [
  {
    name: "LinkedIn Pages & Profiles",
    summary:
      "Publish company Page updates, personal profile posts, native PDF document carousels, graphics, and chained first comments with deterministic UTM tracking.",
  },
  {
    name: "Facebook Pages",
    summary:
      "Connect business Pages through Facebook Login for Business to publish text posts, graphics, Reels, and chained first comments after human approval.",
  },
  {
    name: "Instagram Professional",
    summary:
      "Publish verified JPEG graphics, Reels, and 2 to 10 slide multi-image carousels with pre-publish format, aspect ratio, and daily quota checks.",
  },
  {
    name: "YouTube",
    summary:
      "Upload Shorts and scheduled videos with explicit made-for-kids and altered-content disclosures, custom thumbnails, and shared daily quota protection.",
  },
] as const;

const CAPABILITIES = [
  {
    heading: "Brand Brain and copy guardrails",
    detail:
      "Every workspace keeps its canonical brand voice, lexicon rules, and approved product facts in one place. Deterministic code verifies copy limits, links, and policy rules before a post can be approved or sent.",
  },
  {
    heading: "Human approval and role controls",
    detail:
      "Workspace owners, admins, editors, reviewers, and external client review links govern drafts through explicit review states. Editing an approved draft immediately invalidates approval and cancels pending sends.",
  },
  {
    heading: "Verified native scheduling",
    detail:
      "Each scheduled post passes pre-flight media checks and content-hash verification immediately before dispatch. Tokens are sealed with key-versioned AES-256-GCM encryption bound to the workspace and account.",
  },
] as const;

function SignedOutActions() {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-6">
      <a href="/api/auth/login" className="btn btn-primary">
        Sign in
      </a>
      <a href="/api/auth/register" className="btn border border-white/40 text-white hover:bg-white/10">
        Create an account
      </a>
    </div>
  );
}

async function HomeActions() {
  const session = await readSession(await cookies());
  if (session) {
    return (
      <div className="flex flex-wrap items-center gap-3 pt-6">
        <Link href="/dashboard" className="btn btn-primary">
          Go to Dashboard
        </Link>
        <Link href="/planner" className="btn border border-white/40 text-white hover:bg-white/10">
          Open Calendar
        </Link>
      </div>
    );
  }
  return <SignedOutActions />;
}

/**
 * The public front door for Geek-Social by Geek @ Your Spot LLC.
 * Always serves HTTP 200 without redirecting to sign-in so visitors and platform verification crawlers
 * (Google, Meta, LinkedIn) can read the product overview, supported platforms, and legal policy links.
 */
export default function Home() {
  const brand = getTenantBrand();
  return (
    <div className="flex flex-1 flex-col font-(family-name:--font-figtree)">
      <SiteNavbar />
      <main className="flex-1 bg-ground">
        <section className="bg-navy text-white">
          <div className="container py-16 lg:py-24">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-white/75">
                {brand.appName} by {brand.companyLegalName}
              </p>
              <h1 className="mt-3 font-(family-name:--font-sora) text-4xl font-black leading-[1.02] text-white sm:text-5xl lg:text-6xl">
                One source. <span className="text-orange">Every channel.</span>
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-white/90 sm:text-xl">
                {brand.appName} helps teams turn source material into channel-ready posts for LinkedIn, Facebook Pages,
                Instagram Professional, and YouTube. Brand rules, media specifications, and human approvals verify every
                draft before anything is scheduled or published.
              </p>
              <Suspense fallback={<SignedOutActions />}>
                <HomeActions />
              </Suspense>
              <p className="mt-6 text-sm text-white/80">
                Legal and data handling:{" "}
                <Link href="/privacy" className="font-semibold text-white underline underline-offset-4 hover:text-[#f6b199]">
                  Privacy Policy
                </Link>{" "}
                &middot;{" "}
                <Link href="/terms" className="font-semibold text-white underline underline-offset-4 hover:text-[#f6b199]">
                  Terms of Service
                </Link>
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="supported-platforms" className="container py-12 lg:py-16">
          <div className="border border-line bg-white">
            <div className="bg-navy px-6 py-4 text-white">
              <h2 id="supported-platforms" className="font-heading text-xl font-extrabold">
                Supported platforms
              </h2>
            </div>
            <div className="grid gap-px bg-line sm:grid-cols-2">
              {PLATFORMS.map((platform) => (
                <div key={platform.name} className="bg-white p-6">
                  <h3 className="font-heading text-lg font-bold text-navy">{platform.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-soft">{platform.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="platform-capabilities" className="container pb-16">
          <div className="border border-line bg-white">
            <div className="bg-navy px-6 py-4 text-white">
              <h2 id="platform-capabilities" className="font-heading text-xl font-extrabold">
                How {brand.appName} works
              </h2>
            </div>
            <div className="grid gap-px bg-line lg:grid-cols-3">
              {CAPABILITIES.map((item) => (
                <div key={item.heading} className="bg-white p-6">
                  <h3 className="font-heading text-base font-bold text-navy">{item.heading}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-soft">{item.detail}</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line bg-[#fafbfd] px-6 py-4 text-sm text-soft">
              <p className="m-0">
                Operated by <strong className="font-semibold text-navy">{brand.companyLegalName}</strong>. Every post and
                reply requires explicit human approval before publishing.
              </p>
              <div className="flex flex-wrap gap-4 font-semibold">
                <Link href="/privacy" className="text-brand-ocean-blue underline-offset-2 hover:underline">
                  Privacy Policy
                </Link>
                <Link href="/terms" className="text-brand-ocean-blue underline-offset-2 hover:underline">
                  Terms of Service
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
