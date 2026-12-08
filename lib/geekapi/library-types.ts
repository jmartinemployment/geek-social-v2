/**
 * GET/PUT api/workspace/library: the workspace's Media Library, the folder the person chose in the app, as they chose it, and the
 * identity of the drive it is on. Every computer the person signs in on uses the same one. A type only, so browser code may name it.
 */
export interface MediaLibraryLocation {
  location: string;
  volumeId: string;
  setAt: string;
  /** The folder inside the library the person chose for their logos, such as "Images/Logos"; null until chosen. */
  logosFolder?: string | null;
}

/** The two colours a logo comes in: white for dark backgrounds (today's Ads are navy), black for light ones. */
export const LOGO_COLOURS = ["white", "black"] as const;
export type LogoColour = (typeof LOGO_COLOURS)[number];

/** GET api/workspace/logos: which stored file is each colour's logo (plans/workflow-ready-to-test.md Step 2a, Phase D). */
export interface WorkspaceLogo {
  colour: LogoColour;
  mediaId: string;
  fileName: string;
  contentType: string;
  chosenAt: string;
}

/**
 * GET api/workspace/account-rules: what is posted to one kind of account must be (plans/workflow-ready-to-test.md Step 2a, Phase E):
 * the Ad's size, format and logo (null for a kind that takes no Ad) and the logo's own size and format. `edited` is the workspace's own
 * rule; otherwise the published default.
 */
export interface AccountRule {
  accountKind: string;
  adWidth: number | null;
  adHeight: number | null;
  adFormat: "jpeg" | "png" | null;
  adLogo: "white" | "black" | null;
  logoWidth: number;
  logoHeight: number;
  logoFormat: "png" | "jpeg";
  edited: boolean;
  updatedAt: string;
}

export type AccountRuleChange = Omit<AccountRule, "accountKind" | "edited" | "updatedAt">;
