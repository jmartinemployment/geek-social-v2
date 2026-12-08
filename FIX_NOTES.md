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
3. **Redirect addresses.** Each network sends the person back to `{GEEK_SOCIAL_V2_APP_URL}/accounts/callback/{platform}`. With the
   site at https://geek-social.geekatyourspot.com, register:
   - LinkedIn profile app, Auth tab, Authorized redirect URLs: `https://geek-social.geekatyourspot.com/accounts/callback/linkedin_member`
   - LinkedIn Pages app: `https://geek-social.geekatyourspot.com/accounts/callback/linkedin_organization`
   - Google Cloud OAuth client (YouTube): `https://geek-social.geekatyourspot.com/accounts/callback/youtube`
   - Meta app, Facebook Login for Business, Valid OAuth Redirect URIs:
     `https://geek-social.geekatyourspot.com/accounts/callback/facebook` and `https://geek-social.geekatyourspot.com/accounts/callback/instagram`

   The first GeekSocial app returned to other addresses, so these may not be registered yet.
4. **Reconnect on the Accounts page,** signed in with the GeekOAuth account that holds the operator role: the Facebook Page, the
   Instagram account, the LinkedIn Page, the LinkedIn profile (after step 2) and the YouTube channel. The old tokens are not carried
   over: they are sealed under GeekSocial's key in another format, and LinkedIn's last only 60 days, so reconnecting is the way.
5. **If a reconnect says "That account is connected to another workspace. Disconnect it there first."**, the account sits under
   another GeekOAuth sign-in. Sign in with that account (GeekOAuth's admin screen lists them), disconnect it there, then sign back in
   with the operator account and connect it again.
6. Later, once everything is reconnected, the first GeekSocial store (`geek_social`) can be retired. Nothing in this change touches it.
