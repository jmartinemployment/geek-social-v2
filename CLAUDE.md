# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- Dev server: `npm run dev` (port 3008).
- Build: `npm run build`. Its `postbuild` step (`scripts/check-live-trace.mjs`) fails the build if the live route's SignalR dependencies are missing from the traced files.
- Start: `npm run start` (port 3008).
- Typecheck: `npm run typecheck` (`next typegen` then `tsc --noEmit`).
- Lint: `npm run lint`.
- All tests: `npm test`.
- One test file: `node --import ./test/hooks.mjs --import tsx --test lib/staging.test.ts`. The hooks stub `server-only`, so server modules load in plain Node.
- Electron app (`electron/`, its own package): `npm run start` builds and launches it; `npm test` runs `src/**/*.test.ts`.
- Media server (`geek-social-vps/media/`, its own package, no dependencies): `npm test`. Do not run bare `node --test` there: it picks up `test/fixtures/fake-ffmpeg.js` and reports a failure.

## Architecture

- Next.js App Router. Signed-in pages live under `app/(app)/`: accounts, ctas, dashboard, library, planner, post (`post`, ready for new pieces, and `post/[id]`, an earlier one), and uploads (the Media Server page). Sign-in and sign-up routes are under `app/api/auth/`.
- This app has no database. Server code in `lib/geekapi/` calls GeekAPI with the signed-in person's token. Browser code does not call GeekAPI directly.
- Live updates: `app/api/live` is a server-sent-events route. `lib/server/hub-bridge.ts` holds a SignalR connection to GeekAPI with the person's token, and `lib/live-protocol.ts` forwards the messages from `/hubs/workflow-realtime` and `/hubs/publishing`. Messages carry ids and states only, and the page reads the changed item again. Nothing polls.
- Sessions: `proxy.ts` runs before each render, renews the access token, and sets the cookies on the same request. Session code is in `lib/session.ts` and `lib/session-renewal.ts`.
- Media: the files live on a separate Node service, `geek-social-vps/media/`, which runs on a VPS through `docker compose`. It is not run from this repo. The Electron app uploads from the person's computer to it.
- `plans/` holds planning documents, tracked in git; `plans/workflow-ready-to-test.md` is the plan of record. `plans/screenshots/` holds the screenshots Jeff pastes. Geek-Social's own screens are committed; other companies' screens are listed in `.gitignore` and stay on this computer, because the repo is public.

## Rules that apply here

These rules live in other repos. Read them before changing data or status code.

- Postgres: nothing outside GeekRepository connects to Postgres directly. Every call goes through GeekAPI. See `/Users/jeffmartin/development/GeekBackend/AGENTS.md`, "Nothing reaches Postgres except GeekRepository".
- Status: it is pushed over SignalR, never polled on a timer. See the same file, "Realtime progress (no polling)".
- Content Creator: this app and Content Creator (`content-creator-v2`) are two ways to do the same thing over identical, interchangeable
  GeekAPI methods (the Content Creator and Social Media routes, or shared code). Data missing in one is missing in the other; whatever
  can be seen or edited in one can be seen or edited in the other, such as a project's brief. This app does that work in its own
  screens through those methods. It never opens or links to the Content Creator application, and a link out is never a substitute
  (Jeff, 8 Dec 2026: "Identical...two ways to do the same thing").

## Notes on existing docs

- `README.md` is out of date. It refers to `src/` paths, which this repo does not have, and to a `social-realtime` hub. The code uses `app/` and `lib/`, the `workflow-realtime` and `publishing` hubs, and `GEEK_API_URL` (`lib/env.ts`). Treat the README as stale until it is updated.
- The dev server runs on port 3008 (`package.json`), but the README lists `localhost:3006` for the OAuth callbacks. Confirm which port is registered before relying on either.

## Git (local rule)

- Commit every change directly on `main`, with the attribution lines. Run the build and tests first when they apply.
- Do not use `git stash`, git branches (creating, switching or merging feature branches) or git worktrees.
- If a change can't be committed yet, say so; don't park it in a stash or a branch.
