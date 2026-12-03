/** Where the app's window goes and where a file is sent. None of these is a secret. */

/** The website the window shows once the app is installed. */
export const WEBSITE = "https://geek-social.geekatyourspot.com";

/** The website while it is developed on this computer (`npm run dev`, port 3008). Only an app that is not packaged shows it. */
export const DEV_WEBSITE = "http://localhost:3008";

/** GeekOAuth: the website sends the window here to sign in, and GeekOAuth sends it back. */
export const AUTH_ORIGIN = "https://auth.geekatyourspot.com";

/** The one address a file is ever sent to. GeekAPI names it in each upload ticket, and a ticket that names another is refused. */
export const MEDIA_UPLOAD = "https://media.geekatyourspot.com/upload";

/**
 * Where the window opens: the app behind sign-in, not the public home page. The website's marketing pages need no sign-in and no
 * app; the window is for the signed-in part, so it opens on the page a sign-in lands on (the website's `DEFAULT_RETURN_TO`), and
 * the website asks for sign-in first when there is none.
 */
export const START_PATH = "/runs";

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
