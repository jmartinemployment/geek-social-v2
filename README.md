# Geek-Social-v2

The signed-in app for planning and publishing social content. A run produces drafts; you schedule them to connected accounts; the files they go out with are kept on the media server and in your Media Library.

## What it does

- **Accounts:** connect LinkedIn (a company page or your profile), a Facebook Page, Instagram and YouTube. You sign in on each platform's own page. GeekAPI keeps the access, encrypted; this app never sees it.
- **Runs:** AI runs that produce drafts. Once every piece of a run has passed, its drafts appear in the planner.
- **Planner:** schedule a text post, a graphic, a carousel or a Short through one or more connected accounts. Articles, scripts and ads are copied out.
- **Media Server (`/uploads`):** the files your posts go out with. Each stays until it is saved to your Media Library and nothing waiting needs it.
- **Media Library (`/library`):** a folder on your own drive, the permanent home of every file. Geek-Social never deletes or renames anything in it.

## Layout

- `app/(app)/`: signed-in pages (accounts, ctas, dashboard, library, planner, runs, uploads).
- `app/api/`: sign-in routes (`auth/`), the live stream (`live/`), and draft and run files (`drafts/[id]/`, `runs/[id]/`).
- `app/(app)/connect/{meta,linkedin,linkedin-profile,youtube}/callback`: where each network sends the browser back after its sign-in. These are the redirect addresses the first GeekSocial app registered with each network's app, and GeekAPI sends them. Facebook and Instagram share Meta's; GeekAPI reads which one from the state it signed.
- `app/(app)/accounts/callback/[platform]`: the address GeekAPI sent before, kept working.
- `lib/geekapi/`: calls to GeekAPI, server-side only.
- `lib/server/`: the SignalR connection to GeekAPI (`hub-bridge.ts`) and the connect results.
- `lib/live-protocol.ts`: the messages the live stream forwards.
- `proxy.ts`: renews the session's access token before each render.
- `electron/`: a desktop app that uploads from the person's computer to the media server. Its own package.
- `geek-social-vps/media/`: the media server, a Node service that runs on a VPS through `docker compose`. Its own package, with deployment notes in `geek-social-vps/DEPLOY.md`.
- `plans/`: planning documents. Not tracked by git.

## How it talks to other services

- The app has no database. Server code calls GeekAPI with the signed-in person's token. The browser talks only to this app.
- Live updates: `/api/live` relays GeekAPI's hub messages (`/hubs/workflow-realtime` and `/hubs/publishing`) to the browser as server-sent events. Messages carry ids and states only, and pages read the changed item again. Nothing polls.
- Postgres and polling rules are set in the GeekBackend repo, in `AGENTS.md`: "Nothing reaches Postgres except GeekRepository" and "Realtime progress (no polling)".

## Setup

1. `npm install`
2. Create `.env.local` with the variables below.
3. `npm run dev`, then open http://localhost:3008.

| Name | Requirement |
| :--- | :--- |
| `OAUTH_ISSUER_URL` | GeekOAuth's issuer, over https, with no trailing slash. |
| `OAUTH_CLIENT_ID` | The public client's id, `geek-social-v2`. There is no client secret. |
| `OAUTH_REDIRECT_URI` | This app's callback. It must end in `/api/auth/callback` and carry no query. |
| `SESSION_SECRET` | At least 32 characters. Encrypts the session cookies. Rotating it signs everyone out. |
| `GEEK_API_URL` | GeekAPI's origin. Read on the server only. |

Startup fails and names any variable that is missing or malformed.

The dev server runs on port 3008 (`package.json`), but the callback registered with GeekOAuth must match the port you use. Check which one is registered before you sign in locally.

## Commands

- `npm run dev`: development server on port 3008.
- `npm run build`: production build. Its `postbuild` step fails the build if the live route's SignalR dependencies are missing from the traced files.
- `npm run start`: serves the build on port 3008.
- `npm run typecheck`: `next typegen` and `tsc --noEmit`.
- `npm run lint`: ESLint.
- `npm test`: every test suite.
- One test file: `node --import ./test/hooks.mjs --import tsx --test lib/staging.test.ts`. The hooks stub `server-only`, so server modules load in plain Node.

## Other packages

- **Electron (`electron/`):** `npm run start` builds and launches it. `npm test`, `npm run typecheck` and `npm run lint` are its own.
- **Media server (`geek-social-vps/media/`):** `npm test`. Don't run bare `node --test` there, because it picks up a fixture and reports a failure.
