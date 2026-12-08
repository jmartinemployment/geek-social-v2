<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Where the media server runs

(The block above, between the `nextjs-agent-rules` markers, is written by `next dev`; keep notes outside it.)

**Jeff, 8 Dec 2026, verbatim: "The media server (geek-media.geekatyourspot.com) runs on the Hostinger VPS at 2.24.101.90, never on
Railway or Vercel."** Where the VPS was first written: `geek-social-vps/compose.yml` and `geek-social-vps/DEPLOY.md` (`da6806a`, 2 Dec
2026); `plans/media-server.md` (`f53a26b`, 6 Dec 2026; merged into `plans/open-work.md` section 4 on 7 Dec, original at `58f3c38`);
`plans/workflow-ready-to-test.md` Step 2a, Phase C (7 Dec 2026). The Railway copy made on 8 Dec 2026 is off (`DEPLOY.md`, "As deployed").
