/**
 * What the window and the main process say to each other. Nothing else crosses, and never a token, a path or an address: the
 * window knows a chosen file by an id the main process made up, and a link by its name.
 */
export const CHANNEL = {
  signInState: "sign-in:state",
  signInStart: "sign-in:start",
  signInCancel: "sign-in:cancel",
  signInChanged: "sign-in:changed",
  signOut: "sign-in:out",
  fileChoose: "file:choose",
  uploadStart: "upload:start",
  uploadCancel: "upload:cancel",
  uploadProgress: "upload:progress",
  linkOpen: "link:open",
} as const;

/** The channels the main process tells the window on. The window asks on every other one. */
export const TOLD: readonly string[] = [CHANNEL.signInChanged, CHANNEL.uploadProgress];

export type SignInState =
  | { kind: "signed-out"; why: string | null }
  | { kind: "waiting" }
  /** `name` is null when GeekOAuth gave none. `warning` says what went wrong with a sign-in that still works. */
  | { kind: "signed-in"; name: string | null; warning: string | null }
  | { kind: "locked"; why: string };

/** Whether a sign-in was begun. Its result arrives as a new state. */
export type StartAnswer = { kind: "finished" } | { kind: "refused"; why: string };

export type VideoType = "video/mp4" | "video/quicktime" | "video/webm";

/** A file the person chose, as the window sees it: its name, never where it is. */
export interface ChosenFile {
  readonly id: string;
  readonly name: string;
  readonly bytes: number;
  readonly type: VideoType;
}

export type ChooseAnswer = { kind: "chosen"; file: ChosenFile } | { kind: "cancelled" } | { kind: "refused"; why: string };

/** How far an upload has got. "confirming" is every byte sent and the media server not yet answered: it is not an upload. */
export type UploadProgress = { phase: "asking" } | { phase: "waiting" } | { phase: "sending"; percent: number } | { phase: "confirming" };

/** "uploaded" is said only when the media server answered 201 for this file, with every byte of it. */
export type UploadOutcome = { kind: "uploaded"; name: string; bytes: number } | { kind: "failed"; why: string } | { kind: "cancelled"; why: string };

/** The external pages the window may ask to open, by name. Their addresses are the main process's. */
export const LINK_NAMES = ["uploads"] as const;
export type LinkName = (typeof LINK_NAMES)[number];

/** What the window may ask for. */
export interface UploaderApi {
  signIn: {
    state: () => Promise<SignInState>;
    start: () => Promise<StartAnswer>;
    cancel: () => Promise<void>;
    out: () => Promise<void>;
    onChanged: (listener: (state: SignInState) => void) => () => void;
  };
  file: {
    choose: () => Promise<ChooseAnswer>;
  };
  upload: {
    start: (fileId: string) => Promise<UploadOutcome>;
    cancel: () => Promise<void>;
    onProgress: (listener: (progress: UploadProgress) => void) => () => void;
  };
  openLink: (name: LinkName) => Promise<void>;
}
