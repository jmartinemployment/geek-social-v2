# Jeff's workflow, ready to test (planned 7 Dec 2026)

## Context
Jeff's workflow:
1. A long page on his site (pillar, blog post, tool page) inside a Content Creator project feeds the multi-agent team's
   specialists.
2. They write the short form.
3. **Jeff only approves.**
4. A schedule sends it at its times.

The multi-agent team and timed sending exist (timed sending is live since 7 Dec; see `open-work.md`, section 3). The screens
in between were drawn and approved but never built, so nothing can be tested yet. This plan builds them, then the real test.

The spec is Jeff's approved drawings in `docs/design-references/geek-social-v2-proposed/` (local, gitignored). These were
drawn but never built:
- `9-project`: Projects
- `8-approvals`: Approvals
- `3-schedule`: Plan the schedule

Each step below can be tested on its own. The last step is the real test with Jeff.

### Decided (7 Dec 2026)
- **Names on screens:**
  - **Projects** for the section.
  - project, batch, piece and post. Never "run", which stays in the code and GeekAPI.
  - The ad pieces are **Ads**.
- **The Ad specialist** (Jeff: the name "clearly defines the agent's speciality") is today's graphic specialist
  (`graphic_agent`), renamed for what it does. It already writes each Ad's picture words and its Meta and Google ad words.
  No new agent.
- **Every batch belongs to a project**, text and video included.
- **After approval, a piece takes the next free daily time at each of its places.** That's the drawing's Days and times:
  one post a day at each place at its hour, US Eastern, holidays skipped. Hours, time zone and holidays are data Jeff edits
  in the app, never code.
- **An Ad is a post, not paid** (Jeff, 7 Dec 2026: "I haven't and wont be paying for ads"). An Ad is an organic post on
  LinkedIn, Facebook and Instagram. Paid ads stay, under their own name: **Ads (Paid)** (Meta ads and Google ads, their ad
  words and sizes, their CTA and Copy). The paid-ad parts of the drawings were Claude's, not Jeff's samples.
- **Geek-Social-v2 and Content Creator are identical: two ways to do the same thing** (Jeff, 8 Dec 2026). The GeekAPI methods are
  interchangeable between them: data missing in one is missing in the other, and whatever can be edited in one can be edited in the
  other. So the brief is edited in Geek-Social-v2 too (drawing `9-project` already draws its fields as editable, "Saved with the
  project, so it opens in Content Creator too"), through the same GeekAPI route Content Creator saves it with. Geek-Social-v2 never
  opens or links to the Content Creator application; its last links to it were removed on 8 Dec (`78269e6`).
- **Later, not in this build:**
  - The Prize/News/Problem rotation. The drawings mark its Goal, its news source and how much the agent makes ahead as
    "Not decided yet".
  - Long-form video scripts, and text-to-video (a service to choose).

### Step 1. The Ad specialist (rename)
**Done 7 Dec, pushed:** GeekBackend `be8784ce`, Geek-Social-v2 `fb62c0b`. Followed by "Ads are posts; paid ones are Ads (Paid)"
(`d7f1ada`, not pushed): an Ad is a post Jeff does not pay for; Meta ads and Google ads sit under **Ads (Paid)**.

- **GeekAPI:**
  - `ChannelQaJudge.cs:84-92` `AgentGraphic` → `AgentAd = "ad_agent"`; `RepurposeSpecialists.cs:73-83,90,290-300`
    `Graphic` → `Ad`.
  - `GraphicSpec` (`:177-230`) is renamed `AdSpec`, with the same instructions.
  - The orchestrator's names and phase wording (`RepurposeOrchestrator.cs:143-154,195-213,274-281,314-339`).
  - The stored piece type stays `graphic`, so no migration.
- **Screens:**
  - `lib/words.ts`: the kind's words become Ad and Ads, and the agent's words become the Ad specialist. Both `ad_agent` and
    the old `graphic_agent` read the same, so earlier batches' logs still read.
  - `KIND_HELP` and the sentence "There is no Ad type…" in `components/run/RunScreen.tsx` are rewritten: an Ad goes to Meta
    ads and Google ads as a paid ad, and to LinkedIn, Facebook or Instagram as a post.
  - "Ad 1 of 4", "4 ads".
- **Tests:** `ChannelQaJudgeTests`, `RepurposeWorkerTests`, `RepurposeOrchestratorTests`, `RepurposingVideoRunTests`
  (scripted agent names); the frontend `words.test.ts`, `RunScreen.test.tsx` and `run-pieces.test.ts`.

### Step 2. Who sees your projects comes from GeekOAuth
**Done 7 Dec, pushed:** GeekOAuth `a75471c`, GeekBackend `c107d3ad`, Geek-Social-v2 `c98583f`, Content Creator `7a6a5c1`. Jeff is
admin and holds operator, and sees his projects. **Left:** delete the sealed Railway setting `REPURPOSING_RAG_OWNER_USER_ID`, which
nothing reads now, once Jeff says (it restarts GeekAPI for about two minutes).

Found 7 Dec: Jeff, signed in, saw no projects. GeekAPI shows them only to the account named in the sealed Railway setting
`REPURPOSING_RAG_OWNER_USER_ID`, which nobody can read back, so nobody could say which account that is. Jeff: "use
Geek-OAuth and get rid of this hard-coded bullshit". It is the same rule as `open-work.md` section 1.
- **GeekOAuth:**
  - A role **operator**, a row in `asp_net_roles`. Whoever holds it sees the Content Creator projects and long pages in
    Geek-Social-v2, and the clients with no owner in Content Creator. Roles already reach the token
    (`AuthorizationController.cs:89`, with the `roles` scope).
  - **Admin screen** (`/Admin/Users`): every account, with its email and name, and its roles as tick
    boxes. Only an **admin** can open it. This is where Jeff sees his accounts and picks the one he uses.
  - **The first admin:** one command run once on Railway, `grant-role <email> admin`, which refuses an email with no
    account. No setting.
  - The `geek-social-v2` and `geek-content-creator-v2` clients get the `roles` scope (`OidcPublicClientSeeds.cs:49,94`).
- **GeekAPI:**
  - Requests read the person's `role` claim instead of the setting: the workspace's `ragAccess`, the project routes,
    starting a batch, and Content Creator's viewer (`GccSight`; an operator's viewer names themselves as operator, so
    GeekRepository's query is unchanged).
  - The background worker and the demo copy have no token. They read a new `operator` mark on the workspace (migration),
    which every workspace read sets from the token's role, the way the demo mark is set today (`MarkDemoAsync`).
  - The demo copy takes the operator's workspace (the one marked most recently, if several).
  - After the deploy, the Railway setting is deleted.
- **Geek-Social-v2** (`lib/env.ts:84`) **and Content Creator** (`content-creator-v2/src/lib/config.ts:49`) ask for the
  `roles` scope. Geek-Social-v2's header also says **Signed in as <email>** beside Sign out.
- **Jeff, once:** give **operator** to his account on the admin screen, then sign out and in, so the new token carries it.

### Step 2a. Fix the Media Library
**Built 7 Dec, not pushed:** Phases A, B, D and E. **Left:** Phase C (deploying the media server), which needs Jeff first; then the
window opened by hand on the real folder, after "push".
- Phase A, Chrome's library: Geek-Social-v2 `aaa946c`, the shared saved list `58c6a90`.
- Phase B, the media server answers Chrome: `c2a3f52`.
- Phase D, logos: GeekBackend `962ef889`, `da69d15c`; Geek-Social-v2 `5276e7d`, `9502e0e`.
- Phase E, each account's rules: GeekBackend `90ac012b` (rules), `41184ae6` (drafts keep what an Ad is made of), `c2cea2e3` (Ads drawn
  for their account when scheduled); Geek-Social-v2 `f32c5ca` (Accounts page), `18be6fc` (each account's logo files and
  `library.write`), `e134386` (the window's start and its "Can't reach" page).
- The window was rebuilt with all of it and installed in `/Applications/Geek-Social-v2.app` (7 Dec).

#### Context
- **The Media Library worked only inside the Geek-Social-v2 window, and Jeff used the site in Google Chrome.** The window
  (Electron) loads the live site and adds `window.geekSocialApp` (`lib/browser/use-app.ts`, `lib/browser/app-bridge.ts:105-123`,
  `electron/src/main/settings.ts:4`). Chrome has no such bridge, so every library screen there was a notice and the library was never
  set up: GeekAPI has never had a location saved.
- **Electron is a must** (Jeff: "Electron is a must, to access file system"): the window stays the first way to use the library, with
  lasting access to the folder and no permission prompts. Chrome gets the same library through its own folder access, so either
  works on the same folder.
- **The media server was never deployed** (`geek-media.geekatyourspot.com` does not resolve; GeekAPI's three media settings are
  unset): every media route answers 503, no upload or save works, and a batch with Ads or carousels fails at the planner step after
  the Image Generator has been paid. It also sends no CORS headers and refuses the browser's preflight
  (`geek-social-vps/media/server.js:133,138`).
- **Logos** (Jeff, 7 Dec): white and black, SVG preferred, also JPEG and PNG; "different sizes and formats are required depending on
  Account"; "An Ad for Google Business is different than the same Ad for Meta"; the rules make "the correct sized Ads when its
  posted". Today one logo is in code for one site (`SocialGraphicRenderer.cs:137-142`), other projects get an Image Generator
  wordmark (`RunGraphics.cs:126-143`), and every social place gets one 1080 square (`SocialGraphicRenderer.cs:55-61`).
- **Outcome:** in the window or in Chrome, Jeff chooses the library folder once; it lists files, sends files to the media server,
  saves what AI makes, and holds his white and black logos (and each account's sizes of them); each Ad carries the right logo and is
  drawn to each account's rules when it is posted.

Phases run in order. Each is committed on `main` with its tests passing; nothing is pushed until Jeff says "push".

#### How the window gets changes
- It loads the live site (`WEBSITE`), so every screen in Steps 3 to 8 arrives with the Vercel deploy and a reload.
- Its start page becomes the site's welcome route, `/welcome` (was `/post`), which decides where a signed-in person lands: the
  dashboard now (`app/welcome/route.ts`), Projects once Step 3 is built. The site's `/` is the public front page with Sign in, so it is
  not the start. Steps 3 to 8 never need a rebuild.
- **The only rebuild in the whole plan** is when its bridge (`app-bridge.ts`, `electron/src/`) changes for the logos: Phase D's
  Logos folder and SVG endings and Phase E's `library.write` are built together, and the window is rebuilt and reinstalled once,
  when Phase E lands. Until then the Logos panel works in Chrome, and the window says to update it.
- A page that fails to load later shows a small local page, "Can't reach Geek-Social-v2: check the connection, then Reload", instead
  of a blank window (`did-fail-load`; today only the first load shows a dialog, `main.ts:169-175`).
- After each rebuild, the app is installed in `/Applications` (today only the build in `electron/out/` exists).

#### One record of what was saved, in the library itself
The list of files already saved (mediaId → name) moves into the library folder as a hidden file, `.geek-social-v2/saved.json`, so
the window and Chrome share it and neither saves a file twice as "name (2)". Electron's list in its own settings
(`electron/src/main/library.ts:63-72`) moves there; nothing has been saved yet, so nothing is carried over. Names starting with "."
are never listed. Written whole to a temporary name and renamed over, one change at a time, as Electron writes its settings now.

#### Phase A. The library works in Chrome too (the media server is not needed for this part)
New `lib/browser/chrome-library.ts`: the same `GeekSocialApp` the window gives, on Chrome's folder access (File System Access), with
the same answers and words as `electron/src/main/library.ts`.
- **Choose a folder:** `showDirectoryPicker({ mode: "readwrite" })`. The folder handle is kept in IndexedDB, the one thing kept there
  (`test/source-rules.test.ts:47-49` gets one named exception for this module). GeekAPI gets the folder's name as the location and
  `chrome-<random id>` as the drive id; it accepts any non-empty value (`MediaLibraryRecords.cs:107-119`), so GeekAPI is unchanged.
- **Three states on first load, said plainly:** "No folder chosen yet" (Choose a folder); "Your folder is remembered: click to unlock
  it" (Chrome drops the permission when it restarts and needs a click to give it back: **Unlock** calls `requestPermission`); "Here".
  A folder that is gone (`NotFoundError`) says so, as Electron says for a drive that is out.
- **List:** video, Images, Documents, Ads (and Logos, Phase D) at any depth, skipping names starting with "."; types from the ending
  as `electron/src/main/chosen-file.ts:14-26`; id = SHA-256 of relative path, size and modified time, first 32 hex; newest first.
- **Send a file:** taken under a new id with Electron's checks (type, name, `MAX_BYTES` in `lib/upload/ticket.ts:25`). One `POST` of
  the File to the ticket's `uploadUrl` (must equal `MEDIA_UPLOAD`) with `Authorization: Bearer` and its `Content-Type`, through
  XMLHttpRequest so progress shows (sending %, then confirming); 201 `{ mediaId, bytes }` matching the ticket is stored, anything else
  says the server's words (`media-upload.ts:164-191`). Cancel aborts. The screen is kept awake while sending.
- **Save what AI made:** checks the shared saved list; fetched from `fetchUrl` (`redirect: "error"`, type and length checked as
  `media-fetch.ts`), written under `.geek-social-v2-saving-<id>`, then given its own name, "name (2)" when taken, never over another
  file; the temporary file is removed on failure. Name rules as Electron's `savedName`.
- **Media Server page's file choice:** `showOpenFilePicker` with Electron's endings.
- **Changes:** heard on window focus and with a **Refresh** button on the library screens. Chrome's `FileSystemObserver` is
  experimental, so it is not relied on. No timers.
- **`use-app.ts`:** the window's bridge first; otherwise Chrome's folder access → `{ kind: "app", app: chromeLibrary }`; other
  browsers say "Open this in the Geek-Social-v2 app or Google Chrome to use the Media Library."
- **Screens** work as they are. A Chrome location shows "Folder: <name>, chosen in Chrome" instead of a path and drive.
  `LibrarySaver` also listens to `onChange`, as its comment says.

#### Phase B. The media server accepts Chrome
`geek-social-vps/media/server.js` `route()`: answer `OPTIONS` and send `Access-Control-Allow-Origin` for the site's address only
(`https://geek-social.geekatyourspot.com`, and `http://localhost:3008` in development; one setting, a service address) on `/upload`
(POST, `Authorization`, `Content-Type`) and `/m/*` (GET, HEAD), on refusals too. A refused upload answers its reason before closing
(`upload.js:152` closes first, which Chrome shows as a network error). The window is unaffected (it sends from Node). Tests:
`geek-social-vps/media` `npm test`.

#### Phase C. Deploy the media server (`plans/open-work.md` section 4, steps 1 to 4; `geek-social-vps/DEPLOY.md`)
- **Jeff first:** confirms no other copies of the old keys exist, that `gh auth status` can set secrets on `geek-social-v2`,
  `railway whoami` works and `ssh root@2.24.101.90` works; and adds the Namecheap A record **`geek-media` → 2.24.101.90**.
- **Then Claude, every value by stdin:** the signing pair and two keys (GitHub secrets; Railway `GEEK_SOCIAL_MEDIA_URL`,
  `GEEK_SOCIAL_MEDIA_API_KEY`, `GEEK_API_MEDIA_SIGNING_KEY`, `GEEK_API_KEY_GEEK_SOCIAL_MEDIA`, and `geek-social-media` in
  `GEEK_API_CALLERS`, which GeekAPI requires today); the VPS folder, clone, `.env` with Phase B's site address,
  `docker compose up -d --build`; the Caddy `geek-media` block; `~/media-keys` deleted; DEPLOY.md fixed (`media` → `geek-media` at
  :101, steps 1 to 3 rewritten).
- **Done when** `https://geek-media.geekatyourspot.com/health` is `{"ok":true}` and GeekAPI stays 200 for 10 minutes with no "half set
  up" in its log.

#### Phase D. Logos in the library
- **Folder:** Logos joins the library's folders in both runtimes (`app-bridge.ts:75`, `electron/src/shared/desktop.ts:62`,
  `LibraryView.tsx:19`, the settings Folders list).
- **SVG** joins the upload types (`lib/upload/ticket.ts:13`, Electron's endings, GeekAPI `MediaUploadToken.cs:49`, media server
  `token.js:25`, with their tests). GeekAPI checks an SVG holds no script, embedded page, entities or outside references.
- **Logos panel** in Media Library settings: **White** and **Black** rows, each with its file and **Choose from your library** (lists
  Logos). The choice goes to the media server the existing way (`LibraryView.send`), and GeekAPI keeps only which stored file is the
  white logo and which the black (GeekRepository table, migration). A chosen logo counts as in use, so the staged-file clean-up never
  removes it.
- **Ads** carry the white logo (they are navy), read with `VpsMediaClient.FetchAsync`: SVG drawn as SVG; AVIF turned into PNG with
  Magick.NET (tested 7 Dec: the drawing library cannot read AVIF); WebP, PNG, JPEG as they are. `LogoOf` and the made wordmarks go. A
  batch with Ads is refused at its start until a white logo is chosen.

#### Phase E. Each account's rules (the window's one rebuild, with Phase D's bridge changes)
- **Rules as data:** for each kind of account (LinkedIn Page, Facebook Page, Instagram, YouTube; Google Business later): the Ad's size
  and shape, format and logo colour; and the logo's own size and format. A GeekRepository table, filled once in its migration from
  each network's published sizes, shown and edited on the Accounts page. Replaces `SocialGraphicSize.For` for posts. Ads (Paid) are
  copied out, never posted, and keep their sizes at the planner.
- **Each account's logo files:** the page makes them, the same code in the window and in Chrome (both are Chromium): it reads the SVG,
  sets its `width` and `height` from its `viewBox` when they are missing (a viewBox-only SVG otherwise draws at the wrong size), draws
  it on an offscreen canvas at each rule's size, and encodes PNG or JPEG. Saving uses one new bridge method both runtimes implement,
  `library.write(location, { folder: "Logos", name, bytes, contentType })` (Electron with Node `fs`, Chrome with the folder handle),
  with the save's rules: never over another file. Named for account, colour and size; the Logos panel shows which are there and which
  are missing.
- **The draft keeps what the Ad is made of:** its words, shape, link and its picture (today the picture is thrown away after drawing,
  `RunGraphics.cs:60-119`); the picture is kept as a stored file the draft refers to.
- **Drawn when posted, before the transaction:** scheduling (one post, Step 6's bulk "Schedule N posts", or Send now) first draws and
  stages every Ad file it needs from each account's rules; only then does one GeekRepository transaction insert the posts, fast SQL
  only. A refused press leaves staged files that nothing uses, which the existing staged-file clean-up removes. An account with no rule
  refuses before anything is drawn, naming the rule. Publishers stay as they are: they send the post's file, and the planner shows it.

#### Not in this plan
- Google Business as a place: Google must approve Business Profile API access first.
- Setting each account's profile picture from the logo files: not decided.

#### Verification
- **Unit:** Geek-Social-v2 `npm test` (`chrome-library` on a fake folder; `LocationPanel`, `LibraryView`, `LibrarySaver`, the Logos
  panel with a fake app; the SVG sizing), Electron `npm test` (the shared saved list, `library.write`, start page, fallback page),
  media server `npm test`, GeekBackend tests (SVG check, logo choice, AVIF, rules, drawing before the transaction).
- **Playwright in Chromium:** a harness that signs in through the mock GeekOAuth (`test/mock-idp.ts`) against a small mock GeekAPI and
  mock media server (with its CORS), and stands Chrome's folder picker in with a real Chrome private folder (OPFS) seeded with files:
  choose the folder, the three states, list, send a file with progress, save an unsaved file, choose the white and black logos, make
  each account's logo files.
- **The window:** rebuilt, installed in `/Applications`, opened; the same steps by hand on the real folder, including one file saved in
  Chrome and then seen as saved in the window.
- **Live, after "push":** Jeff chooses the folder once. After Phase C, Claude checks the media server's `/health`, and in GeekAPI's
  log the location saved, an upload ticket, an upload and a save.

### Step 2b. A page's address comes from the newest crawl of the site
**Built 7 Dec, not pushed:** the newest crawl (GeekBackend `dd9e40a8`, Geek-Social-v2 `a2cff9a`): a page is looked for in the newest
finished crawl of the project's site, and the refusal says when that crawl was made and "write the pieces again". **Left:** the
scheduled re-crawl. No screen offers it for your own site: Geek-Crawler's Schedules panel lists Partner, Competitors and Local only
(`Geek-Crawler/src/app/crawl/types.ts:94`), and Content Creator has none. Recommended: add "Your own site" to that panel's list, and Jeff
makes one weekly schedule with the same address the project's site crawl used. Waiting on Jeff's choice. The duplicated list is
still open.
Found 7 Dec: every project refused its pages ("The crawl of your site holds no one page that is …"). Each project is tied to the
crawl of its site made when the project was made (`ProjectSiteRunId`); GeekAPI looks only there
(`GccPublishedAddresses.OfAsync`, via `ContentPageAddress`), and that crawl holds about 300 to 350 pages while the site has 557
today, without the use-case pages (Ad Spend Optimization, published 20 Aug). Jeff: crawling again by hand "makes no sense".
- **GeekAPI** finds a page's address in the newest complete crawl of the project's site (`project-site` type, same seed), not the
  one tied to the project; the tied one is used only when no newer one exists.
- **The site is re-crawled on a schedule** (GeekAPI's existing crawl schedules, `GeekCrawlerScheduleTimers`), so the newest crawl
  stays current with nobody starting it.
- **The refusal** says which crawl was read and when it was made, and the word "run" goes ("then write the pieces again").
- **Open:** Jeff saw the project or page list "showing duplicated". Which list, and what is doubled, is not known yet; a screenshot
  of it open settles it before this step is built.

**Also done 7 Dec, not pushed:** the Brief column has no **Edit in Content Creator** button (`1600428`).

### Step 2c. Start from a page of your site (Jeff, 8 Dec 2026)
Found 8 Dec: Jeff crawled his site and saw none of its pages on the Post page. The Post page lists only the project's Content Creator
pages; the crawl only supplied their addresses, so a crawl never added a page there. Agreed: the Post page lists the pages of the site
from its newest crawl, and a batch can start from any of them.
- **GeekAPI:** `GET api/geek-content-creator/rag-projects/{id}/site-pages`: the newest finished crawl of the project's site (`SiteCrawls`,
  whatever started it), its date, and each page it holds (https, 200, with a title): title, address, section (the first part of its
  path). The start takes `siteRunId` and `sitePageId` on a project batch: GeekAPI reads the page's text from the RAG library (as
  `OwnSiteArticles.ReadAsync` does), refuses a page not in that crawl, and keeps the text and title as the batch's source text and
  title, and the address as the link (`RunPieces.LinkUrl`). No migration: a project batch may carry source text (`ck_agent_runs_source`).
- **Worker:** a project batch with no Content Creator page and source text is written from that text; its short pieces link to the
  kept address.
- **Post page:** Start from gets **A page of your site**: the pages grouped by section, the crawl's date, and the chosen page's address.
  The Content Creator pages stay as **A page** (to be renamed in Step 3).
- **Tests:** GeekAPI (the list, the start's checks, the worker's text and link), the site (the choice and the request).

### Problem, Prize and News (being designed with Jeff, 8 Dec 2026; nothing built)
Short posts come in three kinds: **Problem**, **Prize** and **News**. Designed for multi-agent specialists, not from today's code
(Jeff: "do not base on what the code has today; we are adding Multi-Agentic specialists").
- **The tool is the unit.** A tool (a project's partner, such as Cometly, bir.ch, Triple Whale) solves many problems and offers many
  prizes, or rewards. News counts when it relates to one of a tool's problems or prizes.
- **Specialists do the research Jeff did by hand.** A Problem specialist and a Prize specialist read each partner's crawled site and
  Jeff's tool page for it, and find the tool's problems and prizes, each with its evidence or proof. A News specialist finds news
  (Geek-News-Aggregator's verified articles) tied to one of them. Each writes its own kind of post. Jeff, 8 Dec: "it took me forever
  to research and enter all this information."
- **Every problem pairs with a prize, or it is dropped** (Jeff, 8 Dec: "every problem should have a solution or Prize otherwise it
  should be dropped"). A problem the tool offers no prize for is not posted.
- **Sources, as read on 8 Dec:** Jeff's tool page states the prizes better (with a cited figure); the partner's own site states the
  problems more clearly but for its own audience (Cometly's speaks to SaaS and B2B marketers). Only Cometly's home page was read,
  so whether its figures are backed elsewhere on its site is not known. The specialists read a partner's whole site, not one page,
  say it Jeff's way for his audience, and post no figure they cannot trace to its source.
- **Tried by hand on Cometly, 8 Dec** (81 of cometly.com's 4,600+ pages: every product, solution, industry, customer-story and
  comparison page; the rest, mostly blog posts, not opened. Jeff is crawling it the same day, but a crawl stops at 2,500 pages a
  site (Geek-Crawler-v2 `MAX_PAGES_PER_SITE`), taking product and customer pages first, then other pages, then editorial ones
  (blog addresses with how-to or what-is- in them, held to 20% of the crawl), so about 2,100 of Cometly's pages will not be in it.
  A specialist's search returns 6 passages (`RagLibraryTools.PassagesPerSearch`), so it sees what it asks for, not the whole crawl): 23 problems and about 25 prizes found. 21 problems pair with a prize; 2 are dropped by the rule
  (Google Ads budget control, "isn't supported yet"; SSO, "on our roadmap"). No performance figure on those pages has its metric,
  period and baseline defined: the ClickFunnels and Trainual stories carry no figure at all, and "+40%" is worded two different ways.
  Jeff's Cometly tool page cites Cometly for "15-30% more conversions" and states "up to a third" of conversions hidden: neither
  is on any of the 81 pages; they may be in the blog posts not read.
- **The test, once Cometly's crawl is indexed (Jeff, 8 Dec: "lets see what the specialist would return based on what we do want
  it to do").** Draft of the Problem and Prize specialist's job, for Jeff to confirm before it runs:
  1. Input: one tool (Cometly, a partner of the project), its indexed crawl, and Jeff's own tool page for it in his site's crawl.
  2. Search both the way the batch's specialists do (6 passages a search), as many searches as it takes: what goes wrong without the
     tool, what customers get, the customer stories, pricing, integrations.
  3. Problems: each in a plain sentence, who has it, and a quote with its page, checked against the page.
  4. Prizes: each with its proof, and a quote with its page, checked the same way.
  5. Pair each problem with the prize or prizes that solve it. A problem with no prize is dropped, and listed as dropped with why.
  6. Figures: each traced to a page in the crawl that says what was measured, over what period and against what; otherwise marked
     "not backed in the crawl" and never used in a post.
  7. Each kept problem and prize also said Jeff's way, for South Florida small businesses.
  Running it needs the index searched with the library's key, which is sealed on Railway; from here that means the RAG server
  (2.24.101.90) over SSH, only with Jeff's yes.
- **The test, run 8 Dec on the indexed crawls** (Cometly `462c7066`, 2,495 pages, 92,371 passages; Jeff's site `ac26b01a`): 31
  searches, 6 passages each, run on the RAG server; every quote checked by code against the passages. Found: 11 problems and 15
  prizes. 9 problems pair with a prize; 2 dropped (one person across devices; phone and in-store sales: no Cometly passage says
  Cometly does either). 3 prizes answer no problem (setup speed, AI assistants, enterprise service). 83% of the passages retrieved
  were blog posts: the problems come from posts that rarely name Cometly, the prizes from Cometly's own marketing. No figure is
  backed by measured data: "15-30% more" is a Cometly blog post's expectation for website conversions only (another post says
  20-30%); "up to a third" has no Cometly passage, and Jeff's own blog credits 30% to Triple Whale; ClickFunnels 31%, Trainual 40%
  and 9.3/10 have no period or baseline; two posts give $99 and $149 a month. Cometly calls itself "purpose-built for B2B SaaS".
  Jeff's Cometly page applies 15-30% to phone calls and offline sales, which nothing in Cometly's crawl supports.
- **Still open:** whether the problems and prizes found are kept as a list Jeff approves once and later batches draw from, or found
  fresh each batch; how posts rotate among the three kinds; what a News post links to.

### The sidebar's menu (reference from Jeff, 9 Dec 2026)
Jeff saved `plans/screenshots/2026-12-09T06-12-blotato-sidebar-menu.png` "as a reference of the menu options in the sidebar
should contain". It shows Blotato's Developer Platform (my.blotato.com, in a YouTube tutorial): under PLATFORM, Overview,
Calendar, Analytics, Posts, Logs, Videos, Inbox, DM automations, Accounts, Tools and Settings, with "Switch to Content Studio" above
them. Its open page, Logs, is a table of actions (status, activity, context, endpoint, time) filtered by kind (Posts, Videos,
Media, Accounts, DM), by state (Processing, Failed, Success), by platform and by account. Today's sidebar is Projects, Planner,
Media Library, Media Server, CTA library and Accounts. Which of Blotato's items the sidebar takes is for Jeff to decide.

### Step 3. Projects (`9-project`)
Replaces the Post screen, whose new state leaves Pieces as an empty half-screen.
- **Addresses:** `/projects/<projectId>` opens on the project's latest batch; `?batch=<id>` opens another. `/post` goes with
  **no redirect**, as Jeff chose for `/runs` on 7 Dec, since the app's areas aren't indexed. The proxy matcher,
  `lib/site-areas.ts`, the welcome route, and the planner and Media Server links move to `/projects`. The window starts at
  `/welcome`, so it follows with no rebuild.
- **Project column:**
  - The project picker, with the site. It replaces Earlier posts.
  - **What this project has made**: its batches (runs where `ragProjectId` = the project), newest first, each with its
    date, what it made, what it started from and its state.
  - **Long pages**: `ragPages` (name, type, date, address). Picking one sets Start from: A page.
  - Start from, Page, Short pieces link to, and Research: today's controls.
- **Brief column:** `BriefPane` read-only, then `ChoicesForm`, filled in from the last batch.
- **Pieces and What goes out:** the chosen batch, through today's `PiecesColumn`, `OpenPiece`, `OutColumn` and the
  batch's log.
- **Footer:** CTA, Copy the ads, Write the pieces, and **Plan the schedule** once step 6 is built. No link to Content Creator: this
  app does that work itself through the same GeekAPI methods (Decided, 8 Dec).
- Only a project with no batch shows "Nothing written yet", in a short box.
- **Reuse:** split `components/run/RunScreen.tsx` (1,575 lines) into `components/project/*`, keeping its parts. The reads
  are today's `renderApi` calls (`app/(app)/post/page.tsx`, `post/[id]/page.tsx`).
- **Words:** every visible "run" is reworded.
- **Tests:** `RunScreen.test.tsx` is rewritten as `ProjectScreen.test.tsx`; the e2e smoke test and the sidebar test move to
  `/projects`.

### Step 4. Every batch belongs to a project
- **GeekAPI:** text and video batches take a `ragProjectId` too. The start request (`lib/geekapi/runs/types.ts:207-209`
  and its GeekAPI model) and GeekRepository's `agent_runs` source check need a migration that lets `rag_project_id` sit
  with `source_type` text or video.
- **Screen:** Start from Text or A video is offered inside the chosen project. Those batches show in What this project has
  made.
- **Batches made before this, with no project:** first count them, through GeekAPI. Jeff then assigns each one to a project,
  once, from a short list on the screen. None is hidden, and none is given a made-up "Unassigned" project.
  Failed batches with no drafts are left out of that list (Step 2a review, 7 Dec).

### Step 5. Approvals (`8-approvals`)
**Changed 8 Dec (Jeff's project brief, hard requirement 2, and "we just hadn't gotten to the Calendar yet"):** approving happens
in the Planner calendar. A draft shows on the calendar, and clicking it opens a modal where Jeff approves it. Nothing is published
without his approval. The calendar is drawn when the screen walk reaches it; until then the separate `/approvals` page below is not
built.
- **Data:**
  - Migration on `content_creator.agent_run_drafts`: `review_state` (`waiting`, `rewriting`, `approved`, `stopped`),
    `review_note`, `stopped_reason`, `reviewed_at`.
  - A batch's drafts land as `waiting`; earlier drafts read as `approved`.
  - Each Ad keeps its picture (the Image Generator's file, which has no words in it), so its words can be drawn again over
    it.
- **Stopped is set by the checks only, never by a button.**
  - Today a piece that still fails the judge after QA's one revision fails the whole batch
    (`RepurposeWorkflowProcessor.cs:234-238`). Instead, that piece lands `stopped` with the judge's reason (for example, a
    quote didn't match its source, with the source shown). The batch's other pieces land `waiting`.
  - Jeff's own "no" is **Remove**, which deletes the draft, as today.
- **Routes (GeekAPI → GeekRepository):**
  - **Approve:** a piece becomes `approved`.
  - **Suggest edits:** the piece's flow, step by step:
    1. Your note sets the piece `rewriting`.
    2. Its specialist rewrites that one piece, **once**, using its spec with your note as the revision instruction, as QA
       revision does in `RepurposeOrchestrator.QaAsync :237-298`.
    3. The judge checks it.
       - **Passes:** the draft is replaced and waits again, with `stopped_reason` cleared. The note it answered is kept
         in the piece's history, not left as the open note.
       - **Fails:** the piece is `stopped` with the judge's reason, and nothing loops. Jeff can send another note (one more
         rewrite) or Remove it.
    4. **An Ad:** a note rewrites its words, and they're drawn again over the kept picture, with no Image Generator call.
       A new picture only comes from **Make a new one**, as drawn in `9-project`.
  - **Updates arrive by push, never polling:** the rewrite runs in GeekAPI's background worker. When it ends, GeekAPI's
    existing `workflow-realtime` hub tells the browser through `/api/live`, and the screen reads that piece again (as live
    updates work today, `lib/live-protocol.ts`). Until then the piece shows "Rewriting…" and its buttons are off.
  - **A missed message never leaves it stuck:** the page reads every piece's state on load and on each SignalR reconnect. The worker
    gives a rewrite 90 seconds; one still rewriting after that is `stopped` with "The rewrite timed out", so a crashed worker never
    locks a draft.
- **Screen** (`/approvals`, in the sidebar):
  - **Waiting for you:** pieces, newest first, with their state.
  - **The open piece:** on each of its places, with its tabs.
  - **Your answer:** Approve, Suggest edits (with its note box), Schedule.
  - **How it was made:** the batch's steps for that piece's specialist.
- The planner lists only approved pieces for scheduling.

### Step 6. Plan the schedule (`3-schedule`)
- **Data, managed in the app** (GeekRepository tables through GeekAPI):
  - The workspace's time zone.
  - Each place's hour per weekday (LinkedIn 11:00, Facebook 12:00, Instagram 13:00 with 14:00 on Mondays, as drawn).
  - Holidays as rules: a fixed month and day each year (25 Dec, 1 Jan to start), plus any one-off date. They don't need
    re-entering each year.
    Floating holidays (Thanksgiving, Memorial Day, Labor Day) are entered as one-off dates each year.
- **Slots:**
  - From a date for N weeks, one per place per day at its hour, in the workspace's time zone, holidays skipped.
  - A slot is **free** only if no post of that workspace is already scheduled, being sent or sent at that place at that
    time. Back-to-back batches never double-book a slot.
  - A slot already past is skipped. Planning at 1:30 pm skips today's 11:00 LinkedIn time, and a Reel's slot must be at
    least 30 minutes ahead (its preparation lead).
  - Each free slot is filled with the next approved piece that goes to that place. A piece that goes to several places
    takes the next free slot at each one, so it usually goes out the same day at each place's hour, or on a later day
    where that place is already full. Step 7 checks this is what Jeff wants.
    **Decision for Jeff:** or wait for the first day all its places are free. Until he decides, the next free slot at each.
- **Only the places GeekAPI posts to get slots:** LinkedIn Page, Facebook Page and Instagram (YouTube for video). Ads for
  **Meta ads and Google ads are paid ads that GeekAPI never posts** (`PublishingVocabulary.cs:79`). They stay with **Copy
  the ads**, and Plan the schedule says so.
- **Bulk schedule route:** "Schedule N posts" creates every post in one GeekRepository transaction, all or nothing, and
  arms each timer (`PostsController.Schedule` and `IPublishSchedule.Watch` are reused per post).
  - Inside the transaction each slot is checked free again, so two presses at once can't both take it.
  - A slot taken since the screen was read refuses the whole press and says which slot.
  - The timers are armed (`IPublishSchedule.Watch`) only **after** the transaction commits, so a refused press leaves no
    timer for a post that was never saved.
  - The Ad files are drawn and staged **before** the transaction opens (Step 2a, Phase E), so it holds only fast SQL inserts.
- **Screen:**
  - The calendar of slots.
  - Days and times, editable.
  - The footer's Schedule N posts.
  - Reached from Approvals' Schedule, and from the project's footer.
- Nothing is scheduled until you press Schedule. Posts then go out at their times (live since 7 Dec).

### Step 7. The real test, with Jeff
Jeff walks it, and Claude reads GeekAPI's log at each point:
1. Open a project and pick a long page.
2. Tick Ads, going to LinkedIn, Facebook and Instagram.
3. Write the pieces.
4. Approve them (and Suggest edits on one).
5. Plan the schedule, then Schedule.
6. The posts go out at their times.

This also runs the timed-posts production checks (`open-work.md`, section 3).

### Step 8. Dashboard
The six blocks, led by **Projects**: each project with its brief summary and its long pages, with "Write short form" per
page. Then Approvals (waiting), Planner (going out next), Accounts, and Analytics (not built yet).

The Dashboard comes after the real test: it is polish, and the test starts by opening a project.

### Rules held throughout
- Postgres only through GeekAPI → GeekRepository → Supabase.
- No polling.
- No hard-coded lists.
- Commit on `main` per step, with tests passing. Push only on Jeff's "push".

### Verification per step
- **GeekBackend:** the unit suite.
- **Geek-Social-v2:** typecheck, lint and `npm test`.
- **Each new screen:** rendered with the demo account's data and put beside its drawing (laptop and phone).
- **After each push:** Railway and Vercel SUCCESS, migrations applied, one live look.
