/**
 * What the website, shown in the app's window, and the app's main process say to each other. Nothing else crosses, and never a
 * file's path: the website knows a chosen or listed file by an id the main process made up, and a library file also by its
 * `libraryName`, its place below the library's location. The one path that crosses is the library's location itself, which the
 * person chose in the app's folder window and GeekAPI keeps as the workspace's setting. The upload ticket crosses once, from the
 * website, which got it from GeekAPI as the signed-in person, to the main process, which sends the file with it.
 */
export const CHANNEL = {
  fileChoose: "file:choose",
  uploadStart: "upload:start",
  uploadCancel: "upload:cancel",
  uploadProgress: "upload:progress",
  libraryChooseLocation: "library:choose-location",
  libraryCheck: "library:check",
  libraryList: "library:list",
  libraryChoose: "library:choose",
  librarySave: "library:save",
  libraryWrite: "library:write",
  libraryChooseFolder: "library:choose-folder",
  libraryWatch: "library:watch",
  libraryUnwatch: "library:unwatch",
  libraryChange: "library:change",
} as const;

/** The channels the main process tells the website on. The website asks on every other one. */
export const TOLD: readonly string[] = [CHANNEL.uploadProgress, CHANNEL.libraryChange];

export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/gif", "image/svg+xml"] as const;
/** Every kind of file staging takes. */
export const MEDIA_TYPES = [...VIDEO_TYPES, ...IMAGE_TYPES, "application/pdf"] as const;

export type VideoType = (typeof VIDEO_TYPES)[number];
export type ImageType = (typeof IMAGE_TYPES)[number];
export type MediaType = VideoType | ImageType | "application/pdf";
export type MediaKind = "video" | "image" | "pdf";

/** A file the person chose, as the website sees it: its name, never where it is. */
export interface ChosenFile {
  readonly id: string;
  readonly name: string;
  readonly bytes: number;
  readonly type: MediaType;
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

/** The folders below the location. Post-History is Jeff's own and is never read or written. */
/** Logos holds the logo files: white and black, SVG first (plans/workflow-ready-to-test.md Step 2a, Phase D). */
export const LIBRARY_FOLDERS = ["video", "Images", "Documents", "Ads", "Logos"] as const;
export type LibraryFolder = (typeof LIBRARY_FOLDERS)[number];
/** Where the app saves a file GeekAPI lists as unsaved (its `folder`). */
export const SAVE_FOLDERS = ["video", "video/shorts", "Images", "Images/Post graphics", "Documents", "Documents/Carousels"] as const;
export type SaveFolder = (typeof SAVE_FOLDERS)[number];

/** The library's folder as the person chose it in the app's folder window, and the identity of the drive it is on. */
export interface LibraryLocation {
  readonly location: string;
  readonly volumeId: string;
}
export type LocationAnswer = { kind: "chosen"; location: LibraryLocation } | { kind: "cancelled" } | { kind: "refused"; why: string };
/** "missing": the drive is out, the folder is gone, another drive is mounted at that path, or this computer never chose it. */
export type LibraryState = { kind: "here" } | { kind: "missing"; why: string };

export interface LibraryFile {
  /** Made by the app from the file's path, size and date: 32 lowercase hex characters, never the path. */
  readonly id: string;
  /** Its path below the location, "/"-separated, as GeekAPI's library_name. */
  readonly libraryName: string;
  readonly name: string;
  readonly kind: MediaKind;
  readonly type: MediaType;
  readonly bytes: number;
  /** ISO 8601. */
  readonly modifiedAt: string;
}
export type ListAnswer = { kind: "listed"; files: readonly LibraryFile[] } | { kind: "missing"; why: string };

/**
 * One file GeekAPI lists as unsaved, to be saved into the library. A save is done once per `mediaId`: asked again, it answers the
 * `libraryName` it saved the file as, as long as that file is still there at its size, and writes nothing.
 */
export interface SaveRequest {
  readonly mediaId: string;
  readonly fetchUrl: string;
  readonly folder: SaveFolder;
  readonly name: string;
  readonly contentType: MediaType;
}
export type SaveAnswer = { kind: "saved"; libraryName: string } | { kind: "missing"; why: string } | { kind: "failed"; why: string };

/**
 * A folder inside the library the person chose (the logos folder; Jeff, 8 Dec 2026: "Change how the logo folder is chosen"): its path
 * below the location, "/"-separated, such as "Images/Logos". Only a folder inside the library, in one of the folders the app reads,
 * is answered as chosen.
 */
export type FolderAnswer = { kind: "chosen"; folder: string } | { kind: "cancelled" } | { kind: "refused"; why: string };
/** The types a file the website made may be. */
export const WRITTEN_TYPES = ["image/png", "image/jpeg"] as const;
/** The most bytes one file the website made may be. */
export const MAX_WRITTEN_BYTES = 20 * 1024 * 1024;

/**
 * A file the website made, to be written into the library: under its name, or a numbered one beside it, never over another file. Its
 * answer is a save's: "saved" with the name it was written under.
 */
export interface WriteRequest {
  /** The logos folder the person chose, such as "Images/Logos". */
  readonly folder: string;
  readonly name: string;
  readonly contentType: (typeof WRITTEN_TYPES)[number];
  readonly bytes: Uint8Array;
}

/** "files": a file was added, changed or removed under the location. "drive": its drive may have come or gone; check again. */
export type LibraryChange = { kind: "files" } | { kind: "drive" };

/** What the main process tells on `CHANNEL.libraryChange`: a change, for the one watch that asked. */
export interface ToldChange {
  readonly watchId: string;
  readonly change: LibraryChange;
}

/** What the website may ask of the app, as `window.geekSocialApp`. */
export interface GeekSocialApp {
  /** The system's file picker, for every kind of file staging takes. */
  chooseMedia: () => Promise<ChooseAnswer>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<UploadOutcome>;
  cancel: () => Promise<void>;
  /** Hears each change in the upload's progress. The function it returns stops the listening. */
  onProgress: (listener: (progress: UploadProgress) => void) => () => void;
  library: {
    chooseLocation: () => Promise<LocationAnswer>;
    check: (location: LibraryLocation) => Promise<LibraryState>;
    list: (location: LibraryLocation, folder: LibraryFolder) => Promise<ListAnswer>;
    /** Makes a listed file the one to upload, exactly as chooseMedia does; the page then asks GeekAPI for a ticket with its libraryName. */
    choose: (location: LibraryLocation, fileId: string) => Promise<ChooseAnswer>;
    save: (location: LibraryLocation, request: SaveRequest) => Promise<SaveAnswer>;
    /** Writes a file the website made (an account's logo file) into the library. */
    write: (location: LibraryLocation, request: WriteRequest) => Promise<SaveAnswer>;
    /** The app's folder window, opened in the library, for the person to choose a folder inside it: the logos folder. */
    chooseFolder: (location: LibraryLocation) => Promise<FolderAnswer>;
    /** Hears files added or removed under the location, and its drive coming or going. The function it returns stops the listening. */
    onChange: (location: LibraryLocation, listener: (change: LibraryChange) => void) => () => void;
  };
}
