# Geek-Social-v2

Turns one source into a long-form article, a LinkedIn post, a LinkedIn carousel and a video script. GeekAPI's agents write
each piece and its judge (code) checks every limit, quote and link before the drafts reach the planner. This repo is the web
app, a client of GeekAPI: the runs and their drafts are Content Creator's (`GeekAPI/Services/ContentCreator/MultiAgent`,
`api/geek-content-creator`, schema `content_creator`), and posts and connected accounts are Publishing's
(`GeekAPI/Services/Publishing`, `api/publishing`, schema `geek_publishing`). Scheduling a draft copies it into a post.

The browser never calls GeekAPI and never holds a token. This app's server signs in with GeekOAuth (public client
`geek-social-v2`, PKCE), keeps the tokens in encrypted HttpOnly cookies, calls GeekAPI as the signed-in person, and relays
GeekAPI's hubs (`/hubs/workflow-realtime` for runs and drafts, `/hubs/publishing` for posts) to the browser as Server-Sent
Events (`/api/live`).

The site is `https://geek-social.geekatyourspot.com`, in two halves (`lib/site-areas.ts`). The home page and the marketing pages
are public: no sign-in, no app, and open to search engines. The app (`/runs`, `/planner`, `/ctas`, `/uploads`, `/accounts`,
`/welcome`) is behind sign-in, and `app/robots.ts` and the `X-Robots-Tag` header keep crawlers out of it, out of `/api` and off
`/signed-out`. The Geek-Social-v2 app (`electron/`) is a window that shows the signed-in half, opening at `/runs`, and is where
videos are uploaded: on Uploads, the page asks GeekAPI for an upload ticket as the signed-in person and hands it to the app,
which sends the chosen file from the computer to the media server. In an ordinary browser the site works the same, except that
Uploads lists the files and offers no upload. The app is built into its installer with `npm run make` in `electron/`.

## Settings

Every one is required; the server will not start or build without them, and names each one that is wrong.

| Variable | What it is |
|---|---|
| `OAUTH_ISSUER_URL` | GeekOAuth's issuer, e.g. `https://auth.geekatyourspot.com` |
| `OAUTH_CLIENT_ID` | `geek-social-v2` |
| `OAUTH_REDIRECT_URI` | This app's callback: `https://geek-social.geekatyourspot.com/api/auth/callback`, or `http://localhost:3008/api/auth/callback` locally |
| `SESSION_SECRET` | At least 32 characters; encrypts the session and sign-in cookies. Changing it signs everyone out |
| `GEEK_API_URL` | GeekAPI's origin, e.g. `https://api.geekatyourspot.com`. Read on the server only |

http is accepted only for localhost. GeekOAuth registers `localhost:3008` for this client, so the dev server runs there.

## Commands

```bash
npm run dev        # http://localhost:3008
npm run build      # next build, then checks /api/live ships with SignalR's Node transports
npm run typecheck  # route types, then tsc
npm run lint
npm test           # node's test runner: sign-in against a stand-in GeekOAuth, the proxy, sessions, live updates, source rules
```

`test/source-rules.test.ts` holds the standing rules: no polling, no browser storage, no form that posts the page back, no
Markdown, one `dangerouslySetInnerHTML` (the article GeekAPI rendered), and no server module reachable from browser code.
