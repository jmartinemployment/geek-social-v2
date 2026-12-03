import { AUTH_ORIGIN, websiteOf } from "./settings.ts";

/** Where a move the window was asked to make ends: in the window, in the computer's browser, or nowhere. */
export type Move = "stay" | "browser" | "refuse";

/** An address that parses and carries no name or password, or null. */
function parse(address: string): URL | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return url.username === "" && url.password === "" ? url : null;
}

/** The origins the window may show: the website and GeekOAuth. */
export function windowOrigins(packaged: boolean): readonly string[] {
  return [websiteOf(packaged), AUTH_ORIGIN];
}

/**
 * Where the window goes when it is asked to load `address`: a navigation, the redirect of one (the sign-in's 302s), or a frame's
 * navigation. The website's and GeekOAuth's own pages stay in the window. Any other https address opens in the computer's browser,
 * but only when the main frame asked: a frame inside the page that tries to leave is refused, and nothing is opened. Plain http
 * stays only as the website on this computer while the app is not packaged; any other http, and any other scheme, is refused.
 */
export function decide(address: string, { packaged, mainFrame }: { packaged: boolean; mainFrame: boolean }): Move {
  const url = parse(address);
  if (!url) return "refuse";
  if (windowOrigins(packaged).includes(url.origin)) return "stay";
  if (!mainFrame) return "refuse";
  return url.protocol === "https:" ? "browser" : "refuse";
}

/**
 * A new window the page asked for (a `target=_blank` link, `window.open`). The app never opens a second window: an https address
 * opens in the computer's browser, as does the website on this computer while the app is not packaged; anything else is refused.
 */
export function decideNewWindow(address: string, packaged: boolean): Exclude<Move, "stay"> {
  const url = parse(address);
  if (!url) return "refuse";
  if (url.protocol === "https:") return "browser";
  return !packaged && url.origin === websiteOf(false) ? "browser" : "refuse";
}

/**
 * Whether a page may have a permission. Only the website, and only to write to the clipboard: the Planner copies a draft's text
 * for pasting into LinkedIn. GeekOAuth's pages, and every other permission (camera, microphone, location, notifications), are
 * refused.
 */
export function allowPermission(permission: string, address: string, packaged: boolean): boolean {
  const url = parse(address);
  return permission === "clipboard-sanitized-write" && url !== null && url.origin === websiteOf(packaged);
}

/**
 * Whether the window may make a request to `address`. Only to the website's and GeekOAuth's origins; while the app is not packaged,
 * also the website's hot reload on this computer and DevTools' own pages. The website loads nothing from anywhere else; a page that
 * comes to need another origin has it named here, and until then its request fails where it can be seen.
 */
export function allowRequest(address: string, packaged: boolean): boolean {
  const url = parse(address);
  if (!url) return false;
  if (windowOrigins(packaged).includes(url.origin)) return true;
  if (packaged) return false;
  if (url.protocol === "ws:" && url.host === new URL(websiteOf(false)).host) return true;
  return url.protocol === "devtools:" || url.protocol === "chrome-extension:";
}
