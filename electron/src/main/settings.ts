/** Where the app's window goes and where a file is sent. None of these is a secret. */

/** The website the window shows once the app is installed. */
export const WEBSITE = "https://geek-social.geekatyourspot.com";

/** The website while it is developed on this computer (`npm run dev`, port 3008). Only an app that is not packaged shows it. */
export const DEV_WEBSITE = "http://localhost:3008";

/** GeekOAuth: the website sends the window here to sign in, and GeekOAuth sends it back. */
export const AUTH_ORIGIN = "https://auth.geekatyourspot.com";

/** The one address a file is ever sent to. GeekAPI names it in each upload ticket, and a ticket that names another is refused. */
export const MEDIA_UPLOAD = "https://geek-media.geekatyourspot.com/upload";

/** The media server's origin: the one place a staged file is ever fetched from, to be saved into the Media Library. */
export const MEDIA_ORIGIN = new URL(MEDIA_UPLOAD).origin;

/** The name of the app's own file, under its userData folder, of the library folders chosen on this computer and the files saved. */
export const LIBRARY_SETTINGS_FILE = "media-library.json";

/**
 * Where the window opens: the website's welcome route, which asks for sign-in when there is none and then sends the person where the
 * website decides (the dashboard today), not the public home page. So a change to where the app starts arrives with the website,
 * never with a new copy of the app (plans/workflow-ready-to-test.md Step 2a, "How the window gets changes").
 */
export const START_PATH = "/welcome";

/** The website this app shows: the installed one, or the one on this computer while the app is not packaged. */
export function websiteOf(packaged: boolean): string {
  return packaged ? WEBSITE : DEV_WEBSITE;
}

/** The address the window opens at. */
export function startOf(packaged: boolean): string {
  return new URL(START_PATH, websiteOf(packaged)).href;
}

/** Whether an address is the media server's upload address, exactly. */
export function isMediaUpload(address: string): boolean {
  return address === MEDIA_UPLOAD;
}

/**
 * Whether an address is one of the media server's signed fetch addresses, `/m/{token}`, exactly: https, the media server's origin
 * with no port, name or password, a path of one token shaped as a JWT, and no query or fragment.
 */
export function isMediaFetch(address: string): boolean {
  if (address.length > 8400 || !URL.canParse(address)) return false;
  const url = new URL(address);
  return url.href === address && url.origin === MEDIA_ORIGIN && url.username === "" && url.password === "" && url.search === "" && url.hash === "" && /^\/m\/[\w-]+\.[\w-]+\.[\w-]+$/.test(url.pathname);
}
