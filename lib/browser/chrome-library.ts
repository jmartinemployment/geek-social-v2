import {
  LIBRARY_FOLDERS,
  MAX_WRITTEN_BYTES,
  type ChooseAnswer,
  type GeekSocialApp,
  type LibraryChange,
  type LibraryFile,
  type LibraryLocation,
  type LibraryState,
  type ListAnswer,
  type LocationAnswer,
  type SaveAnswer,
  type FolderAnswer,
  type SaveRequest,
  type WriteRequest,
  type UploadOutcome,
  type UploadProgress,
} from "@/lib/browser/app-bridge";
import { MOST_NAMES, checkMedia, folderProblem, isMediaFetch, nameAt, savedName, typeOf, writtenName } from "@/lib/browser/library-rules";
import { MAX_BYTES, MEDIA_UPLOAD, kindOf, type UploadTicket } from "@/lib/upload/ticket";

/**
 * The Media Library in Google Chrome (plans/workflow-ready-to-test.md, Step 2a, Phase A). Chrome can open a folder on the
 * person's computer for a site they allow (File System Access), so the page itself does what the Geek-Social-v2 window does with
 * Node: the same `GeekSocialApp`, the same answers and the same words (`electron/src/main/library.ts`). Only the folder chosen in
 * the Library's settings is ever read or written; nothing in it is deleted or renamed; a file is saved under a name not already
 * taken, never over another.
 *
 * What Chrome cannot give: a folder's path or its drive. The location kept with GeekAPI is the folder's name, and the "drive" is
 * `chrome-` and an id made when it was chosen, kept with the folder's handle (`kept-folder.ts`). Chrome drops its permission to
 * the folder when it restarts; the folder is still remembered and is opened again with one click (Unlock).
 *
 * The list of files already saved is kept in the library itself, `.geek-social-v2/saved.json`, so Chrome and the window never
 * save the same file twice.
 */

// ----- What Chrome gives the page, as this module uses it -----

/** A folder Chrome opened. Real `FileSystemDirectoryHandle`s fit this; the tests give an in-memory one. */
export interface FolderHandle {
  readonly kind: "directory";
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FolderHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  values(): AsyncIterable<FolderHandle | FileHandle>;
  isSameEntry(other: FolderHandle): Promise<boolean>;
  removeEntry(name: string): Promise<void>;
  /** The path from this folder down to `other`, or null when it is not below this one; [] when it is this one. */
  resolve?(other: FolderHandle): Promise<string[] | null>;
  queryPermission?(descriptor: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: "readwrite" }): Promise<PermissionState>;
}

export interface FileHandle {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<Writable>;
}

/** Chrome writes into a hidden swap file and puts it in the file's place only on close(); abort() leaves the file as it was. */
export interface Writable {
  write(data: Uint8Array | string): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

/** The folder this browser remembers as the library: its handle, and the id made for it when it was chosen. */
export interface KeptFolder {
  handle: FolderHandle;
  volumeId: string;
}

export interface KeptFolderStore {
  get(): Promise<KeptFolder | null>;
  set(kept: KeptFolder): Promise<void>;
}

/** One upload as sent: progress as it goes, and the media server's answer, or a refusal ("network" or "aborted"). */
export interface Sending {
  readonly answer: Promise<{ status: number; body: string }>;
  abort(): void;
}

export interface SendRequest {
  url: string;
  token: string;
  contentType: string;
  file: File;
}

export interface SendEvents {
  sent(bytes: number): void;
  bodyDone(): void;
}

/** Everything the library needs from the browser, so the tests can stand in for it. */
export interface ChromeAccess {
  /** Chrome's folder picker: for the library's own folder, or opened in `start` to choose a folder inside it. */
  pickFolder(start?: FolderHandle): Promise<FolderHandle>;
  pickFile(endings: Readonly<Record<string, string[]>>): Promise<File>;
  kept: KeptFolderStore;
  fetch: typeof fetch;
  send(request: SendRequest, events: SendEvents): Sending;
  /** Calls `listener` each time the window comes back to the front; the function it returns stops that. */
  onFocus(listener: () => void): () => void;
  /** Keeps the screen awake while a file is sent; the function it answers lets it sleep again. */
  keepAwake(): Promise<() => void>;
  randomUuid(): string;
  sha256Hex(text: string): Promise<string>;
}

// ----- Words -----

const NOT_CHOSEN = "This folder has not been chosen in this browser. Choose it in the Library's settings.";
const OTHER_CHOSEN = "Another folder was chosen in this browser. Choose the library's folder again in the Library's settings.";
const UNLOCK = "Your library's folder is remembered. Chrome asks again after it restarts: press Unlock to let this site open it.";
const DENIED = "Chrome is set not to let this site open the library's folder. Allow it in Chrome's site settings, then press Unlock.";
const GONE = "The library's folder is not there any more: it was moved, renamed or deleted, or its drive is out. Choose it again in the Library's settings.";
const NOT_ALLOWED_TO_SAVE = "Chrome did not allow this site to save into that folder, so files made by AI could not be saved there. Choose it again and allow saving.";
const NOT_AS_LISTED = "That file is not in the library as it was listed: it was changed, moved or removed. Look at the library again.";
const BUSY = "Another upload is under way. Wait for it to finish, or cancel it.";
const UNREACHABLE = "The media server could not be reached, so nothing was stored. Check the connection, then send it again.";

const SAVED_FOLDER = ".geek-social-v2";
const SAVED_FILE = "saved.json";

interface SavedEntry {
  mediaId: string;
  libraryName: string;
  bytes: number;
  savedAt: string;
}

const isNamed = (err: unknown, name: string): boolean => err instanceof Error && err.name === name;
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// ----- The library -----

/** Chrome's Media Library: the `GeekSocialApp` the pages use, as the Geek-Social-v2 window gives it. */
export function createChromeApp(access: ChromeAccess): GeekSocialApp {
  /** Files the last listing showed, by id, so a choice finds the same file. */
  const listed = new Map<string, { handle: FileHandle; libraryName: string }>();
  /** Files chosen to send, by the id the page sends them under. */
  const chosen = new Map<string, File>();
  const progressListeners = new Set<(progress: UploadProgress) => void>();
  const savesByMedia = new Map<string, Promise<unknown>>();
  let sending: Sending | null = null;

  const tell = (progress: UploadProgress) => progressListeners.forEach((listener) => listener(progress));

  /** The kept folder when it is this location's and Chrome may open it; otherwise why not. */
  async function open(location: LibraryLocation): Promise<{ kind: "open"; root: FolderHandle } | Extract<LibraryState, { kind: "missing" }>> {
    const kept = await access.kept.get();
    if (!kept) return { kind: "missing", why: NOT_CHOSEN };
    if (kept.volumeId !== location.volumeId) return { kind: "missing", why: OTHER_CHOSEN };
    const permission = (await kept.handle.queryPermission?.({ mode: "readwrite" })) ?? "granted";
    if (permission === "prompt") return { kind: "missing", why: UNLOCK, unlock: true };
    if (permission === "denied") return { kind: "missing", why: DENIED, unlock: true };
    try {
      for await (const entry of kept.handle.values()) {
        void entry;
        break;
      }
    } catch (err) {
      if (isNamed(err, "NotFoundError")) return { kind: "missing", why: GONE };
      return { kind: "missing", why: `The library's folder could not be opened: ${messageOf(err)}` };
    }
    return { kind: "open", root: kept.handle };
  }

  async function check(location: LibraryLocation): Promise<LibraryState> {
    const opened = await open(location);
    return opened.kind === "open" ? { kind: "here" } : opened;
  }

  /** Every file the library keeps under one of its folders, at any depth, passing over hidden names. */
  async function walk(root: FolderHandle, folder: string): Promise<{ handle: FileHandle; libraryName: string; file: File }[]> {
    let top: FolderHandle;
    try {
      top = await root.getDirectoryHandle(folder);
    } catch (err) {
      if (isNamed(err, "NotFoundError")) return [];
      if (isNamed(err, "TypeMismatchError")) throw new Error(`"${folder}" in the library is a file, not a folder.`);
      throw err;
    }
    const found: { handle: FileHandle; libraryName: string; file: File }[] = [];
    const pending: { folder: FolderHandle; path: string }[] = [{ folder: top, path: folder }];
    while (pending.length > 0) {
      const { folder: here, path } = pending.pop()!;
      for await (const entry of here.values()) {
        if (entry.name.startsWith(".")) continue;
        const libraryName = `${path}/${entry.name}`;
        if (entry.kind === "directory") pending.push({ folder: entry, path: libraryName });
        else if (typeOf(entry.name)) found.push({ handle: entry, libraryName, file: await entry.getFile() });
      }
    }
    return found;
  }

  async function idOf(libraryName: string, file: File): Promise<string> {
    return (await access.sha256Hex(`${libraryName}\u0000${file.size}\u0000${file.lastModified}`)).slice(0, 32);
  }

  async function list(location: LibraryLocation, folder: (typeof LIBRARY_FOLDERS)[number]): Promise<ListAnswer> {
    const opened = await open(location);
    if (opened.kind !== "open") return opened;
    const found = await walk(opened.root, folder);
    const files: (LibraryFile & { modifiedMs: number })[] = [];
    for (const { handle, libraryName, file } of found) {
      const type = typeOf(handle.name)!;
      const id = await idOf(libraryName, file);
      listed.set(id, { handle, libraryName });
      files.push({
        id,
        libraryName,
        name: handle.name,
        kind: kindOf(type),
        type,
        bytes: file.size,
        modifiedAt: new Date(file.lastModified).toISOString(),
        modifiedMs: file.lastModified,
      });
    }
    files.sort((a, b) => b.modifiedMs - a.modifiedMs || a.libraryName.localeCompare(b.libraryName));
    return { kind: "listed", files: files.map(({ id, libraryName, name, kind, type, bytes, modifiedAt }) => ({ id, libraryName, name, kind, type, bytes, modifiedAt })) };
  }

  function take(file: File): ChooseAnswer {
    const checked = checkMedia(file.name, file.size);
    if (checked.kind === "refused") return checked;
    const id = access.randomUuid();
    chosen.set(id, file);
    return { kind: "chosen", file: { id, ...checked.file } };
  }

  async function choose(location: LibraryLocation, fileId: string): Promise<ChooseAnswer> {
    const opened = await open(location);
    if (opened.kind !== "open") return { kind: "refused", why: opened.why };
    let found = listed.get(fileId);
    if (!found) {
      for (const folder of LIBRARY_FOLDERS) {
        for (const entry of await walk(opened.root, folder)) {
          if ((await idOf(entry.libraryName, entry.file)) === fileId) found = entry;
        }
      }
    }
    if (!found) return { kind: "refused", why: NOT_AS_LISTED };
    const file = await found.handle.getFile();
    if ((await idOf(found.libraryName, file)) !== fileId) return { kind: "refused", why: NOT_AS_LISTED };
    return take(file);
  }

  async function chooseLocation(): Promise<LocationAnswer> {
    let handle: FolderHandle;
    try {
      handle = await access.pickFolder();
    } catch (err) {
      if (isNamed(err, "AbortError")) return { kind: "cancelled" };
      return { kind: "refused", why: `The folder could not be chosen: ${messageOf(err)}` };
    }
    const permission = (await handle.requestPermission?.({ mode: "readwrite" })) ?? "granted";
    if (permission !== "granted") return { kind: "refused", why: NOT_ALLOWED_TO_SAVE };
    const before = await access.kept.get();
    const volumeId = before && (await before.handle.isSameEntry(handle)) ? before.volumeId : `chrome-${access.randomUuid().replaceAll("-", "")}`;
    await access.kept.set({ handle, volumeId });
    return { kind: "chosen", location: { location: handle.name, volumeId } };
  }

  async function unlock(location: LibraryLocation): Promise<LibraryState> {
    const kept = await access.kept.get();
    if (!kept) return { kind: "missing", why: NOT_CHOSEN };
    if (kept.volumeId !== location.volumeId) return { kind: "missing", why: OTHER_CHOSEN };
    const permission = (await kept.handle.requestPermission?.({ mode: "readwrite" })) ?? "granted";
    if (permission !== "granted") return { kind: "missing", why: permission === "denied" ? DENIED : UNLOCK, unlock: true };
    return check(location);
  }

  // ----- Sending a file to the media server -----

  async function upload(fileId: string, ticket: UploadTicket): Promise<UploadOutcome> {
    if (sending) return { kind: "failed", why: BUSY };
    const file = chosen.get(fileId);
    if (!file) return { kind: "failed", why: "That file is no longer chosen. Choose it again, then send it." };
    if (ticket.uploadUrl !== MEDIA_UPLOAD) return { kind: "failed", why: "GeekAPI named an upload address other than the media server's, so nothing was sent." };
    if (ticket.maxBytes < file.size) return { kind: "failed", why: "GeekAPI's upload ticket does not cover the whole file, so nothing was sent." };

    const letSleep = await access.keepAwake().catch(() => () => undefined);
    let percent = -1;
    tell({ phase: "sending", percent: 0 });
    const current = access.send(
      { url: ticket.uploadUrl, token: ticket.token, contentType: file.type || typeOf(file.name)!, file },
      {
        sent: (bytes) => {
          const now = file.size === 0 ? 100 : Math.min(100, Math.floor((bytes / file.size) * 100));
          if (now !== percent) tell({ phase: "sending", percent: (percent = now) });
        },
        bodyDone: () => tell({ phase: "confirming" }),
      },
    );
    sending = current;
    try {
      const { status, body } = await current.answer;
      return judge(status, body, ticket, file);
    } catch (err) {
      if (isNamed(err, "AbortError")) return { kind: "cancelled", why: "The upload was cancelled, so nothing was stored." };
      return { kind: "failed", why: UNREACHABLE };
    } finally {
      sending = null;
      chosen.delete(fileId);
      letSleep();
    }
  }

  function judge(status: number, body: string, ticket: UploadTicket, file: File): UploadOutcome {
    let answer: unknown = null;
    try {
      answer = JSON.parse(body);
    } catch {
      answer = null;
    }
    const record = answer !== null && typeof answer === "object" ? (answer as Record<string, unknown>) : {};
    if (status === 201) {
      if (record.mediaId === ticket.mediaId && record.bytes === file.size) return { kind: "uploaded", mediaId: ticket.mediaId, name: file.name, bytes: file.size };
      return { kind: "failed", why: "The media server answered that it stored a file, but not this one as sent. Send it again." };
    }
    const error = typeof record.error === "string" && record.error.trim() !== "" ? `: ${record.error.trim()}` : ".";
    return { kind: "failed", why: `The media server refused it (HTTP ${status})${error}` };
  }

  // ----- Saving a stored file into the library -----

  async function readSaved(root: FolderHandle): Promise<SavedEntry[]> {
    try {
      const folder = await root.getDirectoryHandle(SAVED_FOLDER);
      const text = await (await (await folder.getFileHandle(SAVED_FILE)).getFile()).text();
      const parsed: unknown = JSON.parse(text);
      const saved = parsed !== null && typeof parsed === "object" ? (parsed as { saved?: unknown }).saved : null;
      return Array.isArray(saved) ? saved.filter((entry): entry is SavedEntry => typeof entry?.mediaId === "string" && typeof entry?.libraryName === "string") : [];
    } catch (err) {
      if (isNamed(err, "NotFoundError")) return [];
      throw err;
    }
  }

  async function writeSaved(root: FolderHandle, saved: SavedEntry[]): Promise<void> {
    const folder = await root.getDirectoryHandle(SAVED_FOLDER, { create: true });
    const writable = await (await folder.getFileHandle(SAVED_FILE, { create: true })).createWritable();
    try {
      await writable.write(`${JSON.stringify({ saved }, null, 2)}\n`);
      await writable.close();
    } catch (err) {
      await writable.abort().catch(() => undefined);
      throw err;
    }
  }

  async function fileAt(root: FolderHandle, libraryName: string): Promise<File | null> {
    const parts = libraryName.split("/");
    try {
      let folder = root;
      for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part);
      return await (await folder.getFileHandle(parts.at(-1)!)).getFile();
    } catch {
      return null;
    }
  }

  async function saveOnce(location: LibraryLocation, request: SaveRequest): Promise<SaveAnswer> {
    const opened = await open(location);
    if (opened.kind !== "open") return opened;
    const root = opened.root;

    let saved: SavedEntry[];
    try {
      saved = await readSaved(root);
    } catch (err) {
      return { kind: "failed", why: `The library's list of saved files could not be read: ${messageOf(err)}` };
    }
    const already = saved.find((entry) => entry.mediaId === request.mediaId);
    if (already && (await fileAt(root, already.libraryName))?.size === already.bytes) return { kind: "saved", libraryName: already.libraryName };

    const named = savedName(request);
    if (named.kind === "failed") return named;
    if (!isMediaFetch(request.fetchUrl)) return { kind: "failed", why: "The address to fetch the file from is not the media server's, so it was not saved." };

    let response: Response;
    try {
      response = await access.fetch(request.fetchUrl, { headers: { Accept: request.contentType }, redirect: "error", cache: "no-store" });
    } catch {
      return { kind: "failed", why: "The media server could not be reached, so it was not saved. It is saved the next time the library is open." };
    }
    if (response.status !== 200) return { kind: "failed", why: `The media server answered HTTP ${response.status}, so it was not saved.` };
    if (response.headers.get("content-type") !== request.contentType) return { kind: "failed", why: "The media server sent another kind of file than was asked for, so it was not saved." };
    const lengthText = response.headers.get("content-length") ?? "";
    const length = /^\d+$/.test(lengthText) ? Number(lengthText) : NaN;
    if (!(length > 0) || length > MAX_BYTES[kindOf(request.contentType)]) return { kind: "failed", why: "The media server did not say a size this file can be, so it was not saved." };
    if (!response.body) return { kind: "failed", why: "The media server sent no file, so it was not saved." };

    let folder = root;
    try {
      for (const part of request.folder.split("/")) folder = await folder.getDirectoryHandle(part, { create: true });
    } catch (err) {
      return { kind: "failed", why: `The library's "${request.folder}" folder could not be made: ${messageOf(err)}` };
    }

    const free = await freeName(folder, request.folder, named.name);
    if (free.kind === "failed") return free;
    const placed = free.name;

    const writable = await (await folder.getFileHandle(placed, { create: true })).createWritable();
    let received = 0;
    try {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > length) throw new Error("The media server sent more than it said, so it was not saved.");
        await writable.write(value);
      }
      if (received !== length) throw new Error("The media server sent less than it said, so it was not saved.");
      await writable.close();
    } catch (err) {
      await writable.abort().catch(() => undefined);
      // Chrome made the file when it was named; it is this save's own, so a failed save takes it back and leaves nothing.
      await folder.removeEntry(placed).catch(() => undefined);
      return { kind: "failed", why: messageOf(err) };
    }

    const libraryName = `${request.folder}/${placed}`;
    try {
      await writeSaved(root, [...saved.filter((entry) => entry.mediaId !== request.mediaId), { mediaId: request.mediaId, libraryName, bytes: received, savedAt: new Date().toISOString() }]);
    } catch (err) {
      return { kind: "failed", why: `It was saved as ${libraryName}, but the library's list of saved files could not be written: ${messageOf(err)}` };
    }
    return { kind: "saved", libraryName };
  }

  /** The name a file is given in `folder`: its own, or "name (2)" and so on when that is taken, never another file's. */
  async function freeName(folder: FolderHandle, folderName: string, name: string): Promise<{ kind: "free"; name: string } | { kind: "failed"; why: string }> {
    for (let attempt = 1; attempt <= MOST_NAMES; attempt += 1) {
      const candidate = nameAt(name, attempt);
      try {
        await folder.getFileHandle(candidate);
      } catch (err) {
        if (isNamed(err, "NotFoundError")) return { kind: "free", name: candidate };
        if (!isNamed(err, "TypeMismatchError")) return { kind: "failed", why: `The library's "${folderName}" folder could not be read: ${messageOf(err)}` };
      }
    }
    return { kind: "failed", why: `Every name for "${name}" is taken in "${folderName}", so it was not saved.` };
  }

  /** Chrome's folder picker opened in the library, for the person to choose a folder inside it: the logos folder. */
  async function chooseFolder(location: LibraryLocation): Promise<FolderAnswer> {
    const opened = await open(location);
    if (opened.kind !== "open") return { kind: "refused", why: opened.why };
    let picked: FolderHandle;
    try {
      picked = await access.pickFolder(opened.root);
    } catch (err) {
      if (isNamed(err, "AbortError")) return { kind: "cancelled" };
      return { kind: "refused", why: `The folder could not be chosen: ${messageOf(err)}` };
    }
    const path = (await opened.root.resolve?.(picked)) ?? null;
    if (path === null) return { kind: "refused", why: `That folder is not inside your library (${opened.root.name}). Choose a folder inside it.` };
    if (path.length === 0) return { kind: "refused", why: "That is the library's own folder. Choose the folder inside it that holds your logos." };
    const folder = path.join("/");
    const problem = folderProblem(folder);
    return problem ? { kind: "refused", why: problem } : { kind: "chosen", folder };
  }

  /** Writes a file the page made (an account's logo file) under its name or a numbered one, never over another file. */
  async function write(location: LibraryLocation, request: WriteRequest): Promise<SaveAnswer> {
    const opened = await open(location);
    if (opened.kind !== "open") return opened;
    const named = writtenName(request);
    if (named.kind === "failed") return named;
    const badFolder = folderProblem(request.folder);
    if (badFolder) return { kind: "failed", why: badFolder };
    if (request.bytes.byteLength === 0 || request.bytes.byteLength > MAX_WRITTEN_BYTES) return { kind: "failed", why: "The file made is empty or too big, so it was not saved." };

    let folder: FolderHandle = opened.root;
    try {
      for (const part of request.folder.split("/")) folder = await folder.getDirectoryHandle(part, { create: true });
    } catch (err) {
      return { kind: "failed", why: `The library's "${request.folder}" folder could not be made: ${messageOf(err)}` };
    }
    const free = await freeName(folder, request.folder, named.name);
    if (free.kind === "failed") return free;

    let writable: Writable;
    try {
      writable = await (await folder.getFileHandle(free.name, { create: true })).createWritable();
    } catch (err) {
      await folder.removeEntry(free.name).catch(() => undefined);
      return { kind: "failed", why: isNamed(err, "NotAllowedError") ? NOT_ALLOWED_TO_SAVE : `"${free.name}" could not be written: ${messageOf(err)}` };
    }
    try {
      await writable.write(request.bytes);
      await writable.close();
    } catch (err) {
      await writable.abort().catch(() => undefined);
      // Chrome made the file when it was named; it is this write's own, so a failed write takes it back and leaves nothing.
      await folder.removeEntry(free.name).catch(() => undefined);
      return { kind: "failed", why: `"${free.name}" could not be written: ${messageOf(err)}` };
    }
    return { kind: "saved", libraryName: `${request.folder}/${free.name}` };
  }

  /** Saves of one file run one after another, so it is never written twice at once. */
  function save(location: LibraryLocation, request: SaveRequest): Promise<SaveAnswer> {
    const before = savesByMedia.get(request.mediaId) ?? Promise.resolve(null);
    const next = before.then(
      () => saveOnce(location, request),
      () => saveOnce(location, request),
    );
    const settled = next.finally(() => {
      if (savesByMedia.get(request.mediaId) === settled) savesByMedia.delete(request.mediaId);
    });
    savesByMedia.set(request.mediaId, settled);
    return next;
  }

  return {
    chooseMedia: async () => {
      try {
        return take(await access.pickFile(PICKER_ENDINGS));
      } catch (err) {
        if (isNamed(err, "AbortError")) return { kind: "cancelled" };
        return { kind: "refused", why: `The file could not be chosen: ${messageOf(err)}` };
      }
    },
    upload,
    cancel: async () => {
      sending?.abort();
    },
    onProgress: (listener) => {
      progressListeners.add(listener);
      return () => progressListeners.delete(listener);
    },
    library: {
      chooseLocation,
      check,
      list,
      choose,
      save,
      write,
      chooseFolder,
      unlock,
      onChange: (_location, listener: (change: LibraryChange) => void) => access.onFocus(() => listener({ kind: "drive" })),
    },
  };
}

/** The file picker's choices, by type, as the window's picker offers them. */
const PICKER_ENDINGS: Readonly<Record<string, string[]>> = {
  "video/mp4": [".mp4", ".m4v"],
  "video/quicktime": [".mov"],
  "video/webm": [".webm"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "image/avif": [".avif"],
  "image/gif": [".gif"],
  "image/svg+xml": [".svg"],
  "application/pdf": [".pdf"],
};
