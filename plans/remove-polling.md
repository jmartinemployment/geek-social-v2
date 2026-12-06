# Remove polling: plan (approved 6 Dec 2026, in progress)

## Status (6 Dec 2026)
| Step | State |
|---|---|
| 1. Meta webhook check | Done 5 Dec: no webhook for container status is documented. Decision 3 is now option (c), so no further check is needed. |
| 2. Guard test | Done, `d9667a35` (GeekBackend, `NoTimerTicksSourceTests`). It refuses a timer outside an approved list, and the list must match exactly. The list now holds only the billing sweep. |
| 3. Crawl schedules | Done, `514721d7`. One timer per enabled schedule, read at startup a page at a time, claimed by compare-and-set on the due time. The one-minute scan is gone. |
| 4. Billing sweep and daily report | Daily report done, `3540119c`: each look returns the next time it is due (07:00 New York, ten minutes after a claim another instance holds, a minute after a failure). Billing sweep deferred, see below. |
| 5. Stalled crawl runs | Done, `b5b683b2`. One check per running run, armed by ingest events (create and status for thirty seconds, batches for five minutes) and once at startup. A check reads the store when due. |
| 6. Instagram status | Option (c), approved 6 Dec: the bounded wait in `InstagramPublisher.WaitUntilFinishedAsync` (one read a minute, at most five minutes) stays as an approved exception. No code change. |
| 7. Smoke-test harness | Not found in the scratchpad any more, so there is nothing to change. |
| 8. Verify | 6 Dec: GeekBackend 6845 of 6845 unit tests pass; the media server 94 of 94; Geek-Social-v2 219 of 219. |

**Billing sweep (step 4, deferred).** Not applicable at this time, and no implementation timeframe is set. The sweep stays hourly, and its timer stays on the guard's approved list until the work is scheduled. `OverageBilling` closes each subscription's period once its end is two hours past
(`OverageBilling.CloseAfter`), charges PayPal for the minutes, and suspends tenants. A timer per cycle end needs three things, and
this is the design the billing owner should review before any change:
- A way to read each active subscription's next period end, paged. `ListDueAsync` returns only subscriptions already due, and passing a
  far-future cutoff at startup would not page.
- A hook where a period renews, so its timer moves to the new end. Either a PayPal renewal or the close can move it; this is not yet decided.
- A decision on suspensions: checked per subscription, or on a timer of their own.

**Known gap, stalled runs (step 5).** A run is checked by the process that received its last event. If that process stops and no
other event reaches any process, the run is checked again only at the next startup. The scan it replaces covered that case.

## Rule
`GeekBackend/AGENTS.md`, "Realtime progress (no polling)": status is pushed, not checked on a timer. Forbidden: client timers that
ask for status, worker loops that check the database on a sleep, and timer polling as a fallback. Required: events, or a channel
that wakes the worker, plus one recovery pass at startup.

## What polls today

| Where | What it does | Kind |
|---|---|---|
| GeekBackend `GeekCrawlerStallRecoveryHostedService` | Every 2 minutes, asks the repository for stalled crawl runs | Polls the database |
| GeekBackend `GeekCrawlerScheduleHostedService` | Every minute, asks for crawl schedules that are due | Polls the database |
| GeekBackend `OverageBillingHostedService` | Every hour, runs the end-of-cycle billing sweep | Polls |
| GeekBackend `VisitorDailyReportHostedService` | Every minute, checks the clock for the daily report's time | Polls |
| GeekBackend `InstagramPublisher.WaitUntilFinishedAsync` | Reads Instagram's container status repeatedly, waiting between reads | Polls Meta |
| Smoke-test harness (my script, `scratchpad/media-smoke/smoke.mjs`) | Checks `/health` every 100 ms for up to 10 seconds | Polls (test only) |

Checked and not polling: the media server (its own test forbids `setInterval`), the Geek-Social-v2 app (live updates are pushed), the
held-post scheduler (one timer per post, woken when the post is made), the work-mode lock (waits in the kernel), and the media
outbox (sends on each report and at startup).

Two Instagram paths exist. `InstagramPublisher` (the Social path) polls. `MetaPostPublishers` and `MetaReelPublishers` (the Publishing
path) read the status once, and their comments say they have no waiting loop. Which post types use which path is not yet confirmed.
Both paths are wired (checked 5 Dec 2026, `origin/main` branch). The Social scheduler, `HeldPostScheduler`, is a registered hosted service, and `SocialController` still creates held posts. The Publishing path asks Meta to prepare a Reel 30 minutes before its time, then reads its status once at send time. A Reel, or an image, that is not finished at that read is marked not sent (`MetaReelPublishers.cs`, `MetaPostPublishers.cs`). That design assumes Meta finishes within the 30 minutes. That assumption is not verified.
Newer code (3 Dec 2026 commits `46c681c1`, `960f6e9f`, `dc572b9e`) is the Publishing path. `dc572b9e` states "no polling." The one step left that is not a callback is the status read at send time.
Meta's publish call can answer "not ready" itself: error 9007, subcode 2207027, "The media is not ready for publishing, please wait for a moment". That reply can replace the separate status read. Reported as intermittent, with no official fix found, so it needs a test on a real Reel before we rely on it. Sources: [Meta developer forum thread](https://developers.secure.facebook.com/community/threads/970313601547191/), [Make community](https://community.make.com/t/getting-media-id-is-not-available-9007-oauthexception-when-posting-jpg-to-instagram-from-wordpress/92873).

## Replacement pattern
- **Work with a known time** (crawl schedules, the daily report, the billing cycle end): one timer per item, set when the item is
  made or changed, and rebuilt once from the store at startup. This is what `HeldPostScheduler` already does. No sweep.
- **Work that depends on something happening** (a crawl run going quiet): react to the event that moves the run on. A quiet run is
  the absence of events, so it needs a deadline per run, reset on each progress event. Needs your decision (see below).
- **Answers to requests (callbacks):** when we send a request, its reply comes back on that same request, so nothing is polled and
  nothing is pushed. Publishing already works this way: the publish request's reply is the post's answer. If no reply arrives, the
  outcome is unknown. Each publish request needs a timeout, and an unknown outcome needs a stated rule. Today the code marks it "may
  have been published" and asks the person to check the account. The read of the container's status before publishing is not a reply
  to a request we made, so this pattern does not remove it.
- **Instagram container status:** no webhook for it is documented. The documented method is to poll the status, about once a minute,
  for no more than five minutes. So there is no event to respond to yet, and the check needs a timer or an approved exception.
- **Public code (checked 5 Dec 2026):** other Instagram publishers poll the container status, every 3 seconds or once a minute for up to
  5 minutes (for example `crimeacs/meta-graph-cli` and `antonuemad/repeter`). None of the projects I found used a Meta push for it.
  Facebook publishers also poll the video status after finishing (for example `duyet/aidr`). The Facebook hosted-file path that our code
  uses appears in other projects too. One of those notes says Meta's fetcher must be allowed by `robots.txt` for `facebookexternalhit`,
  so check the `/m/` route against that. Withdrawn: my earlier recommendation of option (c). Meta's Instagram documentation (read 5 Dec 2026) lists no
  webhook for container status, and its only documented check is a read once per minute, for no more than 5 minutes. Decision 3 stays
  open. The timeout rule from the callback section still applies.
- **Facebook video status:** a Page webhook on the `videos` field is described as reporting a video's publishing status. Not confirmed
  for Reels, and I haven't opened the page itself. A test upload would show whether it fires.
- **The download is already an event:** Meta's request for the file reaches the media server, which sees the request and sees when its
  response finishes. No push from Meta is needed, and this is not polling. It is separate from Meta's processing status above.

## Steps, in order
1. Check Meta's documentation for a webhook that reports container or video status. Confirm which post types use which Instagram path.
2. Add a guard test to GeekBackend that fails on `PeriodicTimer`, `setInterval` and polling loops, with a list of approved exceptions.
   This follows the media server's own `rules.test.js`.
3. Crawl schedules: one timer per schedule, rebuilt at startup, reset when a schedule is created or changed. Tests mirror `HeldPostScheduler`.
4. Billing sweep and daily report: one timer per cycle end and per report day, rebuilt at startup.
5. Stalled crawl runs: a deadline per run, reset on each progress event. One recovery pass at startup.
6. Instagram status: choose after step 1, from the options in the decisions below.
7. Smoke-test harness: wait for the server's "listening" log line instead of polling `/health`.
8. Verify: the guard test passes; GeekBackend (6,720 tests), the media server (91) and Geek-Social-v2 (209) still pass.

## Decisions needed
1. Scheduled work (steps 3 and 4): one timer per item, as `HeldPostScheduler` does. Approve?
2. Stalled crawl runs (step 5): a deadline timer per run, or drop the recovery and rely on startup recovery only? Approve one.
3. Instagram status (step 6), once step 1 is known:
   - (a) use a Meta webhook, if one exists;
   - (b) read once, and if the status is still in progress, hold the post and wait for an event to try again;
   - (c) keep the bounded wait, as an exception you approve in writing.
   - (d) publish on the callback: create the container and call publish at send time, with no preparation and no status read. Success means live. A "not ready" reply (9007, subcode 2207027) retries after a set delay, with a cap; any other error fails the post. Cost: a Reel can go out late. Unverified: that "not ready" reply behaves this way in our integration. A publish reply is also not proof of visibility. The Instagram docs return only the new media's id, and say nothing about when a post shows. Facebook's finish call returns a success flag, and processing (encodings, thumbnails) can lag. Sources: [Instagram media publish](https://developers.facebook.com/docs/instagram-api/reference/user/media_publish), [Instagram content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [Reels publishing API](https://developers.facebook.com/documentation/video-api/guides/reels-publishing), [Page video reels](https://developers.facebook.com/docs/graph-api/reference/page/video_reels/). A success reply is recorded as published. No visibility read is planned.
4. Scope: does the Social path count, or only the Publishing path?

## Risks
- A restart delays every timed item until the startup rebuild finishes. The rebuild has to be reliable, because a lost timer is never swept later.
- With several containers in a rolling deploy, two may hold a timer for the same item. The store's atomic claim decides, as it does for held posts.
- Option (b) above can delay a post by however long the next event takes.

## Out of scope
The download report and its response (`plans/media-server.md`, "Fetch outcome"). That path already pushes without polling.

## Approval
Approved 6 Dec 2026 on the recommendations in the decisions above (1 yes, 2 option a, 3 option c, 4 yes). The billing sweep is deferred:
not applicable at this time, with no implementation timeframe.
