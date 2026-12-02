import "server-only";
import { NextResponse } from "next/server";
import { errorText } from "@/lib/errors";

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/*
 * A Route Handler cannot render a React page, so this is one small HTML document with its own stylesheet, in the site's
 * navy and orange.
 */
const STYLE = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#012840;color:#fff}
.bar{height:4rem;background:#fff;border-bottom:1px solid rgba(0,0,0,.1)}
.bar .in,.hero .in,.foot .in{width:100%;max-width:1140px;margin:0 auto;padding:0 1rem}
.bar .in{height:100%;display:flex;align-items:center}
.bar img{display:block;width:116px;height:48px}
.hero{flex:1;display:flex;align-items:center;padding:3rem 0}
h1{margin:0;font-size:clamp(2.25rem,7vw,3.75rem);line-height:1;font-weight:800}
h1 span{color:#c83803}
p{margin:.75rem 0 0;font-size:1.125rem;max-width:42rem}
.btn{display:inline-block;margin-top:2rem;padding:.5rem 1rem;background:#c83803;color:#fff;border-radius:.25rem;text-decoration:none;font-weight:600}
.btn:hover{background:#8c4e2a}
a:focus-visible{outline:3px solid #fff;outline-offset:3px}
.foot{padding:1.5rem 0;border-top:1px solid rgba(255,255,255,.1);font-size:.75rem;color:#bdf2f2}
`;

/**
 * A page saying what went wrong with sign-in and offering another try. The message is always shown: a failed sign-in is
 * never turned into a redirect that looks like it worked. `detail` can carry text from GeekOAuth, so it is escaped.
 */
export function authFailurePage(title: string, detail: unknown, status: number, retryHref = "/api/auth/login"): NextResponse {
  const message = typeof detail === "string" ? detail : errorText(detail);
  const words = title.trim().split(/\s+/);
  const cut = Math.ceil(words.length / 2);
  const first = escapeHtml(words.slice(0, cut).join(" "));
  const second = escapeHtml(words.slice(cut).join(" "));
  const heading = second ? `${first} <span>${second}</span>` : `<span>${first}</span>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} | Geek-Social-v2</title><link rel="icon" href="/favicon.gif" type="image/gif"><style>${STYLE}</style></head><body><header class="bar"><div class="in"><a href="/" aria-label="Geek-Social-v2 home"><img src="/GeekAtYourSpot.svg" alt="Geek @ Your Spot logo" width="116" height="48"></a></div></header><main class="hero"><div class="in"><h1>${heading}</h1><p>${escapeHtml(message)}</p><a class="btn" href="${escapeHtml(retryHref)}">Try again</a></div></main><footer class="foot"><div class="in">&copy; Geek @ Your Spot LLC</div></footer></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
