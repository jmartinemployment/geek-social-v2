# Redesign: the demo's data, and posts sent at their time

## Context
The redesign demo (https://claude.ai/artifact/NfYmZ4KQRkiJmXX8MWBdi8; its source was written in Claude's session
scratchpad as `geek-social-redesign.html`) shows made-up Juniper Ledger data, with a Planner whose posts go out at their
times. On 7 Dec 2026 Jeff made two calls:
- **The demo keeps its sample data.** His real data isn't complete yet.
- **Posts go out at their time again.** His research found that most social media management tools send scheduled posts
  automatically. This reverses the 6 Dec decision that a person releases each post by hand.

## 1. The demo's data
- No change now. Nothing is fetched from the app or GeekAPI.
- Once Jeff says his real data is complete, take one snapshot through the app, never the database (Postgres only
  through GeekAPI → GeekRepository → Supabase; see `GeekBackend/AGENTS.md`).
- **How to read it.** The browser never receives GeekAPI's JSON: Geek-Social-v2's server calls GeekAPI and sends pages,
  so there is no GeekAPI payload to capture in Chrome. With the Claude in Chrome extension connected:
  - Read each page's structure (`read_page`) for Post's earlier posts, Planner (week and `?view=list`), Accounts and the
    CTA library.
  - Read a post's pieces as JSON from the two routes the app does serve: `/api/runs/<id>/steps` and
    `/api/runs/<id>/article`.
- Replace the demo's data arrays (`P`, `WEEK`, `RV`, `EXTRA`, `SLOTS`), check them by eye against the pages, and
  republish to the same artifact URL. The screens and code stay as they are.

## 2. Posts go out at their time (decided 7 Dec 2026)
The person picks a time in their own zone. It is stored in UTC, and GeekAPI sends the post at that time with nobody
pressing anything. The Release button stays, renamed **Send now**, for sending before the time.

**Status, 7 Dec 2026:** built and committed, not pushed.
- GeekBackend: the three reverts (`e8c009c1`, `4230303e`, `99652236`) and `f76c7306` (failure kinds, the Send now rules,
  migration 0121). 6,851 unit tests pass. One unrelated timing test is slow under the full parallel run and passes alone.
- Geek-Social-v2: the planner (`952da63`). 224 tests pass.
- Left:
  - The push, which is Jeff's call. GeekBackend deploys Railway and runs 0121; Geek-Social-v2 deploys Vercel.
  - The production checks under Verification.
  - Telling the person by email or a notice when a post misses its time is not built; the planner shows it.

### No polling (`GeekBackend/AGENTS.md`, "Realtime progress")
- Each post gets one single-shot timer at its time, in GeekAPI's scheduler (`GeekAPI/Services/Scheduling/Scheduler.cs`,
  which already runs with no polling). A Reel also gets one timer 30 minutes before, to prepare it.
- After a restart or deploy, one reload at startup re-arms the timers. This is the one-shot recovery `AGENTS.md`
  allows.
- No loop reads pending posts. A Reel's readiness is read once per send, never repeatedly. The earlier "bounded status
  poll" for Reels is withdrawn.

### Bring the timers back: three reverts in GeekBackend
- Run `git revert 2b99f309`, then `150b012b`, then `79ce6fb6`, newest first, as three commits.
  - `2b99f309` alone is checked to apply, and the three together are checked with
    `git diff 0025da9d 2b99f309 | git apply -R --check`.
  - If one of the reverts conflicts, stop and report. Don't merge by hand.
- What comes back:
  - The calls that arm and cancel a post's timers: `Watch` and `Forget` on schedule, delete and disconnect.
  - `LoadAsync`'s reload, with `ListForSenderAsync` and GeekRepository's `repo/publishing/sender/posts`, `/read` and
    `/prepare` routes.
  - `TooLate` with `LateLimit` (15 minutes).
  - Reel preparation 30 minutes ahead (`ReelPrepareWork`, `PrepareLead`, `PostTypes.ReelLead`). The Reel publisher
    reuses the prepared container (`platform_media_id`).
  - Their tests.
- What stays: `0025da9d`'s release route (now Send now), `4419d109`'s block on rescheduling a failed post (adjusted
  below), and the schema.
- Two GeekAPI instances: both may arm a post, and the claim decides which one sends (`PostSendingRepository.cs:30-40`).

### Why a post failed, as data
Today a failed post keeps only words (`error_message`). Add a `failure_kind` column to posts, with a GeekRepository SQL
migration at the next free number:

| Kind | When | What the person can do |
|---|---|---|
| `missed_time` | GeekAPI reached the post more than 15 minutes late, for example during a stalled deploy | Send now, or pick a new time |
| `still_processing` | Instagram had not finished the Reel at its time (status `IN_PROGRESS`) | Send now in a few minutes, or pick a new time |
| `rejected` | Instagram refused the video (`ERROR`), or the prepared video expired after 24 hours (`EXPIRED`) | Fix the cause, delete the failed post, schedule again |
| `other` | Anything else, including "may have been sent" | As `rejected` |

- `missed_time` and `still_processing` are try-again failures:
  - Send now accepts a failed post of these two kinds; its claim takes `failed` posts with them as well as `scheduled`.
  - `4419d109`'s block skips them, so a new time can be picked without deleting.
- The planner's message says which kind it was. For example:
  - "Missed its time: GeekAPI was not running at 9:00 am."
  - "Instagram was still processing the video at 9:00 am. Try Send now in a few minutes."
  - "Instagram refused the video: [its reason]."
- A Send now after `still_processing` reuses the prepared container and reads its status once more. Each press makes one
  read.

### Send now and Reel preparation
- A Reel is prepared 30 minutes before its time. Until that preparation has finished (`prepared_at` set), Send now is
  not offered on the Reel, and GeekAPI refuses it (409). So preparation and Send now never run at once. The planner says:
  "Send now opens once Instagram has the video, 30 minutes before its time."
- Text posts, images and carousels can be sent with Send now at any time.
- Once Send now's claim succeeds, it cancels the post's timers (`Forget` for the send and the preparation), so nothing
  fires at the old time. The claim would refuse that send anyway; this just removes the dead timer.

### Planner (Geek-Social-v2)
- Rename Release to Send now (`app/(app)/planner/ScheduleControls.tsx:62-81`). The confirm becomes "Send now, not at
  [time]?", and "Releasing…" becomes "Sending…". Also update the comment at `:22-23` and the words at `lib/words.ts:105-108`.
- A Reel that isn't prepared yet shows Send now disabled, with the line above.
- A failed post of a try-again kind shows Send now and "Pick a new time"; other failed posts keep today's wording.
- Leave alone: "Goes out [time] through…" (`ScheduleControls.tsx:60`), "it goes out at this time"
  (`components/planner/PlannerCalendar.tsx:289`), and the 30-minute Reel minimum (`lib/accounts.ts:83,110-111`). They
  are right again.

### Limits to know
- Timers live in memory. A deploy re-arms them at startup, after the outgoing instance plus 180 seconds. A post due in
  that gap goes out late, or, past 15 minutes, fails as `missed_time`, which can be sent again.
- No time zone is stored for the workspace or the person, so the planner uses the browser's. The demo's publishing
  times (Planner → Times) would need a stored zone; that comes later, with the redesign.

### Verification
- The timer logic is tested with a fake clock in the restored `PostSchedulingTests` (the scheduler takes a
  `TimeProvider`): send at the time, preparation 30 minutes before, the late limit, the reload after a restart, and
  Forget on Send now.
- New tests:
  - Each `failure_kind`.
  - Send now on a failed `missed_time` and `still_processing` post.
  - Send now refused on an unprepared Reel.
  - `4419d109` skipping the try-again kinds.
- The planner's tests, typecheck and lint pass.
- Production, on a test account (there is no staging GeekAPI, and `PrepareLead` is a constant, so nothing is shortened):
  - An image post 5 minutes ahead goes out with nothing pressed.
  - A Reel 31 minutes ahead shows its preparation in GeekAPI's log within a minute, then goes out at its time.
  - A post waiting through one GeekAPI deploy still goes out.
  - Send now sends at once.
  - The log shows the startup reload, and no repeating read of pending posts.
- Push only on Jeff's "push". A GeekBackend push deploys Railway; a Geek-Social-v2 push deploys Vercel.
