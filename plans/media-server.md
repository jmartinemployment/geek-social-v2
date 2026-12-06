# Media-Server: plan

## Context
- Goal: the media server on the Hostinger VPS stores each workspace's uploads, cuts Shorts from them, transcribes them, and serves
  files to Meta and YouTube when GeekAPI asks. The person sees and deletes what is stored from `/uploads` in Geek-Social-v2.
- Four parts, each in its own repo or folder:
  - **Media server**: `geek-social-vps/media/` (Node 24, no dependencies). Routes: upload, workspace listing, delete, transcription
    and slicing jobs, `/m/{token}` for Meta, YouTube push, `/health`.
  - **Transcription**: `geek-social-vps/words/` (Whisper `small`), started by the media server only while it holds the work-mode lock.
  - **GeekAPI** (`~/development/GeekBackend`): signs upload tokens (ECDSA P-256), issues them, and decides what may be deleted.
  - **Geek-Social-v2**: `/uploads` (the staging page), `lib/geekapi/runs/`. The Electron app in `electron/` uploads from the Mac.
- Standing rule: the media server never deletes a stored file on its own. Only the person deletes, through GeekAPI.
- Postgres rule (`GeekBackend/AGENTS.md`): the media server has no database connection and must not get one. Any product data
  GeekAPI reads for staging is read through a GeekRepository `repo/...` route, never a direct connection from GeekAPI.
- Public address: `https://geek-media.geekatyourspot.com`, through Caddy (TLS, 10 GB body limit). Caddy is the only way in.

## Build status (updated 6 Dec 2026)
| Part | State |
|---|---|
| Media server: upload, store, quota, delete, leftovers, `/health` | Built. `npm test` in `geek-social-vps/media`: 94 of 94 pass (re-run 6 Dec). Process smoke test on 5 Dec 2026: the real `server.js` with test keys, a scratch folder, `MIN_FREE_BYTES=0` and a stand-in GeekAPI; 13 of 13 pass (health, upload, replay refused, wrong type refused, list with and without key, on-disk files, delete, publish-token refusal, GeekAPI report, SIGTERM). |
| Transcription and Shorts jobs, work-mode lock | Built and unit-tested. Not run on the VPS. |
| Publish routes (`/m/{token}`, YouTube push) | Built and unit-tested. Not run against Meta or YouTube. |
| Fetch outcome on the file's record (`lastFetchedAt`, `fetchFailures`) | Built and unit-tested (publish.test.js, 3 tests), committed 6 Dec as `1be3dfc` in the planner repo and not pushed. Reporting to GeekAPI and showing the reason to the person are still open (see Fetch outcome). Not run against Meta. |
| VPS deploy | Runbook in `geek-social-vps/DEPLOY.md`. **Whether any step has run is unknown from this Mac.** Phase 0's SSH check was not run: the connection to the VPS was blocked by the auto-mode classifier on 5 Dec 2026, so nothing on the VPS was checked or changed. GeekAPI was redeployed on 6 Dec; that says nothing about the VPS. Last checked 6 Dec: `geek-media.geekatyourspot.com` had no DNS record on Namecheap's nameserver, and it has not been rechecked since. |
| Docker image and `compose.yml` | Not verified here. The Docker daemon is down, and the `docker compose` plugin is not installed on this Mac. |
| GeekAPI upload tokens and media routes | Present on `origin/main`, and GeekAPI was redeployed on 6 Dec (`/health` returns 200). |
| GeekAPI `GET …/media/staged` | Merged to GeekBackend `main` (`3f0b8a0a`, merged in `6ce58352`) and on `origin/main`. The route is `MultiAgentMediaController.Staged`; the query is `MediaReferenceRepository.ListStagedUsesAsync` in GeekRepository. GeekBackend unit tests: 6,818 of 6,818 pass at `537e48cf` (6 Dec). Not run against Supabase. |
| Staging page with a reason per file | Committed on Geek-Social-v2 `main` as `15ce518` (3 Dec), on `origin/main`. The page keeps `main`'s table, with a "Kept here because" column. Typecheck, lint and 209 of 209 tests pass. Not run against a live GeekAPI. |
| Stashes and worktrees | None left (checked 6 Dec). The 5 Dec branches and worktrees are gone, and their work is on `main` in both repos. |

Note: `node --test` with no arguments also runs `test/fixtures/fake-ffmpeg.js` as a test and reports it failed. Use `npm test`, which
matches only `test/*.test.js`.

## Next steps (6 Dec 2026)

1. **Phase 0 comes first.** The owner says whether the DEPLOY.md steps have run. Nothing on the VPS can be planned without that answer, and it blocks phases 1 to 4 and 7.
2. **Phase 4, then phase 5 step 3.** Once the VPS is up, check `/uploads` against a real file in each state.
3. **Decide where `1be3dfc` goes.** It is the media server's fetch record, committed in the planner repo and not pushed. The update routine (`git pull`, then `docker compose up -d --build`) takes the VPS code from origin, so the VPS gets this change only after the planner is pushed. Pushing the planner also deploys it on Vercel, so decide with the planner's other held commits.
4. **Decide the fetch-outcome question** (open, below): whether the person sees the reason for a failed download.
5. **Phase 6 before real uploads are relied on:** a backup policy and a disk-free alert (known risks 3 and 4). No owner is named yet.
6. **Phase 7 live checks** once the VPS is up: one Shorts cut, one transcription, one Reel fetch through `/m/{token}`, and one YouTube push.

## Known risks
1. **Work-mode overlap.** Until Geek-Crawler-Rag's `workmode` change is live, the media server holds the lock alone, and the RAG indexer
   and the media server can run at once (DEPLOY.md, step 3). The order in phase 2 below matters.
2. **Port 27017 (Mongo) is open on the VPS.** DEPLOY.md step 0 closes it after a read-only check and a snapshot. Not done as far as this
   Mac knows.
3. **No backup is described** for `/srv/geek-social-media`. Stored uploads may be the only copy of a file once it is confirmed.
4. **Disk.** Uploads stop when less than `MIN_FREE_BYTES` is free (default 15 GB). Nothing in the repo alerts on this.
5. **Staging page depends on a GeekAPI route.** The route is on `origin/main`, and GeekAPI was redeployed on 6 Dec, but no live call has been made.
6. **Local `GeekBackend` is ahead of `origin/main` by four commits:** the held timer and release work (`0025da9d` to `2b99f309`).
7. **Where staging's data lives is confirmed.** The staged-uses query runs in GeekRepository (`repo/media/staged-uses`), which reads Supabase.

## Phases

### Phase 0: Confirm where the VPS stands (read-only)
- Ask whether the DEPLOY.md steps have run. If not, phases 1 to 4 apply in full. If yes, skip to phase 5.
- Read-only: `ssh root@2.24.101.90 'bash -s' < geek-social-vps/checks/4a-readonly.sh`. It changes nothing.
- Done when: the answers and the check's output are in hand.

### Phase 1: Close Mongo exposure (DEPLOY.md step 0)
- Take a VPS snapshot. Write the firewall change from the check's output. Get approval. Then apply it.
- Done when: 27017 is closed from outside and the check passes again.

### Phase 2: Work-mode ordering (DEPLOY.md step 3, RAG side)
- Confirm `/run/vps-workmode` exists, then add the three lines to `/docker/geek-crawler-rag/docker-compose.yml`, then push Geek-Crawler-Rag
  `main`. Do this only when no index is running.
- Done when: `ls -ld /run/vps-workmode` shows `drwxrws--- root 10001`, and the RAG query API is up after the deploy.

### Phase 3: Keys and GeekAPI config (DEPLOY.md steps 1 and 2)
- Generate the signing pair on the Mac and delete the PEM with `rm -P`. Generate keys A and B.
- Stage all five GeekAPI variables on Railway, then deploy once. GeekAPI refuses to start with some of them set.
- Done when: GeekAPI starts, and `GEEK_API_CALLERS` includes `geek-social-media`. GeekAPI started on 6 Dec (`/health` returns 200), so the start condition holds. The caller list was not checked. On 6 Dec `GEEK_API_MEDIA_SIGNING_KEY` was set on GeekAPI, which had been crashing at startup without it; GeekAPI came back up. The public half is saved in the scratch folder for the VPS's `GEEK_API_MEDIA_PUBLIC_KEY`, not yet placed there.

### Phase 4: VPS, Caddy and DNS (DEPLOY.md steps 3 to 5)
- Create `/srv/geek-social-media` and `workmode`, write `.env` (umask 077), `docker compose up -d --build`, build `words` but do not start it.
- Caddy: compare `Geek-Crawler-Rag/deploy/Caddyfile` with the live file first. Add the `media.` block. Namecheap A record.
- Done when: `curl -s https://geek-media.geekatyourspot.com/health` returns `{"ok":true}`, and `/uploads` lists the workspace's files
  (none yet) instead of "not set up yet".

### Phase 5: Make the staging page work
1. Done, and on `origin/main` (see Build status). `GET …/media/staged` returns `StagedMediaView`, read through a GeekRepository `repo/...` route, and uses the same rule as the delete gate.
2. Done and committed (`15ce518`). The parked stashes were applied to worktrees and conflicts resolved. Typecheck, lint and tests pass.
   - **The draft rule was changed on purpose:** the parked code counted only `published` posts as done. `main`'s delete gate counts `published` and `not_sent`. The parked rule would have changed what can be deleted, so `main`'s rule is kept. The flag is renamed `done`, and `MediaReferenceRepository.DoneStatuses` holds the set.
3. Check `/uploads` against a real file in each state: not saved, in use by a run, in a draft, in a post, unused, and nothing needs it.
- Done when: each reason shows, and "Delete" appears only where GeekAPI would accept it.
- **Decision to confirm:** the stash was labelled "not wanted yet", and the page was committed on 3 Dec anyway (`15ce518`), before phase 4. Confirm that was intended, since the page cannot show a real file until the VPS is up.

### Phase 6: Operations
- Backup policy for `/srv/geek-social-media`, and where it lives.
- A disk-free alert below `MIN_FREE_BYTES`.
- Update routine: `git pull && docker compose up -d --build`, plus `create --build words` when `words/` changes.
- Done when: each is written down with an owner.

### Phase 7: Live checks not yet made
- One real Shorts cut and one transcription, with the work-mode lock held.
- One Reel fetched through `/m/{token}` by Meta, and one YouTube push.
- Done when: each one completes on the VPS and the result is recorded here.

## Fetch outcome: event and response (recorded on the media server; not reported to GeekAPI)
The media server now records each fetch's outcome on the file's sidecar and logs it, as set out below. GeekAPI is not told about
downloads, and the person does not see the reason yet.

Built: a completed whole-file fetch sets `lastFetchedAt`; a cut-off fetch, or a refused link whose signature checks and which names the
file, adds `{ at, kind, reason }` to `fetchFailures` (the newest 20 kept). A completed part (a Range request) records nothing. A fetch for a
file no longer stored is logged as an error. Writes to a file's record and its delete share one per-file lock (store.js).

**Event, success:** a request for a whole file finishes with every byte sent. This is detected on the media server. Meta may ask for parts of a file, so a part is not the whole file.

**Event, failure:** a request ends without the whole file sent. There are three kinds: cut off partway; refused, because the link has expired or is invalid; or not found, because the file is no longer on the server. A "not found" for a file that a post still holds should never happen, because the delete gate prevents it, so it is logged as an error. Today a "not found" is not logged at all.

**Response to success:** write the time onto the file's record, which the media server already keeps for each file, and log it. Nothing else changes, and the download does not end any need for the file.

**What still needs the file after a download:**
- The post, until Meta's publish result is known. A scheduled, publishing or failed post holds its file.
- A failed post's file, which a retry needs.
- Any run or draft that still names the file.
- The Media Library. A file leaves staging only once it is saved there (the Media Server page states this rule).

**What ends the need:** a post reaching published or not sent. GeekAPI already runs the staging rule for that file at that point (`PostScheduling.cs`, after the post's final status is set). The rule deletes only when nothing else needs the file and it is saved. The media server never deletes on its own.

A post's status still comes from Meta's answer, and GeekAPI does not read the download record.

**Response to failure:**
- The file stays. A failed post still holds its file, so nothing clears it.
- The attempt is recorded on the file's record: the time, the kind of failure, and the reason.
- Nothing is retried by the media server. Meta decides whether to ask again, and the media server cannot prompt it.
- Nothing is reported to GeekAPI. A post's outcome still comes from Meta's answer, so a download that failed reaches the person as a failed post.
- An expired link means Meta's fetch came after the one-hour window. The record will show that, which bears on whether one hour is enough.
- **Open:** whether the person should see the download reason. Options: (a) GeekAPI asks for the file's record when a post fails, a call made on demand, not polling; (b) a failure report, which is a push; (c) keep Meta's error only.

**Report to GeekAPI:** the media server already reports to GeekAPI on `api/geek-content-creator/internal/media-events`, which accepts `media_stored`, `transcription` and `slice` (commit `dc572b9e`). A download result would be one more event type on that route. Nothing in GeekAPI decides anything from a download today, so whether to add it is still open.

**Post id:** not needed. The record belongs to the file, and one file can serve several posts. Adding a post id would mean changing the link GeekAPI signs, for no response that uses it.

**Open:** whether Meta ever downloads the same file twice for one post, and whether a failed download should be retried. Meta's answer to the post stays the test.

**Upload failure:** the media server reports only `media_stored`. A failed upload gets an HTTP error and is never reported to GeekAPI. Decide whether to add a failure report.

**Polling rule** (`GeekBackend/AGENTS.md`, "Realtime progress (no polling)"): nothing here polls. The media server records each event as it happens.

**Tests:** a whole-file download writes the time; a partial or cut-off one does not; one real Reel goes through end to end. The first two
are built (publish.test.js, "what a fetch leaves on the file's record"); a cut-off fetch is kept with its reason. The Reel check is still
open (phase 7).

## Open questions
1. Has any DEPLOY.md step run? (Decides whether phases 1 to 4 apply.)
2. The staging page was committed on 3 Dec, before the VPS is up (`15ce518`). Confirm that was intended.
3. Is there a backup of stored uploads? If not, what is the policy?
