import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, watch } from "node:fs";
import { access, constants, link, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import {
  LIBRARY_FOLDERS,
  MAX_WRITTEN_BYTES,
  MEDIA_TYPES,
  SAVE_FOLDERS,
  WRITTEN_TYPES,
  type ChooseAnswer,
  type LibraryChange,
  type LibraryFile,
  type LibraryFolder,
  type LibraryLocation,
  type LibraryState,
  type ListAnswer,
  type LocationAnswer,
  type MediaKind,
  type MediaType,
  type SaveAnswer,
  type SaveFolder,
  type SaveRequest,
  type FolderAnswer,
  type WriteRequest,
} from "../shared/desktop.ts";
import { MAX_BYTES, endingOf, kindOf, typeOf, type ChosenFiles } from "./chosen-file.ts";
import { DriveError } from "./drive.ts";
import { codeOf } from "./errors.ts";
import { fetchMedia, type FetchOrder, type FetchResult } from "./media-fetch.ts";

/**
 * The Media Library: the folder the person chose in the app's own folder window, on the drive it was on when they chose it.
 *
 * - Only a location chosen here is ever read or written. The locations chosen are kept in the app's own settings file under its
 *   userData folder. The files saved are listed in the library itself, `.geek-social-v2/saved.json` (hidden, never listed), the
 *   same list Chrome keeps, so the window and Chrome never save one file twice.
 * - Nothing is written into the library but the original files being saved, the folders they go in the first time, and that list. A save
 *   writes its file under a hidden temporary name and then gives it its own name beside it, never over another file; the
 *   temporary name is removed, and so is the file under it if the save fails. Nothing else in the library is ever deleted or
 *   renamed.
 * - Changes are heard from the system: a recursive watch on the location, and on macOS a watch on /Volumes for its drive. There
 *   is no timer. On Windows the page checks again when the window regains focus.
 */

/** A location as it may cross from the website. */
export const locationShape = z.strictObject({ location: z.string().min(1).max(1024), volumeId: z.string().min(1).max(64) });
export const libraryFolderShape = z.enum(LIBRARY_FOLDERS);
/** A listed file's id: 32 lowercase hex characters. */
export const fileIdShape = z.string().regex(/^[0-9a-f]{32}$/);
export const saveRequestShape = z.strictObject({
  mediaId: z.uuid(),
  fetchUrl: z.string().min(1).max(8400),
  folder: z.enum(SAVE_FOLDERS),
  name: z.string().min(1).max(255),
  contentType: z.enum(MEDIA_TYPES),
});

/** A file the website made, as it may cross: a PNG or JPEG for the Logos folder, never empty, at most MAX_WRITTEN_BYTES. */
export const writeRequestShape = z.strictObject({
  folder: z.string().refine((folder) => insideFolderProblem(folder) === null),
  name: z.string().min(1).max(255),
  contentType: z.enum(WRITTEN_TYPES),
  bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= MAX_WRITTEN_BYTES),
});

/** The start of a save's own hidden temporary name in the library. A name starting with a dot is never listed. */
export const TEMPORARY_PREFIX = ".geek-social-v2-saving-";
/** How many " (2)", " (3)" ... a saved file's name is tried with before the save gives up. */
const MOST_NAMES = 10_000;

const keptLocation = z.strictObject({ location: z.string().min(1).max(1024), volumeId: z.string().min(1).max(64), chosenAt: z.iso.datetime() });
/**
 * The app's own settings: the locations chosen on this computer. `saved` is read from files written before the list of saved files
 * moved into the library itself (7 Dec 2026), and is never written.
 */
const settingsShape = z.strictObject({ locations: z.array(keptLocation), saved: z.array(z.unknown()).optional() });
type Settings = z.output<typeof settingsShape>;

/**
 * The library's own list of the files saved into it, `.geek-social-v2/saved.json` in the library folder, the same list Chrome keeps
 * (`lib/browser/chrome-library.ts`), so the window and Chrome never save one file twice. Hidden, so it is never listed.
 */
export const SAVED_LIST = [".geek-social-v2", "saved.json"] as const;
const savedEntry = z.object({
  mediaId: z.string().min(1).max(64),
  libraryName: z.string().min(1).max(1024),
  bytes: z.number().int().nonnegative(),
  savedAt: z.string().min(1),
});
const savedListShape = z.object({ saved: z.array(savedEntry) });
type SavedList = z.output<typeof savedListShape>;

const NOT_CHOSEN = "This folder has not been chosen in the Geek-Social-v2 app on this computer. Choose it in the Library's settings.";
const OTHER_CHOSEN = "The folder was chosen on this computer on another drive than the library's. Choose the library's folder again in the Library's settings.";
const OTHER_DRIVE = "The folder at the library's place is not on the library's drive: the drive is out, or another drive is mounted where it was.";

export interface LibraryOptions {
  /** The app's own file of the locations chosen on this computer and the files saved, under its userData folder. */
  settingsFile: string;
  /** Shows the system's folder window. Null when the person chose nothing. */
  askFolder: () => Promise<string | null>;
  /** Shows the system's folder window opened in `start`, to choose a folder inside the library. Null when the person chose nothing. */
  askFolderIn?: (start: string) => Promise<string | null>;
  /** The identity of the drive a folder is on. A DriveError says why it cannot be had. */
  volumeIdOf: (folder: string) => Promise<string>;
  files: Pick<ChosenFiles, "take">;
  /** Tells the page of a change, for one watch. */
  tell: (watchId: string, change: LibraryChange) => void;
  /** Where macOS puts drives, watched to hear one come or go. Null where there is none (Windows: the page checks on focus). */
  volumes: string | null;
  /** Says to the person a failure no page asked about: the app can no longer hear a change it should. */
  trouble: (message: string) => void;
  fetch?: (order: FetchOrder) => Promise<FetchResult>;
  /** The computer's temporary folder, where a staged file is fetched before it is copied into the library. */
  temporary?: string;
  /** Starts hearing every change under a folder, with the changed path below it when the system says it. A recursive fs.watch. */
  watchFolder?: (path: string, heard: (filename: string | null) => void) => Watcher;
  /** Starts hearing drives come and go in /Volumes. An fs.watch of that folder alone. */
  watchDrives?: (path: string, heard: () => void) => Watcher;
}

/** One listening to the system's notices: closed when no longer wanted, and saying an error when the system ends it. */
export interface Watcher {
  close: () => void;
  on: (event: "error", listener: (err: Error) => void) => unknown;
}

const watchFolderRecursively = (path: string, heard: (filename: string | null) => void): Watcher => watch(path, { recursive: true }, (_event, filename) => heard(filename));
const watchDrivesFolder = (path: string, heard: () => void): Watcher => watch(path, () => heard());

/** A file found in the library, with where it is, which never leaves the main process. */
interface Found {
  readonly id: string;
  readonly path: string;
  readonly libraryName: string;
  readonly name: string;
  readonly kind: MediaKind;
  readonly type: MediaType;
  readonly bytes: number;
  readonly modifiedMs: number;
}

interface Watch {
  readonly id: string;
  readonly location: LibraryLocation;
  watcher: Watcher | null;
  /** The newest check whose answer this watch has followed. */
  ticket: number;
}

interface Running {
  readonly controller: AbortController;
  readonly done: Promise<SaveAnswer>;
}

/** A part of the library could not be read. Its message names the part by its place below the location, never by its path. */
export class LibraryReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LibraryReadError";
  }
}

export class Library {
  readonly #options: LibraryOptions;
  readonly #settings: RecordFile<Settings>;
  /** Each library's saved list, by its folder, so changes to one list are made one at a time. */
  readonly #savedLists = new Map<string, RecordFile<SavedList>>();
  readonly #watches = new Map<string, Watch>();
  readonly #saves = new Set<Running>();
  /** The save under way for each mediaId: a second save of the same file waits for it. */
  readonly #byMedia = new Map<string, Promise<SaveAnswer>>();
  #drives: Watcher | null = null;
  #tickets = 0;

  constructor(options: LibraryOptions) {
    this.#options = options;
    this.#settings = new RecordFile(options.settingsFile, settingsShape, { locations: [] }, "The app's own record of the Media Library", "the app's own folder");
  }

  /** Whether a save is under way, so closing the window can wait for it to stop cleanly. */
  get saving(): boolean {
    return this.#saves.size > 0;
  }

  async chooseLocation(): Promise<LocationAnswer> {
    const folder = await this.#options.askFolder();
    if (folder === null) return { kind: "cancelled" };
    const problem = await folderProblem(folder);
    if (problem) return { kind: "refused", why: problem };
    let volumeId: string;
    try {
      volumeId = await this.#options.volumeIdOf(folder);
    } catch (err) {
      if (err instanceof DriveError) return { kind: "refused", why: err.message };
      throw err;
    }
    const chosenAt = new Date().toISOString();
    await this.#settings.change((now) => ({ ...now, locations: [...now.locations.filter((kept) => kept.location !== folder), { location: folder, volumeId, chosenAt }] }));
    // A page may already be listening for this location: it is checked again, and told.
    this.#heardDrive();
    return { kind: "chosen", location: { location: folder, volumeId } };
  }

  /**
   * The folder window opened in the library, for the person to choose a folder inside it (the logos folder): answered by its path
   * below the location. A folder outside the library, the library itself, or one the app does not read is refused.
   */
  async chooseFolder(location: LibraryLocation): Promise<FolderAnswer> {
    const state = await this.check(location);
    if (state.kind === "missing") return { kind: "refused", why: state.why };
    const ask = this.#options.askFolderIn;
    if (!ask) return { kind: "refused", why: "This app cannot open a folder window inside the library." };
    const picked = await ask(location.location);
    if (picked === null) return { kind: "cancelled" };
    const below = relative(location.location, picked);
    if (below === "") return { kind: "refused", why: "That is the library's own folder. Choose the folder inside it that holds your logos." };
    if (below.startsWith("..") || isAbsolute(below)) return { kind: "refused", why: "That folder is not inside your library. Choose a folder inside it." };
    const folder = below.split(sep).join("/");
    const problem = insideFolderProblem(folder);
    return problem ? { kind: "refused", why: problem } : { kind: "chosen", folder };
  }

  /** Whether the library is here: chosen on this computer, its folder there, and on the drive it was chosen on. */
  async check(location: LibraryLocation): Promise<LibraryState> {
    const ticket = ++this.#tickets;
    const state = await this.#state(location);
    this.#settle(location, state, ticket);
    return state;
  }

  /** Every file of the kinds staging takes under `folder`, in every folder below it, newest first. */
  async list(location: LibraryLocation, folder: LibraryFolder): Promise<ListAnswer> {
    const state = await this.check(location);
    if (state.kind === "missing") return state;
    let found: Found[];
    try {
      found = await walk(location.location, folder);
    } catch (err) {
      // A drive pulled out part way is the library missing, not a fault in it.
      if (!(err instanceof LibraryReadError)) throw err;
      const now = await this.check(location);
      if (now.kind === "missing") return now;
      throw err;
    }
    const newestFirst = found.toSorted((a, b) => b.modifiedMs - a.modifiedMs || a.libraryName.localeCompare(b.libraryName));
    return { kind: "listed", files: newestFirst.map(shown) };
  }

  /** Makes a listed file the one to upload, exactly as the file picker does. */
  async choose(location: LibraryLocation, fileId: string): Promise<ChooseAnswer> {
    const state = await this.check(location);
    if (state.kind === "missing") return { kind: "refused", why: state.why };
    for (const folder of LIBRARY_FOLDERS) {
      const found = (await walk(location.location, folder)).find((file) => file.id === fileId);
      if (found) return this.#options.files.take(found.path);
    }
    return { kind: "refused", why: "That file is not in the library as it was listed: it was changed, moved or removed. Look at the library again." };
  }

  /**
   * Saves one staged file into the library, once. Asked again for the same mediaId, it answers the name it saved it as, while that
   * file is still there at its size, and writes nothing; a file gone or changed is saved again as a new file.
   */
  async save(location: LibraryLocation, request: SaveRequest): Promise<SaveAnswer> {
    const controller = new AbortController();
    const earlier = this.#byMedia.get(request.mediaId);
    // A save of the same file waits for the one before it, however that one ended (its own caller hears how), and then finds
    // what it saved.
    const waited = earlier ? earlier.then(() => undefined, () => undefined) : Promise.resolve();
    const done = waited.then(() => this.#save(location, request, controller.signal));
    const running: Running = { controller, done };
    this.#saves.add(running);
    this.#byMedia.set(request.mediaId, done);
    try {
      return await done;
    } finally {
      this.#saves.delete(running);
      if (this.#byMedia.get(request.mediaId) === done) this.#byMedia.delete(request.mediaId);
    }
  }

  /**
   * Writes a file the website made (an account's logo file, made from the chosen logo) into the library: under a hidden temporary
   * name, then its own name or a numbered one beside it, never over another file, as a save places its file.
   */
  async write(location: LibraryLocation, request: WriteRequest): Promise<SaveAnswer> {
    const state = await this.check(location);
    if (state.kind === "missing") return state;
    // A save's name rules, for an image: the Logos folder takes only the website's PNG and JPEG files.
    const named = savedName({ name: request.name, contentType: request.contentType, folder: "Images" });
    if (named.kind === "failed") return named;
    const folderProblemWords = await ensureFolder(location.location, request.folder);
    if (folderProblemWords) return { kind: "failed", why: folderProblemWords };

    const folderPath = join(location.location, ...request.folder.split("/"));
    const temporary = join(folderPath, `${TEMPORARY_PREFIX}${randomUUID()}`);
    try {
      await writeFile(temporary, request.bytes, { flag: "wx", flush: true });
    } catch (err) {
      const left = await removeOwn(temporary);
      const why = `The file could not be written into the library (${codeOf(err)}), so nothing was saved.`;
      return { kind: "failed", why: left === null ? why : `${why} Its hidden temporary file could not be removed (${left}).` };
    }
    const placed = await placeBeside(temporary, folderPath, named.name);
    if (placed.kind === "failed") return placed;
    const libraryName = `${request.folder}/${placed.name}`;
    if (placed.leftover !== null) return { kind: "failed", why: `It was saved as "${libraryName}", but its hidden temporary name beside it could not be removed (${placed.leftover}).` };
    return { kind: "saved", libraryName };
  }

  /** Stops every save under way, and resolves once each has removed what it wrote. */
  async cancelSaves(): Promise<void> {
    const all = [...this.#saves];
    for (const running of all) running.controller.abort();
    // Each save's own caller hears how it ended; this only waits for them all to end.
    await Promise.allSettled(all.map((running) => running.done));
  }

  /** Starts telling `watchId` of changes under `location` and of its drive. A location not here yet is listened for. */
  async watch(watchId: string, location: LibraryLocation): Promise<void> {
    if (this.#watches.has(watchId)) throw new Error("That watch is already listening.");
    this.#watches.set(watchId, { id: watchId, location, watcher: null, ticket: 0 });
    this.#hearDrives();
    await this.check(location);
  }

  /** Stops one watch. A watch already stopped is no watch. */
  unwatch(watchId: string): void {
    const entry = this.#watches.get(watchId);
    if (!entry) return;
    entry.watcher?.close();
    // A notice the system had already sent is not told: the watch holds no watcher, so nothing speaks for it.
    entry.watcher = null;
    this.#watches.delete(watchId);
    if (this.#watches.size === 0) {
      this.#drives?.close();
      this.#drives = null;
    }
  }

  /** Stops every watch: the page that asked for them is gone. */
  unwatchAll(): void {
    for (const watchId of [...this.#watches.keys()]) this.unwatch(watchId);
  }

  async #state(location: LibraryLocation): Promise<LibraryState> {
    const settings = await this.#settings.read();
    const kept = settings.locations.find((chosen) => chosen.location === location.location);
    if (!kept) return { kind: "missing", why: NOT_CHOSEN };
    if (kept.volumeId !== location.volumeId) return { kind: "missing", why: OTHER_CHOSEN };
    let isFolder: boolean;
    try {
      isFolder = (await stat(location.location)).isDirectory();
    } catch (err) {
      return { kind: "missing", why: unreachableWords(codeOf(err)) };
    }
    if (!isFolder) return { kind: "missing", why: "Something other than a folder is at the library's place." };
    let volumeId: string;
    try {
      volumeId = await this.#options.volumeIdOf(location.location);
    } catch (err) {
      if (err instanceof DriveError) return { kind: "missing", why: err.message };
      throw err;
    }
    return volumeId === location.volumeId ? { kind: "here" } : { kind: "missing", why: OTHER_DRIVE };
  }

  #savedList(location: LibraryLocation): RecordFile<SavedList> {
    let list = this.#savedLists.get(location.location);
    if (!list) {
      list = new RecordFile(join(location.location, ...SAVED_LIST), savedListShape, { saved: [] }, "The library's list of saved files", "the library");
      this.#savedLists.set(location.location, list);
    }
    return list;
  }

  async #save(location: LibraryLocation, request: SaveRequest, signal: AbortSignal): Promise<SaveAnswer> {
    const state = await this.check(location);
    if (state.kind === "missing") return state;
    let list: SavedList;
    try {
      list = await this.#savedList(location).read();
    } catch (err) {
      return { kind: "failed", why: err instanceof Error ? err.message : String(err) };
    }
    const earlier = list.saved.find((saved) => saved.mediaId === request.mediaId);
    if (earlier && (await isThere(location.location, earlier.libraryName, earlier.bytes))) return { kind: "saved", libraryName: earlier.libraryName };
    const named = savedName(request);
    if (named.kind === "failed") return named;
    if (signal.aborted) return { kind: "failed", why: STOPPED };

    let download: string;
    try {
      download = await mkdtemp(join(this.#options.temporary ?? tmpdir(), "geek-social-v2-save-"));
    } catch (err) {
      return { kind: "failed", why: `The app could not make a temporary folder on this computer to fetch the file into (${codeOf(err)}), so nothing was saved.` };
    }
    let answer: SaveAnswer;
    try {
      answer = await this.#fetchAndPlace(location, request, named.name, join(download, "media"), signal);
    } catch (err) {
      const left = await removeTemporaryFolder(download);
      if (left !== null && err instanceof Error) err.message += ` The app's temporary copy on this computer could not be removed either (${left}).`;
      throw err;
    }
    const left = await removeTemporaryFolder(download);
    if (left === null) return answer;
    const done = answer.kind === "saved" ? `It was saved as "${answer.libraryName}"` : answer.why;
    return { kind: "failed", why: `${done}, but the app's temporary copy on this computer could not be removed (${left}).` };
  }

  async #fetchAndPlace(location: LibraryLocation, request: SaveRequest, name: string, downloaded: string, signal: AbortSignal): Promise<SaveAnswer> {
    const fetched = await (this.#options.fetch ?? fetchMedia)({
      fetchUrl: request.fetchUrl,
      to: downloaded,
      contentType: request.contentType,
      maxBytes: MAX_BYTES[kindOf(request.contentType)],
      signal,
    });
    if (fetched.kind === "cancelled") return { kind: "failed", why: fetched.why };
    if (fetched.kind === "failed") return fetched;
    // The drive may have gone while the file was fetched.
    const state = await this.check(location);
    if (state.kind === "missing") return state;
    const folderProblemWords = await ensureFolder(location.location, request.folder);
    if (folderProblemWords) return { kind: "failed", why: folderProblemWords };

    const folderPath = join(location.location, ...request.folder.split("/"));
    const temporary = join(folderPath, `${TEMPORARY_PREFIX}${randomUUID()}`);
    const copied = await copyWhole(downloaded, temporary, fetched, signal);
    if (copied !== null) return { kind: "failed", why: copied };
    const placed = await placeBeside(temporary, folderPath, name);
    if (placed.kind === "failed") return placed;

    const libraryName = `${request.folder}/${placed.name}`;
    const savedAt = new Date().toISOString();
    try {
      await this.#savedList(location).change((now) => ({
        saved: [...now.saved.filter((saved) => saved.mediaId !== request.mediaId), { mediaId: request.mediaId, libraryName, bytes: fetched.bytes, savedAt }],
      }));
    } catch (err) {
      return { kind: "failed", why: `It was saved as "${libraryName}", but the app could not record that it was (${err instanceof Error ? err.message : codeOf(err)}).` };
    }
    if (placed.leftover !== null) return { kind: "failed", why: `It was saved as "${libraryName}", but its hidden temporary name beside it could not be removed (${placed.leftover}).` };
    return { kind: "saved", libraryName };
  }

  /** Follows a check's answer: a watch on a library that is here listens to its folder; one on a library that is not, does not. */
  #settle(location: LibraryLocation, state: LibraryState, ticket: number): void {
    for (const entry of this.#watches.values()) {
      if (!sameLocation(entry.location, location) || ticket < entry.ticket) continue;
      entry.ticket = ticket;
      if (state.kind === "here") {
        if (!entry.watcher) this.#listen(entry);
      } else if (entry.watcher) {
        entry.watcher.close();
        entry.watcher = null;
      }
    }
  }

  #listen(entry: Watch): void {
    let watcher: Watcher;
    try {
      watcher = (this.#options.watchFolder ?? watchFolderRecursively)(entry.location.location, (filename) => {
        // Only the watcher this watch holds now speaks for it: one closed, or replaced after its drive came back, is not heard.
        if (entry.watcher === watcher && isHeard(filename)) this.#options.tell(entry.id, { kind: "files" });
      });
    } catch (err) {
      const code = codeOf(err);
      // A folder gone since the check is its drive going: the page checks again, and the check says why. Anything else is the
      // app unable to listen, which the person is told.
      if (code !== "ENOENT" && code !== "ENOTDIR") this.#options.trouble(`The app cannot hear changes in the Media Library (${code}). Look at the library again to see a change.`);
      this.#options.tell(entry.id, { kind: "drive" });
      return;
    }
    watcher.on("error", () => {
      // The folder's watch ends when its drive goes (Windows says so as an error). The page checks again, and a check that finds
      // the library here listens anew.
      if (entry.watcher !== watcher) return;
      watcher.close();
      entry.watcher = null;
      this.#options.tell(entry.id, { kind: "drive" });
    });
    entry.watcher = watcher;
  }

  /** Listens to /Volumes while any page listens to a library. */
  #hearDrives(): void {
    const volumes = this.#options.volumes;
    if (volumes === null || this.#drives) return;
    let drives: Watcher;
    try {
      drives = (this.#options.watchDrives ?? watchDrivesFolder)(volumes, () => {
        if (this.#drives === drives) this.#heardDrive();
      });
    } catch (err) {
      this.#options.trouble(`The app cannot hear drives come and go (${codeOf(err)}). Look at the library again after plugging its drive in or out.`);
      return;
    }
    drives.on("error", (err) => {
      if (this.#drives !== drives) return;
      drives.close();
      this.#drives = null;
      this.#options.trouble(`The app stopped hearing drives come and go (${codeOf(err)}). Look at the library again after plugging its drive in or out.`);
      this.#heardDrive();
    });
    this.#drives = drives;
  }

  /** A drive came or went, or a location was chosen: each library listened to is checked again, and its pages told. */
  #heardDrive(): void {
    const locations: LibraryLocation[] = [];
    for (const entry of this.#watches.values()) if (!locations.some((known) => sameLocation(known, entry.location))) locations.push(entry.location);
    for (const location of locations) {
      const tell = () => {
        for (const entry of this.#watches.values()) if (sameLocation(entry.location, location)) this.#options.tell(entry.id, { kind: "drive" });
      };
      // A check that fails is told as a change of drive all the same: the page checks again, and its own check says why.
      this.check(location).then(tell, tell);
    }
  }
}

const STOPPED = "The save was stopped as the app closed, so nothing was saved.";

function sameLocation(a: LibraryLocation, b: LibraryLocation): boolean {
  return a.location === b.location && a.volumeId === b.volumeId;
}

/**
 * Why a folder inside the library cannot be the logos folder, or null when it can: a "/"-separated path inside one of the folders the
 * app reads (never Post-History), with no hidden folder and no step out of the library. The site and GeekAPI hold it by the same rule.
 */
export function insideFolderProblem(folder: string): string | null {
  if (folder.trim() === "") return "The logos folder is a folder inside your library.";
  if (folder.length > 1024) return "The logos folder's path is at most 1024 characters.";
  if (/\p{Cc}/u.test(folder) || folder.includes("\\")) return "The logos folder's path cannot hold control characters or backslashes.";
  const parts = folder.split("/");
  if (parts.some((part) => part === "" || part.trim() !== part)) return 'The logos folder\'s path is folder names joined by "/", with no empty name.';
  if (parts.some((part) => (part.match(/\./g)?.length ?? 0) >= 2 && /^[. ]+$/.test(part))) return 'The logos folder cannot be outside the library ("..").';
  if (parts.some((part) => part.startsWith("."))) return "The logos folder cannot be a hidden folder.";
  return (LIBRARY_FOLDERS as readonly string[]).includes(parts[0]!)
    ? null
    : `The logos folder must be inside one of your library's folders: ${LIBRARY_FOLDERS.join(", ")}.`;
}

/** Whether a change the system told of is one in the library's files: in one of its four folders, and nothing hidden. */
function isHeard(filename: string | null): boolean {
  if (filename === null) return true;
  const parts = filename.split(/[\\/]/);
  return (LIBRARY_FOLDERS as readonly string[]).includes(parts[0]) && !parts.some((part) => part.startsWith("."));
}

function unreachableWords(code: string): string {
  if (code === "ENOENT" || code === "ENOTDIR") return "The library's folder cannot be found: its drive is out, or the folder was moved or renamed.";
  if (code === "EACCES" || code === "EPERM") return `This computer did not let the app open the library's folder (${code}). On a Mac, allow Geek-Social-v2 in System Settings, Privacy & Security, Files & Folders.`;
  return `The library's folder could not be opened (${code}).`;
}

/** Why a folder from the folder window cannot be the library, or null when it can. */
async function folderProblem(folder: string): Promise<string | null> {
  if (!isAbsolute(folder)) return "The folder window gave no whole path for that folder.";
  if (folder.length > 1024) return "That folder's path is longer than 1,024 characters. Choose a folder nearer the top of its drive.";
  if (/\p{Cc}/u.test(folder)) return "That folder's path has a control character in it. Rename it, then choose it again.";
  try {
    if (!(await stat(folder)).isDirectory()) return "That is not a folder.";
    await readdir(folder);
  } catch (err) {
    const code = codeOf(err);
    if (code === "EACCES" || code === "EPERM") return `This computer did not let the app open that folder (${code}). On a Mac, allow Geek-Social-v2 in System Settings, Privacy & Security, Files & Folders.`;
    return `That folder could not be opened (${code}).`;
  }
  try {
    await access(folder, constants.W_OK);
  } catch (err) {
    return `That folder cannot be written to (${codeOf(err)}), so files made by AI could not be saved there. Choose a folder you can write to.`;
  }
  return null;
}

/** A file's id: made from its path, size and date, so a changed file is another id, and the path cannot be read back from it. */
function idOf(path: string, bytes: number, modifiedMs: number): string {
  return createHash("sha256").update(`${path}\0${bytes}\0${modifiedMs}`).digest("hex").slice(0, 32);
}

function libraryNameOf(location: string, path: string): string {
  return relative(location, path).split(sep).join("/");
}

function shown(found: Found): LibraryFile {
  return { id: found.id, libraryName: found.libraryName, name: found.name, kind: found.kind, type: found.type, bytes: found.bytes, modifiedAt: new Date(found.modifiedMs).toISOString() };
}

/**
 * Every file of a kind staging takes under one of the library's folders, at any depth. Hidden files and folders (the app's own
 * temporary files among them) are passed over, and links are not followed, so nothing outside the library is ever listed. A
 * folder not made yet holds nothing. A file or folder removed while it is walked is simply not there.
 */
async function walk(location: string, folder: LibraryFolder): Promise<Found[]> {
  const top = join(location, folder);
  let facts;
  try {
    facts = await lstat(top);
  } catch (err) {
    if (codeOf(err) === "ENOENT") return [];
    throw new LibraryReadError(`"${folder}" in the library could not be read (${codeOf(err)}).`);
  }
  if (!facts.isDirectory()) throw new LibraryReadError(`"${folder}" in the library is not a folder (it is a file or a link), so it cannot be listed.`);
  const found: Found[] = [];
  const folders = [top];
  for (let next = folders.pop(); next !== undefined; next = folders.pop()) {
    let entries;
    try {
      entries = await readdir(next, { withFileTypes: true });
    } catch (err) {
      if (codeOf(err) === "ENOENT" && next !== top) continue;
      throw new LibraryReadError(`"${libraryNameOf(location, next)}" in the library could not be read (${codeOf(err)}).`);
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const path = join(next, entry.name);
      if (entry.isDirectory()) {
        folders.push(path);
        continue;
      }
      const type = entry.isFile() ? typeOf(entry.name) : null;
      if (!type) continue;
      let file;
      try {
        file = await lstat(path);
      } catch (err) {
        if (codeOf(err) === "ENOENT") continue;
        throw new LibraryReadError(`"${libraryNameOf(location, path)}" in the library could not be read (${codeOf(err)}).`);
      }
      if (!file.isFile()) continue;
      found.push({
        id: idOf(path, file.size, file.mtimeMs),
        path,
        libraryName: libraryNameOf(location, path),
        name: entry.name,
        kind: kindOf(type),
        type,
        bytes: file.size,
        modifiedMs: file.mtimeMs,
      });
    }
  }
  return found;
}

/** Whether a saved file is still at its place, as a file of its size. */
async function isThere(location: string, libraryName: string, bytes: number): Promise<boolean> {
  try {
    const facts = await lstat(join(location, ...libraryName.split("/")));
    return facts.isFile() && facts.size === bytes;
  } catch (err) {
    const code = codeOf(err);
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw new LibraryReadError(`"${libraryName}" in the library could not be read (${code}).`);
  }
}

const FOLDERS_OF: Readonly<Record<MediaKind, readonly SaveFolder[]>> = { video: ["video", "video/shorts"], image: ["Images", "Images/Post graphics"], pdf: ["Documents", "Documents/Carousels"] };

/**
 * The name a staged file is saved under: its own, with no folder in it. A name without its type's ending is given it, so the
 * library lists the file as what it is (a Short is named "talk.mp4 (clip 1)" by the media server, and saved as
 * "talk.mp4 (clip 1).mp4"). A name whose ending says another type, or a file for another kind's folder, is refused.
 */
export function savedName(request: Pick<SaveRequest, "name" | "contentType" | "folder">): { kind: "ok"; name: string } | { kind: "failed"; why: string } {
  const { name, contentType, folder } = request;
  if (name.includes("/") || name.includes("\\")) return { kind: "failed", why: "The file's name has a folder in it, so it was not saved." };
  if (/\p{Cc}/u.test(name)) return { kind: "failed", why: "The file's name has a control character in it, so it was not saved." };
  if (name.trim() === "" || name.startsWith(".")) return { kind: "failed", why: `The file's name "${name}" would hide it, so it was not saved.` };
  const kind = kindOf(contentType);
  if (!FOLDERS_OF[kind].includes(folder)) return { kind: "failed", why: `A ${contentType} file does not go in "${folder}", so it was not saved.` };
  const named = typeOf(name);
  if (named === contentType) return { kind: "ok", name };
  if (named !== null) return { kind: "failed", why: `The file is named as ${named}, but the media server keeps it as ${contentType}, so it was not saved.` };
  return { kind: "ok", name: `${name}${endingOf(contentType)}` };
}

/** Makes the save's folder the first time, one level at a time, and refuses a level that is a link or a file. */
async function ensureFolder(location: string, folder: SaveFolder | string): Promise<string | null> {
  let at = location;
  const done: string[] = [];
  for (const part of folder.split("/")) {
    at = join(at, part);
    done.push(part);
    const name = done.join("/");
    try {
      await mkdir(at);
    } catch (err) {
      if (codeOf(err) !== "EEXIST") return `The folder "${name}" could not be made in the library (${codeOf(err)}), so nothing was saved.`;
    }
    try {
      const facts = await lstat(at);
      if (facts.isSymbolicLink() || !facts.isDirectory()) return `"${name}" in the library is not a folder (it is a file or a link), so nothing was saved.`;
    } catch (err) {
      return `The folder "${name}" in the library could not be read (${codeOf(err)}), so nothing was saved.`;
    }
  }
  return null;
}

/** Removes a file of the save's own: its hidden temporary file. Null when it is gone (or was never made), else the system's code. */
async function removeOwn(path: string): Promise<string | null> {
  try {
    await unlink(path);
    return null;
  } catch (err) {
    return codeOf(err) === "ENOENT" ? null : codeOf(err);
  }
}

/** Removes a folder or file of the app's own outside the library. Null when it is gone, else the system's code. */
async function removeTemporaryFolder(path: string): Promise<string | null> {
  try {
    await rm(path, { recursive: true, force: true });
    return null;
  } catch (err) {
    return codeOf(err);
  }
}

/**
 * Copies the fetched file into the library under the save's hidden temporary name, written to the disk, and checks the copy read
 * exactly the bytes that were fetched. Null when it did; else why not, with the temporary file removed.
 */
async function copyWhole(from: string, temporary: string, fetched: { bytes: number; sha256: string }, signal: AbortSignal): Promise<string | null> {
  const hash = createHash("sha256");
  let bytes = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      hash.update(chunk);
      done(null, chunk);
    },
  });
  let why: string | null = null;
  try {
    await pipeline(createReadStream(from), count, createWriteStream(temporary, { flags: "wx", flush: true }), { signal });
    if (bytes !== fetched.bytes || hash.digest("hex") !== fetched.sha256) why = "The copy into the library did not read back as the file that was fetched, so nothing was saved.";
    else if ((await lstat(temporary)).size !== fetched.bytes) why = "The copy in the library is not the size of the file that was fetched, so nothing was saved.";
  } catch (err) {
    why = signal.aborted ? STOPPED : `The file could not be copied into the library (${codeOf(err)}), so nothing was saved.`;
  }
  if (why === null) return null;
  const left = await removeOwn(temporary);
  return left === null ? why : `${why} Its hidden temporary file in the library could not be removed (${left}).`;
}

/**
 * Gives the file under the hidden temporary name its own name in the same folder, never over another file: a name already taken
 * gets " (2)", " (3)" and so on before its ending. A hard link makes the new name, and fails if the name is taken, so no file is
 * ever replaced; then the temporary name is removed. A drive whose file system has no hard links cannot do this, and says so.
 */
async function placeBeside(temporary: string, folder: string, name: string): Promise<{ kind: "placed"; name: string; leftover: string | null } | { kind: "failed"; why: string }> {
  const ending = extname(name);
  const stem = name.slice(0, name.length - ending.length);
  for (let tried = 1; tried <= MOST_NAMES; tried += 1) {
    const candidate = tried === 1 ? name : `${stem} (${tried})${ending}`;
    try {
      await link(temporary, join(folder, candidate));
    } catch (err) {
      const code = codeOf(err);
      if (code === "EEXIST") continue;
      const left = await removeOwn(temporary);
      const why = ["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EXDEV"].includes(code)
        ? `This drive cannot give a saved file its name without the risk of replacing another file (${code}: its file system has no hard links, as exFAT and FAT drives have none), so nothing was saved. A drive formatted APFS, Mac OS Extended or NTFS can hold the library.`
        : `The file could not be given its name in the library (${code}), so nothing was saved.`;
      return { kind: "failed", why: left === null ? why : `${why} Its hidden temporary file could not be removed (${left}).` };
    }
    return { kind: "placed", name: candidate, leftover: await removeOwn(temporary) };
  }
  const left = await removeOwn(temporary);
  const why = `${MOST_NAMES.toLocaleString("en-US")} files in the folder already have the name "${name}" or a numbered one, so nothing was saved.`;
  return { kind: "failed", why: left === null ? why : `${why} Its hidden temporary file could not be removed (${left}).` };
}

/**
 * A JSON record kept in a file: the app's own settings (under its userData folder), or a library's list of saved files (in the
 * library). Each change is written whole to a new file beside it and renamed over the old one, one change at a time.
 */
class RecordFile<T> {
  readonly #path: string;
  readonly #shape: z.ZodType<T>;
  readonly #empty: T;
  readonly #what: string;
  readonly #where: string;
  #queue: Promise<void> = Promise.resolve();

  constructor(path: string, shape: z.ZodType<T>, empty: T, what: string, where: string) {
    this.#path = path;
    this.#shape = shape;
    this.#empty = empty;
    this.#what = what;
    this.#where = where;
  }

  async read(): Promise<T> {
    let text: string;
    try {
      text = await readFile(this.#path, "utf8");
    } catch (err) {
      if (codeOf(err) === "ENOENT") return this.#empty;
      throw new Error(`${this.#what} could not be read (${codeOf(err)}).`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`${this.#what} is not JSON, so it cannot be read.`);
    }
    const checked = this.#shape.safeParse(parsed);
    if (!checked.success) throw new Error(`${this.#what} holds something it does not write, so it cannot be read.`);
    return checked.data;
  }

  /** Applies `edit` to the record as it is now and writes the result, after every change asked for before it. */
  change(edit: (now: T) => T): Promise<void> {
    const run = this.#queue.then(async () => this.#write(edit(await this.read())));
    // The next change waits for this one however it ends; this one's caller hears how.
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async #write(record: T): Promise<void> {
    const temporary = `${this.#path}.${randomUUID()}.tmp`;
    try {
      await mkdir(dirname(this.#path), { recursive: true });
      await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx", flush: true });
      await rename(temporary, this.#path);
    } catch (err) {
      const left = await removeTemporaryFolder(temporary);
      const why = `${this.#what} could not be written (${codeOf(err)}).`;
      throw new Error(left === null ? why : `${why} Its half-written copy in ${this.#where} could not be removed (${left}).`);
    }
  }
}
