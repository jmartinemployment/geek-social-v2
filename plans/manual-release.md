# Manual release of posts: plan (decided 6 Dec 2026; code pushed 6 Dec; live check pending)

## Decision
Posts are not sent at a set time. A person releases each post from the planner, and GeekAPI sends it at once. Automatic timed sending
is removed for posts. Reason: a time cannot be kept across time zones, and the timer logic it needs is the most fragile part of the
publishing code.

## What changes
- **Sending:** the scheduler stops holding a timer for each post. `PublishSchedule` no longer calls `Watch` for posts. A new release
  call runs the send (`PostSendWork`) straight away.
- **Reels:** the preparation step 30 minutes ahead (`ReelPrepareWork`, `PublishTimes.PrepareLead`) goes. The container is made and
  published at release. The stored container id and the "prepared too late" failure path go with it.
- **Scheduler:** no post items. Its startup reload of timers no longer applies to posts. Its other users are unchanged.
- **Time:** `scheduled_for` stops being a trigger. Times are stored in UTC, as now, and shown in the person's zone. They no longer decide
  when anything sends.
- **Planner:** a scheduled post shows a "Release" action. Posts are listed with their status; nothing is sent until someone releases one.

## What stays
- The claim. A release can arrive twice, or at two GeekAPI instances; the send still claims the post first.
- The publishers (Meta, LinkedIn, YouTube), their results, and the post events to the browser.
- The staging rule. A file is deleted only after its post reaches published or not sent, as now.
- The media server. It has no timing logic, so it is unchanged. Fetch links are made at release, so the one-hour window only has to
  cover Meta's immediate fetch.
- The download record from `plans/media-server.md`.

## Interfaces (proposed)
- GeekAPI: `POST api/publishing/posts/{id}/release`. Claims the post, sends it, and answers with the outcome. A second release of a
  post that is already sent or in progress answers 409 and sends nothing.
- GeekRepository: no new table. The release reads and writes the existing post row.
- Geek-Social-v2 planner: a "Release" button on each scheduled post, calling GeekAPI through the server, as the other planner actions do.

## Not-ready answers (Meta)
- A Reel or image that Meta has not finished processing answers "not ready." That post becomes `failed` with that reason.
  A failed post is not sent again until its cause is fixed: fix the cause, delete the failed post, schedule its draft again, then release. GeekRepository refuses the schedule while the failed post exists (`4419d109`). No timer and no polling.
- This replaces the 30-minute guess. It also removes the need for the status read before publishing, as in option (d) of
  `plans/remove-polling.md`.

## Existing scheduled posts at deploy
Posts already scheduled for a future time have timers in memory, and those timers are lost on deploy. Before deploy:
1. Count the `scheduled` posts in GeekRepository with a time in the future, per account.
2. Decide per post: release now, or keep waiting for its time. Keeping means the old timer logic stays until those posts are drained.
3. Prepared Reels (a stored container id) are released through the new path. Their containers may have expired after 24 hours;
   those are failed and released again.

## Crawls (decided, 6 Dec 2026)
- GeekAPI receives each news batch from the aggregator and queues it. It starts nothing.
- The operator's `news` command on the crawl machine claims the next queued batch with an outbound request to GeekAPI. The claim is
  the release. It is atomic, so a batch is claimed once.
- The crawler runs the batch locally and sends results back through the existing ingest route.
- The crawler accepts no inbound connections.
- Needs: a claim route in GeekAPI, a caller key for the crawler, and a queue in GeekRepository.
The news crawl that is blocked today (see `plans/geek-news-aggregator.md`, section 4) could use the same release: an operator releases
the batch from the crawler. This is a separate decision. The crawler's start route is still loopback-only.

## Steps, in order
1. Approve the decisions below.
2. Done: no scheduled posts exist for a future time (see decision 3).
3. Done, pushed 6 Dec (GeekBackend `0025da9d` to `2b99f309`): the release route and the send-on-release path. Tests for a second release (409) and a not-ready Reel are not confirmed in this plan.
4. Done, pushed 6 Dec (`0025da9d` to `2b99f309`): post timers, `ReelPrepareWork` and `PrepareLead` removed. The scheduler's post reload was removed in the same range.
5. Done, planner pushed 6 Dec (`36a818d`): the "Release" action. Showing times in the person's zone, and testing the 409 message, are not confirmed in this plan.
6. GeekBackend and Geek-Social-v2 are pushed only after step 5 passes. GeekBackend's push deploys to Railway.
7. Live check: release one Reel and one image to a test account. Record what Meta answered in this plan.
8. Update `plans/remove-polling.md` and `plans/media-server.md` to say that post timers and Reel preparation are gone.

## Decisions
1. Decided (6 Dec 2026): `scheduled` means "waiting for release". No schema change.
2. Decided (6 Dec 2026): a not-ready Reel becomes `failed` with the reason. A failed post is not sent again until its cause is fixed (see Not-ready answers).
3. Moot (owner confirmed, 6 Dec 2026): no posts are scheduled for a future time, so nothing needs converting at deploy.
4. Decided (6 Dec 2026): `scheduled_for` stays as a planning note only. It sends nothing.
5. Crawls: decided, see "Crawls (decided)" below.

## Risks
- A post waits until someone releases it. Mitigation: the planner lists unreleased posts first, with their age.
- A release sent twice. Mitigation: the claim, and the 409 answer.
- A token that has expired before release. Mitigation: the release fails with the account's reason, as now.
- A Reel whose container expires (24 hours) before release. Mitigation: failed, released again.
