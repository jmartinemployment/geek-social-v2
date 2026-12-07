/**
 * The page the window shows when the website cannot be loaded (plans/workflow-ready-to-test.md Step 2a, "How the window gets
 * changes"): a small page of the app's own instead of a blank window, saying to check the connection, with Reload taking the window
 * to its start again. It is one fixed page per start address, so the window's request policy allows exactly it and nothing else.
 */

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The page, as a data address, for a window that starts at `start`. */
export function unreachablePage(start: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Geek-Social-v2</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f6f7f9; color: #0b162a; }
  @media (prefers-color-scheme: dark) { body { background: #16181d; color: #e8eaee; } }
  main { max-width: 28rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.25rem; margin: 0 0 0.5rem; }
  a { display: inline-block; margin-top: 1rem; padding: 0.5rem 1.25rem; border-radius: 3px; background: #c83803; color: #fff; text-decoration: none; font-weight: 600; }
</style>
</head>
<body>
<main>
<h1>Can't reach Geek-Social-v2</h1>
<p>Check the internet connection, then Reload.</p>
<a href="${escape(start)}">Reload</a>
</main>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** Chromium's codes for a load stopped on purpose: replaced by another (-3) or refused by the window's own policy (-20). */
const NOT_UNREACHABLE = new Set([-3, -20]);

/** Whether a failed load is the website being out of reach: the main frame's, not one stopped on purpose, and not this page's own. */
export function showsUnreachable(failure: { errorCode: number; isMainFrame: boolean; address: string }, page: string): boolean {
  return failure.isMainFrame && !NOT_UNREACHABLE.has(failure.errorCode) && failure.address !== page;
}
