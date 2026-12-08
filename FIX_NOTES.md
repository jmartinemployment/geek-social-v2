# Fix notes: Meta's "URL Blocked" when connecting Facebook (8 Dec 2026)

## What was wrong

Connecting Facebook on the Accounts page stopped at Meta with "URL Blocked: This redirect failed because the redirect URI is not
whitelisted". Jeff's Meta app (Facebook Login for Business) has Strict Mode on, and its only Valid OAuth Redirect URI is
`https://geek-social.geekatyourspot.com/connect/meta/callback`, the address the first GeekSocial app used. GeekAPI sent
`{GEEK_SOCIAL_V2_APP_URL}/accounts/callback/facebook` instead (`PublishingPlatformSettings.RedirectFor`). Strict Mode accepts only an
exact match, so Meta refused it. LinkedIn and Google check the same way, so the other connects would have failed for the same reason.

## The redirect addresses the first GeekSocial app used

All of them are on `https://geek-social.geekatyourspot.com`, the first app's origin, which it took from its own sign-in callback.

| Network and app | Kinds of account in Geek-Social-v2 | Redirect address |
|---|---|---|
| Meta app, Facebook Login for Business | `facebook` and `instagram` | `https://geek-social.geekatyourspot.com/connect/meta/callback` |
| LinkedIn Pages app | `linkedin_organization` | `https://geek-social.geekatyourspot.com/connect/linkedin/callback` |
| LinkedIn profile app | `linkedin_member` | `https://geek-social.geekatyourspot.com/connect/linkedin-profile/callback` |
| Google OAuth client (YouTube) | `youtube` | `https://geek-social.geekatyourspot.com/connect/youtube/callback` |

Where this comes from:

- The first app's `src/lib/social/connect.ts` (`META_CALLBACK_PATH` and each network's `callbackPath`), its `src/lib/server/meta-redirect.ts`
  and `connect-redirect.ts`, and its README section "Addresses to register".
- GeekBackend's `docs/GEEK-SOCIAL-API.md`: the start and complete steps for each network name these exact addresses, and "In the Meta
  app" lists the Meta one as the Valid OAuth Redirect URI.
- The first app's git history. Only these four paths ever appear, and none was renamed: the Meta one since `6c4e79b`, LinkedIn Pages and
  YouTube since `dd8a6d3`, and the LinkedIn profile since `aa82326` (1 Dec). The Instagram plan (`5ad2c05`) records from Jeff's
  screenshot that Meta's Instagram configuration lists the same Meta address.
- Google Business Profile: the first app never connected it, and no redirect address for it exists in that repo, its history or
  GeekBackend's GeekSocial routes. Geek-Social-v2 does not connect it either.

How the first app told Facebook and Instagram apart: it did not need to. It had one Meta connect, "Connect a Facebook Page". Its
completion stored every Page the login granted and, for each Page with a linked Instagram professional account, a second account with
platform `instagram` and the Page's token (`docs/GEEK-SOCIAL-API.md`, "Instagram comes with the Page login"). Its state carried no
platform. Geek-Social-v2 has a separate Facebook connect and Instagram connect, so its callback must learn which one came back.

## What changed

### GeekBackend, `b3a920cb`

- `PublishingPlatformSettings.CallbackOf` maps each kind of account to the callback in the table above, and `RedirectFor` builds
  `{GEEK_SOCIAL_V2_APP_URL}/connect/{callback}/callback` from it. The sign-in address and the code's exchange both take the address from
  there, so the exchange always sends the same `redirect_uri` as the sign-in did.
- A new route, `POST api/publishing/accounts/callbacks/{callback}/complete`, finishes a sign-in at one of those callbacks. GeekAPI
  reads the platform from the state it signed when the connection started (`ConnectStateSigner.PlatformOf`). The state already carried
  the platform, signed with HMAC-SHA256 under `PUBLISHING_STATE_KEY`; the platform is now read back only after every check passes: the
  signature is GeekAPI's, nothing was altered, it is within its 15 minutes, and it was started from the same workspace. The platform must
  be one that returns to that callback, or nothing is exchanged. The existing completion then reads the same state again with every check.
  The answer names the platform, so a later choice of Pages is made for Facebook or Instagram as it was started.
- The routes under `api/publishing/accounts/{platform}/connect/...` are unchanged.
- At start GeekAPI logs the callback addresses it sends, which are not secret: "Connected accounts return to these addresses, registered
  with each platform's app by the first GeekSocial app: ...".

### Geek-Social-v2, `c5219bf`

- New routes at the registered addresses: `/connect/meta/callback`, `/connect/linkedin/callback`, `/connect/linkedin-profile/callback` and
  `/connect/youtube/callback`. Each one finishes the connect as `/accounts/callback/{platform}` does, keeps the result for the Accounts page
  and sends the browser there. Their shared code is `lib/server/connect-callback.ts`.
- `/accounts/callback/{platform}` keeps working, on the same shared code.
- `/connect` is a signed-in area like `/accounts`: `proxy.ts` renews the session there, and a return with no session goes to sign-in and
  comes back with its code and state. Crawlers are kept out of it. No other `/connect` route existed in this app.
- The Electron app needs no change. It decides what stays in its window by origin, and a network's sign-in opens in the computer's
  browser as before.

### Order of the pushes

Geek-Social-v2 was pushed first, so the new pages existed before GeekAPI sent anyone to them. GeekBackend was pushed after it. A connect
started in the minutes before GeekAPI's deploy carries the old address and fails; starting it again works.

### Checks run

- GeekBackend: `dotnet build` with 0 errors; `GeekBackend.Tests` 6,920 passed, 0 failed (15 of them new).
- Geek-Social-v2: `npm run typecheck`, `npm run lint`, `npm test` (264 passed, 0 failed, 10 of them new) and `npm run build` with its
  postbuild check, all passing. The build ran with the placeholder values from `test/set-env.ts` in a temporary `.env.production.local`,
  deleted afterwards.
- Not checked: a real connect against Meta, LinkedIn or Google, which only a signed-in person can do. Railway's value of
  `GEEK_SOCIAL_V2_APP_URL` was not read.

## Jeff's steps for this fix

1. **Register nothing new.** Do not add any redirect address to Meta, LinkedIn or Google. Geek-Social-v2 now uses the addresses the first
   GeekSocial app registered. If any `/accounts/callback/...` address was added after the earlier note below, nothing uses it any more; it
   can stay or be removed.
2. **Read GeekAPI's log after its deploy.** Find "Connected accounts return to these addresses". Every address in it should begin with
   `https://geek-social.geekatyourspot.com/connect/`. If it begins with anything else, `GEEK_SOCIAL_V2_APP_URL` on GeekAPI is not exactly
   `https://geek-social.geekatyourspot.com`, and the networks will refuse the address until it is.
3. **Connect Facebook again** on the Accounts page, then Instagram, the LinkedIn Page, the LinkedIn profile and YouTube.

Only the Meta registration was confirmed by Jeff. The LinkedIn and Google addresses are the ones the first app's README and GeekAPI's docs
say were registered; their consoles were not looked at. If LinkedIn or Google refuses the address, that registration is the one to check.

# Fix notes: connected accounts gone from the Accounts page, and LinkedIn profile "not configured" (8 Dec 2026)

## What was wrong

1. Every panel on geek-social.geekatyourspot.com/accounts says "No ... is connected", although accounts were connected before.
2. The LinkedIn profile panel says it is not configured, because GeekAPI on Railway has no `GEEK_SOCIAL_LINKEDIN_MEMBER_CLIENT_ID` and
   `GEEK_SOCIAL_LINKEDIN_MEMBER_CLIENT_SECRET`.

## Root cause

### 1. The accounts: most likely they were connected in the first GeekSocial app, whose store Geek-Social-v2 never reads

Confidence: medium to high (about 70%). It was not checked against the database: this computer has no database credentials
(`GeekBackend/.env` and `.env.local` are empty), and Railway was not read, as instructed. The next deploy's log settles it (Step 1
below).

- Until 3 Dec, geek-social.geekatyourspot.com was the first GeekSocial app (`~/development/geek-social`). Its `/accounts` page, with
  a LinkedIn profile button added on 1 Dec (`aa82326`), kept accounts in `geek_social.social_accounts` and
  `geek_social.business_connections` (migrations 0043, 0093, 0099), keyed by GeekSocial's own tenants.
- On 3 Dec the address moved to Geek-Social-v2 (GeekOAuth `e314507`: "GeekSocial's first web app is being retired and gives up
  geek-social.geekatyourspot.com"). Geek-Social-v2's `/accounts` reads only `geek_publishing.social_accounts`
  (`PublishingAccountsController.List` to `SocialAccountRepository.ListAsync`). That table was created on 2 Dec as
  `geek_repurposing.social_accounts` (0105) and moved on 3 Dec (0113). No migration copies anything from `geek_social` into it.
- So the same address now shows a different, newer store. The old rows were left behind, not deleted. `plans/open-work.md` reached
  the same finding on 8 Dec, and GeekAPI's log from 6 Dec showed only reads of the account list, no connect and no disconnect.

A second cause would look exactly the same, and I could not rule it out (about 25%): **signed in under a different GeekOAuth account.**
`plans/workflow-ready-to-test.md` (Step 2) says that on 7 Dec Jeff, signed in, saw no projects because the old RAG owner setting
named another account, and that GeekOAuth's admin screen is "where Jeff sees his accounts". Both stores key accounts by the GeekOAuth
user id, and since 5 Dec (`efcca2f`) `/welcome` silently makes a new, empty workspace for any sign-in that has none. A sign-in under
another account therefore shows empty panels too.

Ruled out, with evidence:

- **The `REPURPOSING_*` to `PUBLISHING_*` rename (`46c681c1`, 3 Dec).** If GeekAPI were missing `PUBLISHING_ENCRYPTION_KEY`,
  `PUBLISHING_STATE_KEY` or `GEEK_SOCIAL_V2_APP_URL`, the page would show "Connected accounts are not set up yet" instead of the
  panels, and a half set would stop GeekAPI from starting. The panels render, so all three are set and readable. Listing accounts
  never decrypts a token, so a wrong key cannot hide rows either.
- **The tenant to workspace rename (`e8f75a35`, migration 0113).** It moved the tables with `SET SCHEMA` and `RENAME COLUMN`, so the
  rows and their ids were kept (a workspace id is the old tenant id), and the tokens' bound data (`id|platform|account`) did not change.
- **Deletion.** No code deletes accounts in bulk. Only Disconnect deletes, one row at a time.
- **GeekOAuth's 7 Dec rebuild.** It added two-factor, phone, name fields and roles. It did not recreate the users table and added no
  outside sign-in provider, so existing user ids did not change. A separately registered account does have its own id (see above).

### 2. LinkedIn profile: the variable names did not change in code

Confidence that code did not lose them: high. `git log -S` and `-G` in GeekBackend find `GEEK_SOCIAL_LINKEDIN_MEMBER_CLIENT_ID` and
`..._SECRET` only in `cb0b8b45` (1 Dec), where they were introduced; nothing renamed or removed them since. The API notes written that
day say LinkedIn had "not yet been run against the real networks". Whether they were set on Railway and later removed, or set on
another service, cannot be told from the code. Railway's own history for GeekAPI's variables is the place to look.

## Changes

### GeekBackend, `2f2d52c3`

- **Fallback for the old names.** `PublishingPlatformSettings` reads `PUBLISHING_ENCRYPTION_KEY`, `PUBLISHING_STATE_KEY` and
  `PUBLISHING_META_LOGIN_CONFIG_ID` first, and `REPURPOSING_ENCRYPTION_KEY`, `REPURPOSING_STATE_KEY` and
  `REPURPOSING_META_LOGIN_CONFIG_ID` only when the new name is unset. When both token-key settings are set with different values, the
  old one's keys whose ids the new one lacks still open the tokens they sealed; the new one's first key seals. An old name can never
  stop a start that works today: if reading it would leave the settings half set, it is left unread and reported.
- **GeekAPI start line.** "Connected accounts at GeekAPI's start: set up True/False; token keys loaded ...; state key loaded ...; web app
  address set ...; Meta app set ...; Meta login configuration set ...; LinkedIn Pages app set ...; LinkedIn profile app set ...; YouTube
  app set ...". Yes or no and a key count only, never a value. Then a warning for each old `REPURPOSING_*` name still set.
- **GeekRepository start line.** Read only, once after start: how many accounts Geek-Social-v2's store holds, needing reconnecting, in
  how many workspaces, how many the operator's workspace holds, and how many are still in the first GeekSocial store. Then one line
  per GeekOAuth user id that holds accounts in either store (or is the operator), with counts. Ids and counts only, never a name or
  token. A failure is only a warning.
- **No silent second workspace for the operator.** A sign-up by someone holding the operator role is refused with 409 and a reason
  when the operator's workspace already belongs to another sign-in. GeekRepository now logs each workspace it makes, with its owner id.
- `GeekAPI/.env.example` lists the connected-account variables (names only).

### Geek-Social-v2

- `a51313d`: `/welcome` used to take every 409 as "another tab made the workspace" and go on to `/post`, which would loop with the
  new refusal. It now reads the workspace again and shows GeekAPI's reason when there is none.
- `b4b9356`: screenshots. Jeff's six screenshots of Geek-Social's own screens are committed. The other 23 (02 to 24 from 7 Dec) are
  other companies' screens (Sprout Social, Zoho, Sked, Buffer, Vista Social, Hootsuite, and frames of a YouTube video), catalogued in
  `docs/design-references/README.md`. This repo's own rule (`.gitignore`, that README) is that other companies' screens are never
  committed because the GitHub repo is public, so they are listed in `.gitignore` and stay on this computer. Nothing is left
  untracked. To publish them anyway, delete the two `plans/screenshots` lines from `.gitignore` and commit the folder.
- This file, in the commit after `b4b9356`.

### Checks run

- GeekBackend: `dotnet build` with 0 errors; `GeekBackend.Tests` 6,899 passed, 0 failed (six of them new). The Docker-backed
  integration tests were not run (Docker is not running here). The GeekRepository start report's SQL was reviewed but not run
  against a database.
- Geek-Social-v2: `npm run typecheck`, `npm test` (254 passed) and `npm run build` with its postbuild check, all passing. The build
  ran with the placeholder values from `test/set-env.ts` in a temporary `.env.production.local`, deleted afterwards, because this
  computer has no web app environment.
- No `.env` or secret file was committed.

## Jeff's steps

1. **Read the log after the deploy.** Both services deploy from this push.
   - GeekRepository: find "Connected accounts at GeekRepository's start" and the "Connected accounts of GeekOAuth user" lines below it.
     If Geek-Social-v2's store holds 0 and the first store holds some, the cause is the first one above. If Geek-Social-v2's store holds
     accounts under a user that is not the operator's, they were connected under another GeekOAuth account.
   - GeekAPI: find "Connected accounts at GeekAPI's start". "LinkedIn profile app set False" confirms item 2. Any warning naming a
     `REPURPOSING_*` variable tells you what to rename in step 2.
2. **Railway, GeekAPI service, variables.**
   - Set `GEEK_SOCIAL_LINKEDIN_MEMBER_CLIENT_ID` and `GEEK_SOCIAL_LINKEDIN_MEMBER_CLIENT_SECRET` together, in one change. They come from
     the LinkedIn app that has "Share on LinkedIn" and "Sign In with LinkedIn using OpenID Connect" (Auth tab). This is a different app
     from the Pages app. Setting only one of the two stops GeekAPI from starting.
   - If the log says a `REPURPOSING_*` name "was read", add the same value under its `PUBLISHING_*` name, then delete the old one. If
     it says "still set ... with the same value", delete the old one. If it says "with a different value", keep it until every account
     is reconnected, then delete it.
   - Optional: look in Railway's history for GeekAPI's variables to see whether the LinkedIn profile pair was ever set there.
3. **Redirect addresses: register nothing.** This step used to say to register `/accounts/callback/...` addresses with each network.
   That was wrong and is withdrawn. Geek-Social-v2 now returns to the addresses the first GeekSocial app registered, which are listed in
   "Meta's URL Blocked when connecting Facebook" at the top of this file.
4. **Reconnect on the Accounts page,** signed in with the GeekOAuth account that holds the operator role: the Facebook Page, the
   Instagram account, the LinkedIn Page, the LinkedIn profile (after step 2) and the YouTube channel. The old tokens are not carried
   over: they are sealed under GeekSocial's key in another format, and LinkedIn's last only 60 days, so reconnecting is the way.
5. **If a reconnect says "That account is connected to another workspace. Disconnect it there first."**, the account sits under
   another GeekOAuth sign-in. Sign in with that account (GeekOAuth's admin screen lists them), disconnect it there, then sign back in
   with the operator account and connect it again.
6. Later, once everything is reconnected, the first GeekSocial store (`geek_social`) can be retired. Nothing in this change touches it.
