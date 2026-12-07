/**
 * GET/PUT api/workspace/library: the workspace's Media Library, the folder the person chose in the app, as they chose it, and the
 * identity of the drive it is on. Every computer the person signs in on uses the same one. A type only, so browser code may name it.
 */
export interface MediaLibraryLocation {
  location: string;
  volumeId: string;
  setAt: string;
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
