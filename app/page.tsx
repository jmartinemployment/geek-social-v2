import Image from "next/image";
import Link from "next/link";
import { buttonClass } from "@/components/ui";

/** The public front door: what this is, and the way in. The app's own pages are behind sign-in (lib/site-areas.ts); this is not. */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-brand-maastricht-blue text-white">
      <header className="bg-white">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center px-4">
          <Image src="/GeekAtYourSpot.svg" alt="Geek @ Your Spot logo" width={116} height={48} priority />
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16">
        <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">
          One source. <span className="text-[#c83803]">Every channel.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-brand-frost-aqua">
          Geek-Social-v2 turns a page, a piece of writing or a video into a long-form article, a LinkedIn post, a LinkedIn carousel
          and a video script, or Shorts cut from your video. Agents write each piece; code checks every limit, quote and link before a
          draft reaches your planner.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/api/auth/login" className={buttonClass.primary}>
            Sign in
          </Link>
          <Link href="/api/auth/register" className="inline-flex items-center rounded-md border border-white/40 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">
            Create an account
          </Link>
        </div>
      </div>
      <footer className="border-t border-white/10 py-6 text-xs text-brand-frost-aqua">
        <div className="mx-auto w-full max-w-6xl px-4">&copy; Geek @ Your Spot LLC</div>
      </footer>
    </main>
  );
}
