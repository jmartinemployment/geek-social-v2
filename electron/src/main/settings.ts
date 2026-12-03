import type { LinkName } from "../shared/desktop.ts";

/** Where the app signs in, what it calls, and what it opens. None of these is a secret, and none of them reaches the window. */
export const ISSUER = new URL("https://auth.geekatyourspot.com/");
export const CLIENT_ID = "geek-social-v2";
export const SCOPE = "openid profile offline_access geek-social-v2.manage";
/** GeekOAuth sends the browser back to this path on any free port of 127.0.0.1, and to no other path or host. */
export const CALLBACK_PATH = "/api/auth/callback";

export const GEEKAPI = "https://api.geekatyourspot.com";
export const UPLOAD_TOKENS = `${GEEKAPI}/api/repurposing/media/upload-tokens`;

/** The one address a file is ever sent to. GeekAPI names it in each upload ticket, and a ticket that names another is refused. */
export const MEDIA_UPLOAD = "https://media.geekatyourspot.com/upload";

/** The link the web app's Uploads page opens the uploader with. It only opens or focuses the app. */
export const DEEP_LINK_SCHEME = "geek-social-v2-uploader";

const WEBSITE = "https://geek-social-v2.geekatyourspot.com";

/** The pages outside the app it may open in the person's browser, and no other. */
export const LINKS: Readonly<Record<LinkName, string>> = {
  uploads: `${WEBSITE}/uploads`,
};

/** Whether an address is the media server's upload address, exactly. */
export function isMediaUpload(address: string): boolean {
  return address === MEDIA_UPLOAD;
}

/** Whether an address is one of the listed pages, exactly. */
export function isListedLink(address: string): boolean {
  return Object.values(LINKS).includes(address);
}

/** Whether an address is on GeekOAuth itself, over https, with no name or password in it. Only these are opened to sign in. */
export function isOnIssuer(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const url = new URL(address);
  return url.protocol === "https:" && url.origin === ISSUER.origin && url.username === "" && url.password === "";
}
