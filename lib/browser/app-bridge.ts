import { z } from "zod";
import { MEDIA_TYPES, libraryNameShape, type UploadTicket } from "@/lib/upload/ticket";

/**
 * The Geek-Social-v2 app: a window that shows this website, sends a chosen file to the media server, and reads and writes the
 * Media Library on the person's own drive. Inside it, the page has `window.geekSocialApp`; in an ordinary browser it does not, and
 * there is no upload and no library. What the app answers is checked here before the page reads any of it. The shapes are the
 * app's own (`electron/src/shared/desktop.ts`, plan `media-library.md` §2).
 */

const mediaType = z.enum(MEDIA_TYPES);
const mediaKind = z.enum(["video", "image", "pdf"]);
const why = z.string().min(1);

const chosenFile = z.object({ id: z.uuid(), name: z.string().min(1), bytes: z.number().int().positive(), type: mediaType });
const chooseAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chosen"), file: chosenFile }),
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("refused"), why }),
]);
const outcome = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("uploaded"), mediaId: z.uuid(), name: z.string(), bytes: z.number().int().positive() }),
  z.object({ kind: z.literal("failed"), why }),
  z.object({ kind: z.literal("cancelled"), why }),
]);
const progress = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("waiting") }),
  z.object({ phase: z.literal("sending"), percent: z.number().int().min(0).max(100) }),
  z.object({ phase: z.literal("confirming") }),
]);

const libraryLocation = z.object({ location: z.string().min(1).max(1024), volumeId: z.string().min(1).max(64) });
const locationAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chosen"), location: libraryLocation }),
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("refused"), why }),
]);
/** "missing" with `unlock` is a folder still remembered that only needs Chrome's permission again (Unlock), not choosing again. */
const libraryState = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("here") }),
  z.object({ kind: z.literal("missing"), why, unlock: z.literal(true).optional() }),
]);
const libraryFile = z.object({
  /** Made by the app from the file's path, size and date: 32 hex characters, never the path. */
  id: z.string().regex(/^[0-9a-f]{32}$/),
  libraryName: libraryNameShape,
  name: z.string().min(1),
  kind: mediaKind,
  type: mediaType,
  bytes: z.number().int().nonnegative(),
  modifiedAt: z.iso.datetime({ offset: true }),
});
const listAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("listed"), files: z.array(libraryFile) }),
  z.object({ kind: z.literal("missing"), why }),
]);
const saveAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("saved"), libraryName: libraryNameShape }),
  z.object({ kind: z.literal("missing"), why }),
  z.object({ kind: z.literal("failed"), why }),
]);
const libraryChange = z.discriminatedUnion("kind", [z.object({ kind: z.literal("files") }), z.object({ kind: z.literal("drive") })]);
const folderAnswer = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("chosen"), folder: z.string().min(1).max(1024) }),
  z.object({ kind: z.literal("cancelled") }),
  z.object({ kind: z.literal("refused"), why }),
]);

export type ChosenFile = z.output<typeof chosenFile>;
export type ChooseAnswer = z.output<typeof chooseAnswer>;
export type UploadOutcome = z.output<typeof outcome>;
/** "unreadable" is a report from the app this page could not read; the upload itself goes on and ends with its outcome. */
export type UploadProgress = z.output<typeof progress> | { phase: "unreadable" };
export type LibraryLocation = z.output<typeof libraryLocation>;
export type LocationAnswer = z.output<typeof locationAnswer>;
export type LibraryState = z.output<typeof libraryState>;
export type LibraryFile = z.output<typeof libraryFile>;
export type ListAnswer = z.output<typeof listAnswer>;
export type SaveAnswer = z.output<typeof saveAnswer>;
/** "unreadable" is a notice from the app this page could not read; the page reads the library again, as for any change. */
export type LibraryChange = z.output<typeof libraryChange> | { kind: "unreadable" };

/** The folders the library is read by. Post-History is the person's own and is never read or written. */
/** Logos holds the logo files: white and black, SVG first (plans/workflow-ready-to-test.md Step 2a, Phase D). */
export const LIBRARY_FOLDERS = ["video", "Images", "Documents", "Ads", "Logos"] as const;
export type LibraryFolder = (typeof LIBRARY_FOLDERS)[number];
/** Where a file GeekAPI lists as unsaved is put. */
export type SaveFolder = "video" | "video/shorts" | "Images" | "Images/Post graphics" | "Documents" | "Documents/Carousels";

/**
 * A folder inside the library the person chose (the logos folder, Jeff, 8 Dec 2026): its path below the location, "/"-separated, such
 * as "Images/Logos". The app answers only a folder inside the library.
 */
export type FolderAnswer = { kind: "chosen"; folder: string } | { kind: "cancelled" } | { kind: "refused"; why: string };
/** The types a file the page made may be. */
export const WRITTEN_TYPES = ["image/png", "image/jpeg"] as const;
/** The most bytes one file the page made may be. */
export const MAX_WRITTEN_BYTES = 20 * 1024 * 1024;

/**
 * A file the page made, to be written into the library: under its name, or a numbered one beside it, never over another file. Its
 * answer is a save's: "saved" with the name it was written under.
 */
export interface WriteRequest {
  /** The logos folder the person chose, such as "Images/Logos" (library-rules.ts folderProblem). */
  readonly folder: string;
  readonly name: string;
  readonly contentType: (typeof WRITTEN_TYPES)[number];
  readonly bytes: Uint8Array;
}

/** One unsaved file to save. The app answers a mediaId it already saved with the name it saved it under, and writes nothing. */
export interface SaveRequest {
  readonly mediaId: string;
  readonly fetchUrl: string;
  readonly folder: SaveFolder;
  readonly name: string;
  readonly contentType: z.output<typeof mediaType>;
}

/** What the app exposes, as its preload declares it. */
interface ExposedApp {
  chooseMedia: () => Promise<unknown>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<unknown>;
  cancel: () => Promise<void>;
  onProgress: (listener: (progress: unknown) => void) => () => void;
  library: {
    chooseLocation: () => Promise<unknown>;
    check: (location: LibraryLocation) => Promise<unknown>;
    list: (location: LibraryLocation, folder: LibraryFolder) => Promise<unknown>;
    choose: (location: LibraryLocation, fileId: string) => Promise<unknown>;
    save: (location: LibraryLocation, request: SaveRequest) => Promise<unknown>;
    /** A window built before 7 Dec 2026 has none. */
    write?: (location: LibraryLocation, request: WriteRequest) => Promise<unknown>;
    /** A window built before 8 Dec 2026 has none. */
    chooseFolder?: (location: LibraryLocation) => Promise<unknown>;
    onChange: (location: LibraryLocation, listener: (change: unknown) => void) => () => void;
  };
}

export interface MediaLibrary {
  chooseLocation: () => Promise<LocationAnswer>;
  check: (location: LibraryLocation) => Promise<LibraryState>;
  list: (location: LibraryLocation, folder: LibraryFolder) => Promise<ListAnswer>;
  /** Makes a listed file the one to upload, exactly as chooseMedia does. */
  choose: (location: LibraryLocation, fileId: string) => Promise<ChooseAnswer>;
  save: (location: LibraryLocation, request: SaveRequest) => Promise<SaveAnswer>;
  /** Writes a file the page made (an account's logo file). Absent in a window built before it: the page says to update the app. */
  write?: (location: LibraryLocation, request: WriteRequest) => Promise<SaveAnswer>;
  /**
   * The system's folder picker, opened inside the library, for the person to choose a folder in it (the logos folder). Absent in a
   * window built before it: the page says to install the new one.
   */
  chooseFolder?: (location: LibraryLocation) => Promise<FolderAnswer>;
  /** Hears files added or removed under the location, and its drive coming or going. The function it returns stops the listening. */
  onChange: (location: LibraryLocation, listener: (change: LibraryChange) => void) => () => void;
  /**
   * Asks again for permission to a folder still remembered (Chrome drops it when it restarts); called from the person's click.
   * Only Chrome's library has it: the Geek-Social-v2 window keeps its access.
   */
  unlock?: (location: LibraryLocation) => Promise<LibraryState>;
}

export interface GeekSocialApp {
  chooseMedia: () => Promise<ChooseAnswer>;
  upload: (fileId: string, ticket: UploadTicket) => Promise<UploadOutcome>;
  cancel: () => Promise<void>;
  /** Hears each change in the upload's progress. The function it returns stops the listening. */
  onProgress: (listener: (progress: UploadProgress) => void) => () => void;
  library: MediaLibrary;
}

/** The app said something this page cannot read. */
export class AppAnswerError extends Error {
  constructor(what: string) {
    super(`The Geek-Social-v2 app answered ${what} in a form this page cannot read. Update the app, then try again.`);
    this.name = "AppAnswerError";
  }
}

const functionsIn = (value: unknown, names: readonly string[]): boolean => {
  if (value === null || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return names.every((name) => typeof record[name] === "function");
};

function isExposed(value: unknown): value is ExposedApp {
  return (
    functionsIn(value, ["chooseMedia", "upload", "cancel", "onProgress"]) &&
    functionsIn((value as Record<string, unknown>).library, ["chooseLocation", "check", "list", "choose", "save", "onChange"])
  );
}

function read<T>(shape: z.ZodType<T>, value: unknown, what: string): T {
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new AppAnswerError(what);
  return parsed.data;
}

/**
 * The app this page is shown in, or null in an ordinary browser. An app from before the Media Library (no `chooseMedia`, no
 * `library`) is not one this site can use, and is treated as absent: the page says to update it.
 */
export function findApp(scope: { geekSocialApp?: unknown } | undefined): GeekSocialApp | null {
  const exposed = scope?.geekSocialApp;
  if (!isExposed(exposed)) return null;
  const library = exposed.library;
  return {
    chooseMedia: async () => read(chooseAnswer, await exposed.chooseMedia(), "the file choice"),
    upload: async (fileId, ticket) => read(outcome, await exposed.upload(fileId, ticket), "the upload"),
    cancel: () => exposed.cancel(),
    onProgress: (listener) =>
      exposed.onProgress((value) => {
        const parsed = progress.safeParse(value);
        listener(parsed.success ? parsed.data : { phase: "unreadable" });
      }),
    library: {
      chooseLocation: async () => read(locationAnswer, await library.chooseLocation(), "the folder choice"),
      check: async (location) => read(libraryState, await library.check(location), "whether the library is here"),
      list: async (location, folder) => read(listAnswer, await library.list(location, folder), "the library's files"),
      choose: async (location, fileId) => read(chooseAnswer, await library.choose(location, fileId), "the library file"),
      save: async (location, request) => read(saveAnswer, await library.save(location, request), "the save"),
      ...(typeof library.write === "function"
        ? { write: async (location: LibraryLocation, request: WriteRequest) => read(saveAnswer, await library.write!(location, request), "the written file") }
        : {}),
      ...(typeof library.chooseFolder === "function"
        ? { chooseFolder: async (location: LibraryLocation) => read(folderAnswer, await library.chooseFolder!(location), "the folder choice") }
        : {}),
      onChange: (location, listener) =>
        library.onChange(location, (value) => {
          const parsed = libraryChange.safeParse(value);
          listener(parsed.success ? parsed.data : { kind: "unreadable" });
        }),
    },
  };
}

/** Whether something is exposed as the app at all, new or old: an old one is told apart from an ordinary browser to say "update the app". */
export function hasAnyApp(scope: { geekSocialApp?: unknown } | undefined): boolean {
  const exposed = scope?.geekSocialApp;
  return exposed !== null && typeof exposed === "object";
}
