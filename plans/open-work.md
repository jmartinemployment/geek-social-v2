# Open work: news aggregator, sending posts, media server

Merged on 7 Dec 2026 from five plans: `geek-news-aggregator.md`, `manual-release.md`, `media-server.md`,
`media-server-handoff.md` and `media-keys-decoupling.md`. Each was checked against the code, git and the live services
that day. Only open work is kept; finished work is one line under each section's "Done". The five originals are in git
history at `58f3c38`.

When an item is finished, delete it here. When a section has nothing open, delete the section.

## Standing rules
- Postgres only through GeekAPI → GeekRepository → Supabase (`GeekBackend/AGENTS.md`). No app, test or script connects
  to the database directly.
- No hard-coded config lists, neither env vars nor code constants. Callers, consumers and allowed users are data, managed
  in an app.
- Nothing polls. Status is pushed (`GeekBackend/AGENTS.md`, "Realtime progress").
- Next.js apps run on Vercel. Railway is for the .NET backend only.
- The media server never deletes a stored file on its own. Only the person deletes, through GeekAPI.
- Secrets are never printed. Values go by stdin or files. Railway and GitHub secrets cannot be read back.
- Commit on `main`; no stash, branches or worktrees. Push only when Jeff says so.

## 1. Hard-coded lists become data
No plan covered this; the 7 Dec check found the lists still in use.

Open:
- `ALLOWED_USERS` (Geek-News-Aggregator): `lib/env.ts:37,107`, `lib/access.ts:20`, `proxy.ts:20`, `lib/dal.ts:22,30`,
  `.env.example:11`, `README.md:14`.
- `GEEK_API_CALLERS` and one `GEEK_API_KEY_<NAME>` per caller (GeekAPI): `GeekAPI/Auth/ApiCallerKeys.cs:21,35`,
  `README.md:190`.
- ~~`REPURPOSING_RAG_OWNER_USER_ID`~~ (GeekAPI, sealed): **done 7 Dec**, replaced by GeekOAuth's operator role and its admin
  screen (`workflow-ready-to-test.md`, Step 2; pushed). Nothing reads the setting; it is deleted from Railway once Jeff says. That
  admin screen is the start of point 1 below.
- The logo built into GeekAPI's code for one site (`SocialGraphicRenderer.LogoOf`) and the sizes per place
  (`SocialGraphicSize.For`): become data in `workflow-ready-to-test.md`, Step 2a (Phases D and E).
- Caller names in code: `NewsProxyController.cs:28,31` names `geek-news-aggregator` and `geek-crawler-news`.
- Consumer list in code: Geek-News-Aggregator `lib/news-service.ts:28`, `[geekApiBatchQueue(...)]`, added by the
  unpushed `f229fc9` in place of `NEWS_CONSUMERS`.

Direction, as discussed on 7 Dec:
1. GeekOAuth holds apps and services as data, with an admin screen.
2. The aggregator's members and consumers become data.
3. GeekAPI callers move to GeekOAuth `client_credentials`, so per-caller keys and `GEEK_API_CALLERS` go.

Decision for Jeff: how the first admin is set up.

## 2. News aggregator
Repos: `~/development/Geek-News-Aggregator` (Next.js, Vercel project `geek_news_aggregator`), GeekBackend (news
schema and routes), Geek-Crawler-v2 (`news` command).

Done: the Next.js rewrite (`b613be6`, `53d0307`, pushed); discovery and verification in `lib/news/`; the store path through
GeekAPI (`0118` and `0119` SQL, `NewsDbContext`, `NewsProxyController`); the batch queue on both sides (GeekRepository
`NewsController.cs`, crawler `d5696aa` to `1848c56`); the UTC date fix (`eeea2945`); Collect's limits
(`app/api/collect/route.ts`); one live run end to end on 6 Dec.

Open, in order:
1. **`f229fc9` is unpushed.** It hard-codes the consumer list, so rework it under section 1 before pushing.
2. **Deploy.** The app has no registered GeekOAuth client and its settings are unfinished. Then deploy on Vercel.
3. **The batch route accepts unverified articles.** `NewsController.cs:298-325` inserts without checking that each
   article was verified. Add the check.
4. **Database tests.** `NewsRoutesLiveTests.cs` has only the two refusal cases. The deploy log shows `0118` and `0119`
   applied with no error, but nobody has checked that the tables exist.
5. **M4: quotes, citations, schedule.** Not started; spec below. The old Railway cron no longer fits: the app is on
   Vercel and Collect is a button. Decide how M4 is started.
6. **Sources.** There are 43 feeds under `ai-news`; the target is 100 to 200.

Decisions for Jeff:
- The `geek-crawler-news` caller. The batch claim has never run without it, and under section 1 it becomes data, not a
  key.
- 316 refused articles are still `discovered`, and Collect skips URLs it has seen. Add a removal route, or leave them.
- Two test batches for `ai-news-test` are queued in production, and no route removes them.
- Cleanup: the aggregator's production key, and the `flow-test` and `ai-news` test data.
- One live check of `4419d109`: rescheduling a failed post's draft is refused while the failed post exists.

M4 spec (from the original plan; built in GeekAPI, `Services/ContentCreator`):
- **Selection:** the News Quote agent picks one verbatim, notable quote per source article from that run's stored
  `blocks`, paired with the source's `resolved_url`.
- **Verification:** before rendering, GeekAPI sends each quote and its source's `blocks` to the RAG library's
  `POST /v1/verify`. Curly quotes, dashes and non-breaking spaces are not folded. A failed quote halts that article
  and shows the mismatch for review: no silent drop, no retry.
- **Rendering:** the agent returns `{ "text", "citeUrl" }`, never tags. `SectionHtmlRenderer` alone renders it as
  `<blockquote cite="...">` with the source linked from its `citation` entry. An older `QuoteParagraph` exists from
  another feature (`ContentDocument.cs:85`); reconcile with it.
- **Parity:** every verified blockquote has exactly one `citation` entry, and a source with none is left out. Code builds
  the array from `NewsSource`; the model never writes it.
- **Entry shape:** `{"@type", "headline", "url", "datePublished", "author": [{"@type":"Person","name"}],
  "publisher": {"@type":"Organization","name","url"}}`. `@type` is `NewsArticle` for every NewsArticle subtype. A field
  the source did not publish is left out. A post with no entries is not published as a news post.

## 3. Sending posts
Manual release (6 Dec) is reversed. On 7 Dec Jeff decided that posts go out at their time again, with Release kept as
**Send now**.

**Live since 7 Dec 2026:**
- GeekBackend `e8c009c1` to `f76c7306`: the reverts that restore the timers, failure kinds and the Send now rules,
  migration 0121.
- Geek-Social-v2 `952da63`: the planner.
- There is no polling: one timer per post and one Meta status read per send.

**Left:**
- **Production checks:**
  - An image post goes out by itself.
  - A Reel is prepared 30 minutes ahead, then sent.
  - A post survives a deploy.
  - Send now sends at once.

  These run as part of `workflow-ready-to-test.md`, step 7.
- Telling the person by email or a notice when a post misses its time is not built; the planner shows it.

**Still true:**
- A failed post whose cause must be fixed is deleted and its draft scheduled again. GeekRepository refuses the schedule while
  it exists (`4419d109`). A missed or still-processing post can be sent again with Send now.
- For crawls, the operator's `news` command claiming a queued batch is how a batch starts (section 2).

The full design of the timed-posts work is in git history: `plans/redesign-demo-data.md` at `3d7f47b`, section 2.

## 4. Media server and its keys
Parts: the media server (`geek-social-vps/media/`, Node, no dependencies), transcription (`geek-social-vps/words/`,
Whisper `small`, started only under the work-mode lock), GeekAPI (signs upload tokens and decides deletes), and
Geek-Social-v2 (`/uploads`, the Electron uploader). It runs on the Hostinger VPS `2.24.101.90` behind Caddy at
`https://geek-media.geekatyourspot.com`. Runbook: `geek-social-vps/DEPLOY.md`.

Done: the media server code (94 tests); the fetch record (`1be3dfc`) and staging page (`15ce518`), both pushed; GeekAPI
upload tokens, `/media/staged`, the delete gate and `/internal/media-events`. On the VPS, Mongo is closed to the internet,
`/run/vps-workmode` exists, and the RAG compose file has the lock mount. GeekAPI's 6 Dec crash is fixed, and `/health`
returns 200.

**7 Dec: this is now Phase C of `workflow-ready-to-test.md`, Step 2a (Fix the Media Library).** The Media Library needs it:
until it runs, every media route answers 503 and a batch with Ads or carousels fails at the planner step. Two additions there:
the media server answers Chrome (CORS for the site's address only, Phase B), and its `.env` holds the site's address.

Open, in order:
1. **Keys off this Mac.** Nothing done yet: no GitHub secrets, no repo public-key file, and `~/media-keys` is still
   here.
   - Jeff first confirms four things: no other copies of the old keys; `gh auth status` can set secrets on
     `jmartinemployment/geek-social-v2`; `railway whoami` works; `ssh root@2.24.101.90` works.
   - Then, in one shell session from the repo root, every value going by stdin only:
     ```
     priv=$(openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -outform DER | base64 | tr -d '\n')
     pub=$(printf %s "$priv" | base64 -d | openssl pkey -inform DER -pubout -outform DER | base64 | tr -d '\n')
     key_a=$(openssl rand -base64 48 | tr -d '\n'); key_b=$(openssl rand -base64 48 | tr -d '\n')
     printf %s "$pub" > geek-social-vps/media-signing-public-key.txt
     printf %s "$priv"  | gh secret set MEDIA_SIGNING_KEY -R jmartinemployment/geek-social-v2
     printf %s "$key_a" | gh secret set MEDIA_KEY_A -R jmartinemployment/geek-social-v2
     printf %s "$key_b" | gh secret set MEDIA_KEY_B -R jmartinemployment/geek-social-v2
     R="-p de6ac613-03cf-401d-b01a-cadc6042deb5 -s a4a5d12c-6d54-4b5b-92ae-5339d7d94ee3 -e b264a128-d2ad-4989-970d-e85294f9b4dc"
     printf %s "$priv"  | railway variable set GEEK_API_MEDIA_SIGNING_KEY --stdin --skip-deploys $R
     printf %s "$key_a" | railway variable set GEEK_SOCIAL_MEDIA_API_KEY --stdin --skip-deploys $R
     printf %s "$key_b" | railway variable set GEEK_API_KEY_GEEK_SOCIAL_MEDIA --stdin --skip-deploys $R
     railway variable set GEEK_SOCIAL_MEDIA_URL=https://geek-media.geekatyourspot.com --skip-deploys $R
     printf 'GEEK_API_MEDIA_PUBLIC_KEY=%s\nGEEK_SOCIAL_MEDIA_API_KEY=%s\nGEEK_API_URL=https://api.geekatyourspot.com\nGEEK_API_KEY=%s\nSITE_ORIGIN=https://geek-social.geekatyourspot.com\n' "$pub" "$key_a" "$key_b" \
       | ssh root@2.24.101.90 'umask 077 && cat > /root/geek-social-media.env'
     unset priv pub key_a key_b; rm -rf ~/media-keys
     ```
   - Rewrite DEPLOY.md steps 1 to 3 to match, removing the clipboard, `rm -P` and `railway link` steps.
   - Then deploy GeekAPI once. Check that `GEEK_API_CALLERS` includes `geek-social-media` (names only), and remove
     `GEEK_API_MEDIA_PUBLIC_KEY` if it is set. Done when `/health` is 200 for 10 minutes with no "half set up" in the
     log.
   - Section 1 replaces the caller list and per-caller key later; until then they must match.
2. **The RAG deploy failed.** `af6df7f` is pushed, but its deploy (GitHub Actions run `47670728921`, 6 Dec 16:04 UTC)
   failed after 6 seconds, so the work-mode lock is probably not live. Find the cause and redeploy in a window; it
   restarts the RAG api. Then check RAG `/health` and `/var/run/vps-workmode/mode.lock`.
3. **VPS** (DEPLOY.md step 3): create `/srv/geek-social-media` (1000:1000, mode 700) and clone to `/opt/geek-social-v2`.
   `install -m 600 /root/geek-social-media.env /opt/geek-social-v2/geek-social-vps/.env && rm /root/geek-social-media.env`.
   Run `docker compose up -d --build`, and build `words` but don't start it.
4. **DNS and Caddy.** Add an A record `geek-media` → `2.24.101.90` at Namecheap; there is none yet. Add a `geek-media`
   block to `/docker/rag-caddy/Caddyfile`, comparing with `Geek-Crawler-Rag/deploy/Caddyfile` first. Fix DEPLOY.md step
   4, which says `media` instead of `geek-media`. Done when
   `curl -s https://geek-media.geekatyourspot.com/health` returns `{"ok":true}`.
5. **`/uploads` with real files.** Check one file in each state (not saved, in use by a run, in a draft, in a post,
   unused, nothing needs it). Delete must appear only where GeekAPI would accept it.
6. **Live checks.**
   - One Shorts cut and one transcription, with the lock held.
   - One Reel fetched by Meta through `/m/{token}`, and one YouTube push.
   - After `words` has transcribed one real video, retire the OpenCut-AI container `geek-social-vps-words-1`
     (port 8421).
7. **Operations:** a backup policy for `/srv/geek-social-media`, a disk-free alert below `MIN_FREE_BYTES` (15 GB by
   default), and the update routine written down with an owner (`git pull && docker compose up -d --build`, plus
   `create --build words` when `words/` changes). A second machine runs the routine once.

Decisions for Jeff:
- **Socket proxy.** `POST: "0"` in `geek-social-vps/compose.yml` likely blocks `words` from starting and stopping, and
  `POST: "1"` would also open create and exec. Test on the VPS, then decide.
- **Failed downloads.** Should the person see a failed download's reason? (a) GeekAPI reads the file's record when a
  post fails; (b) the media server sends a failure report; or (c) keep Meta's error only.
- **Failed uploads.** Should they be reported to GeekAPI? Today only `media_stored` is.
- **RAG secrets.** The VPS compose file holds them in plain text: the Mongo password, `API_KEY`,
  `INDEX_STATUS_WEBHOOK_KEY` and `SKILL_SNAPSHOT_SIGNING_KEY`. You declined rotation for now. When it happens, change
  GeekAPI's copies at the same time.

Traps:
- Don't print env blocks or compose files that hold secrets; check names and line counts.
- The auto-mode classifier blocks some VPS writes mid-change. Make each change one whole write, and report a block
  rather than working around it.
- Geek-Crawler-Rag has uncommitted changes that aren't ours; commit only the files you name.
- Its README wrongly says a push does not deploy.
- In `geek-social-vps/media`, run `npm test`, not bare `node --test`.

## 5. The redesign demo (paused)
https://claude.ai/artifact/NfYmZ4KQRkiJmXX8MWBdi8 shows made-up data. The app is the work (`workflow-ready-to-test.md`).
If it's taken up again once Jeff's real data is complete, take one snapshot through the app, never the database:
- Read the signed-in pages with the Claude in Chrome extension.
- Read `/api/runs/<id>/steps` and `/article` as JSON.
- Replace the demo's data arrays, then republish to the same URL.

## Connected accounts gone from the Accounts page (found 8 Dec 2026)
- Accounts Jeff connected in November were stored in the first GeekSocial store: `geek_social.social_accounts` (migration 0043)
  and `geek_social.business_connections` (0093), with YouTube in 0099.
- On 2 Dec Geek-Social-v2 got a new store, `geek_repurposing.social_accounts` (0105), moved on 3 Dec to
  `geek_publishing.social_accounts` (0113). No migration copied the old connections into it, and `geek_social` was never dropped.
- Geek-Social-v2's Accounts page reads only the new table (`/api/publishing/accounts` → `SocialAccountRepository`), so the old
  connections stopped showing. They were left behind, not deleted. GeekAPI's log from 6 Dec on shows only reads of the account
  list: no connect and no disconnect.
- Not yet checked: whether the old rows are still there (only through GeekAPI), and whether their tokens could be carried over
  (they were encrypted for the old store, and LinkedIn's last 60 days). Reconnecting each account on the Accounts page puts it in
  the new store.
