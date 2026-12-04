import { SiteNavbar } from "@/components/SiteNavbar";

const TITLE = (
  <>
    One source. <span className="text-[#C83803]">Every channel.</span>
  </>
);

const SUMMARY =
  "Geek-Social-v2 turns a page, a piece of writing or a video into a long-form article, a LinkedIn post, a LinkedIn carousel and a " +
  "video script, or Shorts cut from your video. Agents write each piece; code checks every limit, quote and link before a draft " +
  "reaches your planner.";

/**
 * Sign in and sign up, as the hero's buttons: the style guide's primary button, and an outlined one beside it. They are plain links,
 * not <Link>: each is a route that sends the browser on to GeekOAuth, which a prefetch cannot follow.
 */
function WayIn() {
  return (
    <div className="flex flex-wrap gap-3 pt-6">
      <a href="/api/auth/login" className="btn btn-primary">
        Sign in
      </a>
      <a href="/api/auth/register" className="btn border border-white/40 text-white hover:bg-white/10">
        Create an account
      </a>
    </div>
  );
}

/**
 * The public front door, the site's marketing space, drawn to the Geek @ Your Spot style guide: the white navbar, a navy hero filling
 * the screen with a Sora heading and Figtree text, and the navy footer. The hero is written twice, a phone block and a desktop block,
 * as the guide's sections are. The app's pages are behind sign-in (lib/site-areas.ts) and behind the navbar's Dashboard item; this is
 * not.
 */
export default function Home() {
  return (
    <div className="flex flex-1 flex-col font-(family-name:--font-figtree)">
      <SiteNavbar
        end={
          <a href="/api/auth/login" className="btn btn-primary">
            Sign in
          </a>
        }
      />
      <main className="flex-1">
        <section className="min-h-screen bg-[#0B162A] lg:hidden">
          <div className="container grid min-h-screen grid-cols-1 place-items-center">
            <div className="col-span-full">
              <h1 className="font-(family-name:--font-sora) text-[9vw] font-black leading-[0.95] text-white shadow-text sm:text-6xl md:text-7xl">{TITLE}</h1>
              <p className="pt-3 text-xl text-white shadow-text">{SUMMARY}</p>
              <WayIn />
            </div>
          </div>
        </section>

        <section className="hidden min-h-screen bg-[#0B162A] lg:block">
          <div className="container grid min-h-screen grid-cols-12 place-items-center gap-x-4">
            <div className="col-span-7">
              <h1 className="font-(family-name:--font-sora) text-[4rem] font-black leading-[0.95] text-white shadow-text">{TITLE}</h1>
              <p className="pt-3 text-2xl text-white shadow-text">{SUMMARY}</p>
              <WayIn />
            </div>
            <div className="col-span-5" />
          </div>
        </section>
      </main>
      <footer className="bg-[#0B162A] text-white">
        <div className="container border-t border-white/5 py-4 text-xs">&copy; Geek @ Your Spot LLC</div>
      </footer>
    </div>
  );
}
