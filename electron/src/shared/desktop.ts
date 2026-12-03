/**
 * What the website, shown in the app's window, and the app's main process say to each other. Nothing else crosses, and never a
 * path: the website knows a chosen file by an id the main process made up. The upload ticket crosses once, from the website, which
 * got it from GeekAPI as the signed-in person, to the main process, which sends the file with it.
 */
export const CHANNEL = {
  fileChoose: "file:choose",
  uploadStart: "upload:start",
  uploadCancel: "upload:cancel",
  uploadProgress: "upload:progress",
} as const;

/** The channels the main process tells the website on. The website asks on every other one. */
export const TOLD: readonly string[] = [CHANNEL.uploadProgress];

export type VideoType = "video/mp4" | "video/quicktime" | "video/webm";

/** A file the person chose, as the website sees it: its name, never where it is. */
export interface ChosenFile {
  readonly id: string;
  readonly name: string;
  readonly bytes: number;
  readonly type: VideoType;
}

export type ChooseAnswer = { kind: "chosen"; file: ChosenFile } | { kind: "cancelled" } | { kind: "refused"; why: string };

/** What GeekAPI gave the website for one upload: the file's id, where it goes, the token that lets it in, until when, and how big. */
export interface UploadTicket {
  readonly mediaId: string;
  readonly uploadUrl: string;
  readonly token: string;
  readonly expiresAt: string;
  readonly maxBytes: number;
}

/** How far an upload has got. "confirming" is every byte sent and the media server not yet answered: it is not an upload. */
export type UploadProgress = { phase: "waiting" } | { phase: "sending"; percent: number } | { phase: "confirming" };

/** "uploaded" is said only when the media server answered 201 for this file, with every byte of it. */
export type UploadOutcome = { kind: "uploaded"; mediaId: string; name: string; bytes: number } | { kind: "failed"; why: string } | { kind: "cancelled"; why: string };

/** What the website may ask of the app, as `window.geekSocialApp`. */
export interface GeekSocialApp {
  chooseVideo: () => Promise<ChooseAnswer>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<UploadOutcome>;
  cancel: () => Promise<void>;
  /** Hears each change in the upload's progress. The function it returns stops the listening. */
  onProgress: (listener: (progress: UploadProgress) => void) => () => void;
}
