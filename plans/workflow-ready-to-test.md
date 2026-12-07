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
- **Later, not in this build:**
  - The Prize/News/Problem rotation. The drawings mark its Goal, its news source and how much the agent makes ahead as
    "Not decided yet".
  - Long-form video scripts, and text-to-video (a service to choose).

### Step 1. The Ad specialist (rename)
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

### Step 3. Projects (`9-project`)
Replaces the Post screen, whose new state leaves Pieces as an empty half-screen.
- **Addresses:** `/projects/<projectId>` opens on the project's latest batch; `?batch=<id>` opens another. `/post` goes with
  **no redirect**, as Jeff chose for `/runs` on 7 Dec, since the app's areas aren't indexed. The proxy matcher,
  `lib/site-areas.ts`, the welcome route, the planner and Media Server links and the Electron start page move to
  `/projects`.
- **Project column:**
  - The project picker, with the site. It replaces Earlier posts.
  - **What this project has made**: its batches (runs where `ragProjectId` = the project), newest first, each with its
    date, what it made, what it started from and its state.
  - **Long pages**: `ragPages` (name, type, date, address). Picking one sets Start from: A page.
  - Start from, Page, Short pieces link to, and Research: today's controls.
- **Brief column:** `BriefPane` read-only, then `ChoicesForm`, filled in from the last batch.
- **Pieces and What goes out:** the chosen batch, through today's `PiecesColumn`, `OpenPiece`, `OutColumn` and the
  batch's log.
- **Footer:** CTA, Copy the ads, Open in Content Creator, Write the pieces, and **Plan the schedule** once step 6 is built.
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

### Step 5. Approvals (`8-approvals`)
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
- **Slots:**
  - From a date for N weeks, one per place per day at its hour, in the workspace's time zone, holidays skipped.
  - A slot is **free** only if no post of that workspace is already scheduled, being sent or sent at that place at that
    time. Back-to-back batches never double-book a slot.
  - A slot already past is skipped. Planning at 1:30 pm skips today's 11:00 LinkedIn time, and a Reel's slot must be at
    least 30 minutes ahead (its preparation lead).
  - Each free slot is filled with the next approved piece that goes to that place. A piece that goes to several places
    takes the next free slot at each one, so it usually goes out the same day at each place's hour, or on a later day
    where that place is already full. Step 7 checks this is what Jeff wants.
- **Only the places GeekAPI posts to get slots:** LinkedIn Page, Facebook Page and Instagram (YouTube for video). Ads for
  **Meta ads and Google ads are paid ads that GeekAPI never posts** (`PublishingVocabulary.cs:79`). They stay with **Copy
  the ads**, and Plan the schedule says so.
- **Bulk schedule route:** "Schedule N posts" creates every post in one GeekRepository transaction, all or nothing, and
  arms each timer (`PostsController.Schedule` and `IPublishSchedule.Watch` are reused per post).
  - Inside the transaction each slot is checked free again, so two presses at once can't both take it.
  - A slot taken since the screen was read refuses the whole press and says which slot.
  - The timers are armed (`IPublishSchedule.Watch`) only **after** the transaction commits, so a refused press leaves no
    timer for a post that was never saved.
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
