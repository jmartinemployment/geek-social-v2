# Geek-Social-v2

The signed-in Next.js app for creating, planning, reviewing, and publishing social content. Create and schedule posts manually in the Calendar, or run AI repurposing workflows from your projects, pages, videos, or text.

## What it does

- **Post (`/post`):** launch AI repurposing runs and inspect earlier runs and outputs.
- **Videos (`/videos`):** turn crawled tool pages into long-form YouTube videos and 9:16 Shorts.
- **Calendar (`/planner`):** create and schedule manual posts (`New post`), view posts and drafts by week, month, or list, approve, edit, reschedule, or Send now.
- **Smart Queues (`/queues`):** weekly posting slots and evergreen recycling into Calendar approval.
- **Analytics (`/analytics`):** cross-platform metrics, strategy reports, best times, and PDF exports.
- **Inbox (`/inbox`):** unified comment queue, assignments, collision locks, and approved replies.
- **Ideas (`/ideas`):** trend and competitor listening queue with one-click repurposing.
- **Brand Brain (`/brand`):** brand profile, copy policy rules, design tokens, and verified facts.
- **Team (`/team`):** workspace members and role permissions.
- **Media Library (`/library`):** a folder on your own drive, the permanent home of every original file. Geek-Social never deletes or renames anything in it.
- **Media Server (`/uploads`):** staged files waiting to be posted on the VPS media server (`geek-media.geekatyourspot.com`).
- **CTA Library (`/ctas`):** calls to action a run may close an article on.
- **Accounts (`/accounts`):** connect LinkedIn (company page or profile), Facebook Page, Instagram, Google Business Profile, and YouTube.

## Layout

- `app/(app)/`: signed-in pages (accounts, analytics, brand, ctas, dashboard, ideas, inbox, library, planner, post, queues, team, uploads, videos).
- `app/(app)/connect/{meta,linkedin,linkedin-profile,youtube}/callback`: OAuth return pages for each connected network.
- `app/api/`: sign-in routes (`auth/`), live event stream (`live/`), draft media proxies (`drafts/[id]/`), analytics PDF (`analytics/report.pdf`), client review proxies (`review/[token]/`), run outputs (`runs/[id]/`), and video media (`videos/media/[mediaId]`).
- `components/`: shared UI and section client components.
- `lib/geekapi/`: server-side clients calling GeekAPI with the signed-in person's token.
- `lib/server/`: SignalR bridge (`hub-bridge.ts`) and connect callback helpers.
- `lib/live-protocol.ts`: forwarded SignalR events for `/hubs/workflow-realtime` and `/hubs/publishing`.
- `proxy.ts`: renews the session's access token before each render.
- `electron/`: desktop helper app that uploads from the person's computer to the media server.
- `geek-social-vps/media/`: VPS media server package (no dependencies), deployed with `docker compose` (see `geek-social-vps/DEPLOY.md`).
- `plans/`: planning documents tracked in git (`plans/workflow-ready-to-test.md` is the plan of record).

## How it talks to other services

- This app has no database. Server code calls GeekAPI (`GEEK_API_URL`) with the signed-in person's token. Browser code never calls GeekAPI directly.
- Live updates: `/api/live` relays GeekAPI's SignalR hub messages (`/hubs/workflow-realtime` and `/hubs/publishing`) to the browser as server-sent events. Nothing polls.
- Postgres and polling rules live in `GeekBackend/AGENTS.md`: "Nothing reaches Postgres except GeekRepository" and "Realtime progress (no polling)".

## Setup

1. `npm install`
2. Create `.env.local` with the variables below.
3. `npm run dev`, then open `http://localhost:3008`.

| Name | Requirement |
| :--- | :--- |
| `OAUTH_ISSUER_URL` | GeekOAuth's issuer, over https, with no trailing slash. |
| `OAUTH_CLIENT_ID` | The public client's id, `geek-social-v2`. There is no client secret. |
| `OAUTH_REDIRECT_URI` | This app's callback. Must end in `/api/auth/callback` and carry no query. |
| `SESSION_SECRET` | At least 32 characters. Encrypts the session cookies. Rotating it signs everyone out. |
| `GEEK_API_URL` | GeekAPI's origin. Read on the server only. |

Startup fails and names any variable that is missing or malformed.

## Commands

- `npm run dev`: development server on port 3008.
- `npm run build`: production build (runs `scripts/check-live-trace.mjs` in `postbuild`).
- `npm run start`: serves the production build on port 3008.
- `npm run typecheck`: `next typegen && tsc --noEmit`.
- `npm run lint`: ESLint.
- `npm test`: runs all unit and component tests.
- One test file: `node --import ./test/hooks.mjs --import tsx --test components/planner/NewPostDialog.test.tsx`.

## Other packages

- **Electron (`electron/`):** `npm run start` builds and launches it.
- **Media server (`geek-social-vps/media/`):** `npm test` (do not run bare `node --test`, which picks up a fixture).
