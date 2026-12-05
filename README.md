# GeekSocial Operator UI (`geek-social`)

## Overview
* **Purpose:** Multi-tenant operator dashboard and inbox for GeekSocial, which runs inside `GeekAPI`. Monitors comments on connected social accounts, uses AI to classify comments and draft replies, holds drafts for human approval, and publishes link posts.
* **Architecture:** Stateless Next.js frontend with no database and no stored platform credentials of its own.
* **Reference Docs:**
  * **API Contract:** `GeekBackend/docs/GEEK-SOCIAL-API.md`
  * **Roadmap:** `plans/geek-social-roadmap-2026-11-18.md` (Revision 3, frozen 2026-11-18)
  * **Scope & Pricing:** `GeekBackend/docs/GEEKSOCIAL-SCOPE.md`, `GeekBackend/docs/market-research-2026-11-18/`, `plans/geek-social-competitor-pricing-2026-11-18.md`

---

## Core Domain & Status
* **Platforms:**
  * **Built in `GeekAPI`:** Facebook Pages, Instagram, LinkedIn (Company Pages & Profiles), and YouTube. *(LinkedIn and YouTube have not yet been tested against live networks.)*
  * **Planned Connectors:** Google Business Profile, X, TikTok, and Pinterest.
  * **Deferred:** Nextdoor (lacks automated publishing; handling deferred until all other connectors ship).
  * **Connection Model:** GeekSocial owns the developer app on each network; tenants connect via OAuth sign-in.
* **AI Provider:** Configurable in `GeekAPI` via `LlmProviders__DefaultProvider` (Anthropic, OpenAI, Gemini, Perplexity, or Groq, with no default). Only `/activity` displays provider, model, key status, and platform clearance; all other screens refer generically to "the AI provider."
* **Billing (Unbuilt):** Planned as a paid SaaS using PayPal (modeled on `GeekBackend/docs/Geek-Receptionist.md`). Currently, `/welcome` provisions a free tenant for any signed-in user.

---

## Routes & Pages
*All status codes and reviewer rules map to plain-English copy in `src/lib/social/words.ts`.*

| Path | Function |
| :--- | :--- |
| `/` | **Inbox:** View drafts by tab (`Pending`, `For a person`, `Refused`, `Rejected`, `Approved and held`, `Sent`, `Failed`). Actions: Edit (explicit `Save`), Approve and send, Send, Reject. |
| `/comments` | **Unhandled Comments:** View comments that did not become drafts (`Held`, `Failed`, `Waiting`, `No reply needed`). Actions: Run again, Like. |
| `/accounts` | **Connections:** Connect Facebook Page, LinkedIn Profile/Page, or YouTube channel. Toggle `Pause sends` (explicit `Save`) and `Resync`. Auto-sending is disabled; all replies require human approval. |
| `/connect/[platform]/callback` | **OAuth Callbacks:** Handles returns for `meta`, `linkedin`, `linkedin-profile`, and `youtube` and completes linking with `GeekAPI`. |
| `/posts` | **Link Posts:** Suggest copy, edit, publish link posts, and view published posts. |
| `/activity` | **Status & Audit:** Tenant-specific comment/draft counts, 30-day failures, active AI provider/clearance, Meta settings, send limits, and global GeekSocial failures. |

---

## Authentication & `GeekAPI` Integration
* **OAuth Flow (BFF Pattern):**
  * Uses GeekOAuth Authorization Code with PKCE (`S256`) as confidential client `geek-social` (`openid-client` and `jose`, no Auth.js).
  * `/api/auth/login` and `/api/auth/register` generate PKCE verifier, state, and nonce in a short-lived encrypted cookie (10-minute TTL for sign-in; 1-hour TTL for sign-up).
  * `/api/auth/register` redirects to GeekOAuth's `/Account/Register` with the `/connect/authorize` request as `returnUrl` so users can register, confirm email, and complete sign-in.
  * `/api/auth/callback` validates state, exchanges the code, verifies the ID token against GeekOAuth's JWKS, and stores the session in a chunked, encrypted `HttpOnly`, `SameSite=Lax` cookie (`gs_session.0`, `.1`, etc.). No tokens reach client-side JavaScript.
  * `/api/auth/logout` (`POST` via same-origin `fetch`, never a form post) clears cookies and returns `{ redirectTo }` for GeekOAuth's `end_session_endpoint`.
* **Session Renewal:**
  * `src/proxy.ts` refreshes access tokens before page renders and saves rotated refresh tokens.
  * `fetchWithAuth()` (`src/lib/api-client.ts`) handles token renewal and a single `401` retry in Route Handlers/Server Actions, deduplicating concurrent refresh requests.
  * `invalid_grant` terminates the session; transient network errors preserve the session and notify the user. `verifySession()` (`src/lib/dal.ts`) re-verifies sessions on Server Component reads.
* **REST Calls:**
  * The browser never calls `GeekAPI` directly, and there is no REST proxy route.
  * Server Components and Server Actions call `<GeekAPI>/api/social/<path>` using the server-side Bearer token with scopes: `openid profile email roles offline_access geeksocial.manage`.
* **Real-Time Updates (SignalR → SSE):**
  * The server connects to `<GeekAPI>/hubs/social-realtime` via SignalR (WebSockets + Bearer token) and forwards events (`draftChanged`, `commentChanged`, `accountChanged`) to the browser over SSE (`/api/live-updates`).
  * Browser `EventSource` sends only cookies; pages re-fetch updated items via REST upon receiving an event. No timer polling is used.
  * The stream closes every ~280 seconds to reconnect with a refreshed token. `401`/`403` stops the stream with a reason, and disconnects show a banner across all pages.

---

## UI & UX Behavior
* **No Full-Page Reloads:** Every write action (`approve`, `edit`, `reject`, `publish`, `sign out`) executes via `fetch` to a route. Automated tests fail if any `<form>` uses `action` or `method`. Full navigations occur only during OAuth redirects (sign-in, registration, and session logout).
* **Loading States:** Card-shaped skeleton loaders with screen-reader text.
* **Notifications:** Non-blocking toasts rendered outside the page layout. Success toasts auto-dismiss; error toasts persist until dismissed. Actionable errors also display inline at the point of failure.
* **Optimistic UI (Strict Boundaries):**
  * **Allowed:** Rejecting a draft updates the UI immediately, reverting to server state (or prior state with `"may have been rejected"`) if the request fails.
  * **Forbidden:** `Approve`, `Send`, `Publish`, and `Pause sends` must never update optimistically because they trigger external side effects or alter live sending behavior.

---

## Environment Variables
*The five required variables are validated at build and server startup—missing or malformed values fail fast and name the variable without printing secret values. Generate secrets with `openssl rand -base64 32` (see `.env.example` for `.env.local` setup).*

| Name | Requirement | Description |
| :--- | :--- | :--- |
| `OAUTH_ISSUER_URL` | Required | GeekOAuth issuer URL (e.g., `https://geekatyourspot.com`; requires `https` outside `localhost`). |
| `OAUTH_CLIENT_ID` | Required | Confidential client ID (`geek-social`). |
| `OAUTH_CLIENT_SECRET` | Required | Server-only secret (min 16 characters; matches `GEEK_SOCIAL_CLIENT_SECRET` in GeekOAuth). |
| `OAUTH_REDIRECT_URI` | Required | Callback URL (`<origin>/api/auth/callback`); must match a registered URI on the client. Its origin also derives `<origin>/signed-out`. |
| `SESSION_SECRET` | Required | Encryption key for session and sign-in cookies (min 32 characters; rotating invalidates all active sessions). |
| `NEXT_PUBLIC_GEEK_API_URL` | Optional | Base URL for `GeekAPI` REST calls and SignalR hub (defaults to `https://geekatyourspot.com`). |

---

## OAuth Redirect Registration
* **GeekOAuth (`geek-social` client — confidential, PKCE required, seeded when `GEEK_SOCIAL_CLIENT_SECRET` is configured):**

| Environment | Redirect URI | Post-Logout Redirect URI |
| :--- | :--- | :--- |
| **Production** | `https://geekatyourspot.com` | `https://geekatyourspot.com` |
| **Local** | `http://localhost:3006/api/auth/callback` | `http://localhost:3006/signed-out` |

* **Social Platform Apps:** Register `<origin>/connect/[platform]/callback` for each environment above, where `<origin>` is derived server-side from `OAUTH_REDIRECT_URI`:
  * **Meta:** `/connect/meta/callback`
  * **LinkedIn (Company Pages):** `/connect/linkedin/callback`
  * **LinkedIn (Profile):** `/connect/linkedin-profile/callback`
  * **YouTube:** `/connect/youtube/callback`
* **CORS & Security Notes:**
  * `GeekAPI` does not need this app's origins in its CORS allowlist because all browser requests go through the Next.js server and `/api/live-updates`.
  * **Do not register `https://vercel.app`:** That domain belongs to an unrelated third-party site, not this project (this project's Vercel domains are `geek-social-coral.vercel.app` and `https://geekatyourspot.com`). See `AUDIT.md`.
