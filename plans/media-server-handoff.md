# Media server: handoff (6 Dec 2026)

Read this first, then `plans/media-server.md` (the plan) and `geek-social-vps/DEPLOY.md` (the runbook). This file says what is done, what is
waiting on a person, and the traps. It holds no secret values. Where a value lives, it says where.

## Status, 6 Dec afternoon (read before the lists below)
- **GeekAPI is down (urgent).** Railway, project GeekAPI, production: service GeekAPI crashed at 15:13 UTC (10:13 EST), deployment `521a8679`,
  and has not stayed up since. Public `/health` returns 502. Cause, from the deploy log: `GEEK_SOCIAL_MEDIA_URL` and
  `GEEK_SOCIAL_MEDIA_API_KEY` are set, but `GEEK_API_MEDIA_SIGNING_KEY` is not. GeekAPI throws "The media server is half set up" and
  exits (`RepurposingMediaSettings.cs`). This is item 3 below, hit early. Fix, owner's call: set the signing key (sealed) so all three are
  set, or unset the two set ones so none are. Either way the three must match. The crash happens before the `GEEK_API_CALLERS` check,
  so that list is still unverified.
- **Socket proxy: `POST: "0"` likely blocks words' start and stop.** The Tecnativa template on `master` denies every non-GET request
  unless `POST` is 1, so `ALLOW_START` alone does not allow `/containers/{id}/start`. Not checked for the pinned `v0.5.0` tag. Setting
  `POST: "1"` would also open the other POST routes that `CONTAINERS: "1"` covers (create, exec), which the compose comment says must
  not get through. This needs a decision, not a one-line change. Test on the VPS before relying on words.
- **Media server:** `npm test` in `geek-social-vps/media` passes 94 of 94 (6 Dec, afternoon). Its env names (`GEEK_API_MEDIA_PUBLIC_KEY`,
  `GEEK_SOCIAL_MEDIA_API_KEY`, `GEEK_API_URL`, `GEEK_API_KEY`) match `DEPLOY.md`'s `.env`. GeekAPI's three media names and
  `GEEK_API_KEY_GEEK_SOCIAL_MEDIA` match `DEPLOY.md`'s table.
- **DNS:** `geek-media.geekatyourspot.com` still has no A record (`dig`, 6 Dec afternoon). Namecheap is the owner's.

## Scope
The media server: `geek-social-vps/media/` in this repo, deployed to the Hostinger VPS (2.24.101.90). Stay on it. GeekAPI and the RAG service
are shared with other work; change them only when the owner asks.

## Done
- **Media server code:** complete. `npm test` in `geek-social-vps/media`: 94 of 94 pass.
- **Fetch outcome on the file's record:** commit `1be3dfc` on Geek-Social-v2 `main`. Local only, not pushed.
- **VPS, Mongo:** closed to the internet. Mongo listens on 10.8.0.1 (WireGuard, `wg0`) and 172.16.0.1 (Docker bridge). Checked with
  `checks/4a-readonly.sh` and a timed-out `nc` test from the Mac on 6 Dec.
- **VPS, work-mode lock folder:** `/run/vps-workmode` exists (`drwxrws--- root workmode`, group 10001). Created 6 Dec. The tmpfiles config is
  `/etc/tmpfiles.d/vps-workmode.conf`.
- **RAG service on the VPS, compose file:** `/docker/geek-crawler-rag/docker-compose.yml` now has `WORKMODE_DIR`, the lock-folder mount and
  `group_add: "10001"` on the api. No secret lines were changed. It validates. Backup: `docker-compose.yml.pre-workmode-20261206-145748`.
  The api was not restarted (up 13 days, healthy).
- **RAG service, code:** commit `af6df7f` on Geek-Crawler-Rag `main`. Local only, not pushed. The indexer takes the lock around each index run.
  Full RAG suite: 538 pass.
- **GeekAPI:** up (`https://api.geekatyourspot.com/health` returns 200).
- **Railway MCP:** added to the Claude CLI for this project (`~/.claude.json`), shows connected. Its tools did not load into the session where
  this was written.

## Not done
- **`/srv/geek-social-media` and `/opt/geek-social-v2` on the VPS:** not created. The auto-mode classifier blocked both commands (DEPLOY.md step 3).
- **Media `.env` on the VPS:** not written. It needs key A, key B and the public signing key (see below).
- **Caddy `geek-media` site block on the VPS:** not added. The live Caddyfile (`/docker/rag-caddy/Caddyfile`) has only the sslip.io site.
- **DNS:** `geek-media.geekatyourspot.com` has no A record yet (checked 6 Dec with `dig`). It should point to 2.24.101.90 at Namecheap.
- **Media deploy:** not started. Wait for the RAG lock to be live (see the push below).

## Waiting on the owner
1. **Railway, GeekAPI service, variable `GEEK_API_MEDIA_SIGNING_KEY`:** not yet created. The value is on the Mac clipboard (generated 6 Dec,
   184 characters). Paste it in, seal it, then clear the clipboard. The public half is `~/media-keys/public-key.txt`, which goes on the VPS as
   `GEEK_API_MEDIA_PUBLIC_KEY`.
2. **Railway, `GEEK_API_CALLERS`:** overwritten, and the current value is unknown because sealed values cannot be read back. It must list exactly
   the names that have a `GEEK_API_KEY_<NAME>` variable (names are visible in Railway; values are not). Map each variable: strip the prefix, lower
   case, underscores to hyphens. `geek-social-media` belongs in it once key B is set. A name with no key, or a key with no name, stops GeekAPI from
   starting on its next deploy (`GeekBackend/GeekAPI/Program.cs`, `ApiCallerKeys.Problems`).
3. **The three media variables must be all set or all unset.** Some set and some not stops GeekAPI from starting. Set `GEEK_SOCIAL_MEDIA_URL`
   to `https://geek-media.geekatyourspot.com`, `GEEK_SOCIAL_MEDIA_API_KEY` (key A), and the signing key from item 1, together.
4. **Push the RAG commit `af6df7f`, in a window.** Check before pushing: `.github/workflows/deploy.yml` runs on every push to `main`. It SSHes to the
   VPS and runs `docker compose pull && docker compose up -d` in `/docker/geek-crawler-rag`, which restarts the RAG api. The README's claim that a
   push does not deploy is wrong. With the compose edit above in place, the restart turns the lock on. Check `/health` afterwards.
5. **RAG secrets in plain text.** The compose file on the VPS holds the Mongo password, `API_KEY`, `INDEX_STATUS_WEBHOOK_KEY` and
   `SKILL_SNAPSHOT_SIGNING_KEY` in plain text. They also appeared in this chat's tool output. The owner declined rotation for now. Rotating
   them means changing GeekAPI's sealed copies too, so do both sides together.
6. **Geek-Social-v2 push:** 8 commits ahead of `origin/main`. Four are Planner commits that have not been reviewed. A push to `main` deploys to Vercel.
   Hold it until those are reviewed. `1be3dfc` only reaches the VPS after a push, because the VPS update routine pulls from origin.
7. **OpenCut-AI container on the VPS:** `geek-social-vps-words-1`, image `geek-social-words:eb8aef9`, port 8421 on 127.0.0.1, created from
   `/docker/geek-social-vps` (copied from `~/development/backup-plans/geek-social-vps`). It transcribes, and it has run since 2 Dec. Keep it until
   the media server's `words` has transcribed one real video. Then retire it. It is a separate project and not part of this plan.

## Order that works (once the owner has done items 1 to 3)
1. Confirm GeekAPI is up (`/health`).
2. Push the RAG commit (item 4). Check the RAG api health and `/var/run/vps-workmode/mode.lock` after the restart.
3. VPS (DEPLOY.md step 3): create `/srv/geek-social-media` (owner 1000:1000, mode 700) and clone the repo to `/opt/geek-social-v2`. Write the
   media `.env` with `GEEK_API_MEDIA_PUBLIC_KEY`, key A and key B. Umask 077. Do not paste the values into chat.
4. Start the media server with `docker compose up -d --build` from `/opt/geek-social-v2/geek-social-vps`. Build `words` but do not start it.
5. DNS record and Caddy `geek-media` block (DEPLOY.md step 4). Then `curl -s https://geek-media.geekatyourspot.com/health` should return `{"ok":true}`.
6. Phase 7 checks in the plan: one Shorts cut, one transcription, one Reel fetch, one YouTube push.

## Traps learned
- **Secrets:** do not print env blocks or compose files that hold them. Check names and line counts instead. Pass secrets through files, never
  through chat or tool output.
- **Sealed variables:** Railway cannot show values back, so keep your own copy of keys A and B and the signing key.
- **Auto-mode classifier:** it blocks some VPS writes and some Edit calls, mid-change. Make each change as one whole write to a new file, or check
  the repo state before a multi-step edit. If an edit is blocked, do not work around it; report it.
- **Docs that are out of date:** `geek-crawler-rag`'s README says a push does not deploy (wrong, see item 4). The plan's older text said
  `media.geekatyourspot.com` (wrong, the name is `geek-media`). Old copies of the plan may exist in `~/development/geek-social/plans/`.
- **Unverified:** the socket proxy's `POST: "0"` alongside `ALLOW_START` and `ALLOW_STOP` (`geek-social-vps/compose.yml`). Confirm on the VPS
  that words can start and stop. The media server has not been built with Docker here, so nothing about the image is verified.
- **Local repo state:** Geek-Crawler-Rag has uncommitted changes that are not ours (deleted plan files, `.env.example`). Do not commit them. Commit
  only the files named in the commit.

## Settings
- The Geek-Social-v2 `CLAUDE.md` rules apply: commit on `main` with the attribution line; no branches, worktrees or stash.
- The Claude Code permission rules in `geek-social-v2/.claude/settings.local.json` and its parent copy allow `git commit` and
  `git push origin main`, and deny `git branch`, `git stash`, `git worktree`, and branch-creating checkouts.
- `.claude/` is untracked. It holds personal settings. Keep it out of commits.
