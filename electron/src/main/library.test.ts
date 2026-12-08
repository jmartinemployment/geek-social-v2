import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { chmod, cp, lstat, mkdir, readFile, readdir, rename, rm, stat, symlink, unlink, utimes, writeFile, appendFile } from "node:fs/promises";
import { createServer, request as httpRequest, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join, relative, sep } from "node:path";
import { test, type TestContext } from "node:test";
import { CHANNEL, type LibraryChange, type LibraryLocation, type SaveRequest, type ToldChange } from "../shared/desktop.ts";
import { folder } from "../test/helpers.ts";
import { ChosenFiles } from "./chosen-file.ts";
import { DriveError } from "./drive.ts";
import { registerCalls, type Caller } from "./ipc.ts";
import { Library, TEMPORARY_PREFIX, savedName, type LibraryOptions } from "./library.ts";
import { fetchMedia } from "./media-fetch.ts";
import { Uploader } from "./uploader.ts";

const SEAGATE = "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F";
const tokenOf = (n: number) => `eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.file${n}`;
const fetchUrlOf = (n: number) => `https://geek-media.geekatyourspot.com/m/${tokenOf(n)}`;

/** Every file and folder under `root`, hidden ones too, as it is: a file by its size, date and identity, a folder by its date. */
async function snapshot(root: string, folderTimes = true): Promise<string[]> {
  const seen: string[] = [];
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const facts = await lstat(path);
    const name = relative(root, path).split(sep).join("/");
    if (facts.isSymbolicLink()) seen.push(`${name} link`);
    else if (facts.isDirectory()) seen.push(folderTimes ? `${name} folder ${facts.mtimeMs}` : `${name} folder`);
    else seen.push(`${name} file ${facts.size} ${facts.mtimeMs} ${facts.ino}`);
  }
  return seen.toSorted();
}

/**
 * Drives as the app sees them: folders under a Volumes folder of the test's own. Each drive's identity is that of the folder
 * itself, so a drive taken out and put back is the same drive, and another folder made at the same place is another drive.
 */
function drives(volumes: string) {
  const known = new Map<number, string>();
  const asked: string[] = [];
  const volumeIdOf = async (path: string) => {
    asked.push(path);
    const [name] = relative(volumes, path).split(sep);
    if (!name || name === "..") throw new DriveError("Not on a drive of the test's.");
    const { ino } = await stat(join(volumes, name));
    if (!known.has(ino)) known.set(ino, known.size === 0 ? SEAGATE : randomUUID().toUpperCase());
    return known.get(ino) ?? "";
  };
  return { volumeIdOf, asked };
}

/** The media server's /m/{token}, serving one file per token, and counting each fetch. */
async function mediaServer(t: TestContext) {
  const files = new Map<string, { bytes: Buffer; type: string }>();
  const fetched: string[] = [];
  let answer: ((token: string, response: ServerResponse) => unknown) | null = null;
  const server = createServer((request, response) => {
    const token = (request.url ?? "").replace(/^\/m\//, "");
    fetched.push(token);
    if (answer) return void answer(token, response);
    const file = files.get(token);
    if (!file) return response.writeHead(404, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "The file is no longer on the media server.", code: "not_found" }));
    response.writeHead(200, { "Content-Type": file.type, "Content-Length": file.bytes.length }).end(file.bytes);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return {
    files,
    fetched,
    answerWith: (now: typeof answer) => (answer = now),
    fetch: ((order) => fetchMedia({ ...order, open: (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port, path: url.pathname }, answered) })) satisfies LibraryOptions["fetch"],
  };
}

/** What the app tells, and a way to wait for the next change of a kind told to a watch. */
function hearing() {
  const told: ToldChange[] = [];
  const waiting: { watchId: string; kind: LibraryChange["kind"]; heard: () => void }[] = [];
  const tell = (watchId: string, change: LibraryChange) => {
    told.push({ watchId, change });
    for (const wait of waiting.filter((one) => one.watchId === watchId && one.kind === change.kind)) {
      waiting.splice(waiting.indexOf(wait), 1);
      wait.heard();
    }
  };
  const next = (watchId: string, kind: LibraryChange["kind"]) => new Promise<void>((heard) => waiting.push({ watchId, kind, heard }));
  return { told, tell, next };
}

/** A watch of the system's notices that the test fires by hand: what the system would say, said when the test says it. */
class FakeWatcher extends EventEmitter {
  closed = false;
  constructor(
    readonly path: string,
    readonly heard: (filename: string | null) => void,
  ) {
    super();
  }

  close(): void {
    this.closed = true;
  }
}

/** Every watch the library starts, of a folder and of /Volumes, in the order started. */
function watching() {
  const folders: FakeWatcher[] = [];
  const drives: FakeWatcher[] = [];
  return {
    folders,
    drives,
    open: () => folders.filter((watcher) => !watcher.closed),
    watchFolder: (path: string, heard: (filename: string | null) => void) => {
      const watcher = new FakeWatcher(path, heard);
      folders.push(watcher);
      return watcher;
    },
    watchDrives: (path: string, heard: () => void) => {
      const watcher = new FakeWatcher(path, () => heard());
      drives.push(watcher);
      return watcher;
    },
  };
}

async function setUp(t: TestContext, changes: Partial<LibraryOptions> = {}) {
  const root = await folder(t);
  const volumes = join(root, "Volumes");
  const drive = join(volumes, "Seagate");
  const location = join(drive, "library");
  await mkdir(location, { recursive: true });
  const appData = join(root, "app-data");
  const temporary = join(root, "temporary");
  await mkdir(temporary);
  const identity = drives(volumes);
  const media = await mediaServer(t);
  const ears = hearing();
  const watches = watching();
  const folders: (string | null)[] = [];
  const troubles: string[] = [];
  const files = new ChosenFiles({ ask: async () => assert.fail("the file picker was shown") });
  const library = new Library({
    settingsFile: join(appData, "media-library.json"),
    askFolder: async () => folders.shift() ?? null,
    volumeIdOf: identity.volumeIdOf,
    files,
    tell: ears.tell,
    volumes,
    trouble: (message) => troubles.push(message),
    fetch: media.fetch,
    temporary,
    watchFolder: watches.watchFolder,
    watchDrives: watches.watchDrives,
    ...changes,
  });
  t.after(() => library.unwatchAll());
  /** Chooses `path` in the app's folder window. */
  const chooseFolder = async (path: string) => {
    folders.push(path);
    const answer = await library.chooseLocation();
    assert.equal(answer.kind, "chosen", JSON.stringify(answer));
    return answer.kind === "chosen" ? answer.location : assert.fail();
  };
  return { root, volumes, drive, location, appData, temporary, identity, media, ears, watches, folders, troubles, files, library, chooseFolder };
}

const request = (n: number, changes: Partial<SaveRequest> = {}): SaveRequest => ({
  mediaId: `7c9e6679-7425-40de-944b-${String(n).padStart(12, "0")}`,
  fetchUrl: fetchUrlOf(n),
  folder: "video/shorts",
  name: "talk.mp4 (clip 1)",
  contentType: "video/mp4",
  ...changes,
});

async function write(path: string, text: string, modified?: Date) {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
  if (modified) await utimes(path, modified, modified);
}

test("a folder chosen in the app's folder window is kept in the app's own settings, and nothing is written into it", async (t) => {
  const { location, appData, library, chooseFolder, folders } = await setUp(t);
  await write(join(location, "video", "sample-10s.mp4"), "ten seconds");
  const before = await snapshot(location);

  const chosen = await chooseFolder(location);
  assert.deepEqual(chosen, { location, volumeId: SEAGATE });
  assert.deepEqual(await library.check(chosen), { kind: "here" });
  assert.deepEqual(await snapshot(location), before);
  const kept = JSON.parse(await readFile(join(appData, "media-library.json"), "utf8")) as { locations: { location: string; volumeId: string }[] };
  assert.deepEqual(kept.locations.map(({ location: where, volumeId }) => ({ location: where, volumeId })), [{ location, volumeId: SEAGATE }]);

  assert.deepEqual(await library.chooseLocation(), { kind: "cancelled" });
  folders.push(join(location, "video", "sample-10s.mp4"));
  assert.deepEqual(await library.chooseLocation(), { kind: "refused", why: "That is not a folder." });
  folders.push(join(location, "nowhere"));
  assert.deepEqual(await library.chooseLocation(), { kind: "refused", why: "That folder could not be opened (ENOENT)." });
  folders.push("library");
  assert.deepEqual(await library.chooseLocation(), { kind: "refused", why: "The folder window gave no whole path for that folder." });
  assert.deepEqual(await snapshot(location), before);
});

test("a folder whose drive has no identity cannot be chosen, and the reason is said", async (t) => {
  const { root, library, folders } = await setUp(t);
  const elsewhere = join(root, "Network Share");
  await mkdir(elsewhere);
  folders.push(elsewhere);
  assert.deepEqual(await library.chooseLocation(), { kind: "refused", why: "Not on a drive of the test's." });
});

test("only a location chosen on this computer is read: any other is missing, and its drive is never asked about", async (t) => {
  const { volumes, location, library, identity, chooseFolder } = await setUp(t);
  const other = join(volumes, "Seagate", "someone else");
  await write(join(other, "video", "private.mp4"), "private");
  const before = await snapshot(other);
  const notChosen: LibraryLocation = { location: other, volumeId: SEAGATE };
  const never = "This folder has not been chosen in the Geek-Social-v2 app on this computer. Choose it in the Library's settings.";

  assert.deepEqual(await library.check(notChosen), { kind: "missing", why: never });
  assert.deepEqual(await library.list(notChosen, "video"), { kind: "missing", why: never });
  assert.deepEqual(await library.choose(notChosen, "0123456789abcdef0123456789abcdef"), { kind: "refused", why: never });
  assert.deepEqual(await library.save(notChosen, request(1)), { kind: "missing", why: never });
  assert.deepEqual(identity.asked, []);

  const chosen = await chooseFolder(location);
  assert.deepEqual(await library.check({ location, volumeId: "11111111-2222-3333-4444-555555555555" }), {
    kind: "missing",
    why: "The folder was chosen on this computer on another drive than the library's. Choose the library's folder again in the Library's settings.",
  });
  assert.deepEqual(await library.check(notChosen), { kind: "missing", why: never });
  assert.ok(identity.asked.every((path) => path === chosen.location));
  assert.deepEqual(await snapshot(other), before);
});

test("a drive is known by its identity and not its name: another drive at the same place is missing", async (t) => {
  const { root, drive, location, library, chooseFolder } = await setUp(t);
  await write(join(location, "video", "talk.mp4"), "talk");
  const chosen = await chooseFolder(location);
  // Another drive, named the same and holding the same folders, is mounted where the library's was.
  await rename(drive, join(root, "the real drive, out"));
  await cp(join(root, "the real drive, out"), drive, { recursive: true });
  const words = "The folder at the library's place is not on the library's drive: the drive is out, or another drive is mounted where it was.";
  assert.deepEqual(await library.check(chosen), { kind: "missing", why: words });
  assert.deepEqual(await library.list(chosen, "video"), { kind: "missing", why: words });
  assert.deepEqual(await library.save(chosen, request(1)), { kind: "missing", why: words });
  // The library's own drive comes back.
  await rm(drive, { recursive: true });
  await rename(join(root, "the real drive, out"), drive);
  assert.deepEqual(await library.check(chosen), { kind: "here" });
});

test("a drive that is out is missing, and the library is here again when it is back", async (t) => {
  const { root, drive, location, library, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  await rename(drive, join(root, "out"));
  assert.deepEqual(await library.check(chosen), { kind: "missing", why: "The library's folder cannot be found: its drive is out, or the folder was moved or renamed." });
  await rename(join(root, "out"), drive);
  assert.deepEqual(await library.check(chosen), { kind: "here" });
});

test("listing walks every folder under the one asked for, lists the kinds staging takes, and never a hidden file, a link or Post-History", async (t) => {
  const { root, location, library, chooseFolder } = await setUp(t);
  const day = (n: number) => new Date(Date.UTC(2026, 11, n, 12));
  await write(join(location, "video", "sample-10s.mp4"), "ten seconds", day(1));
  await write(join(location, "video", "shorts", "talk.mp4 (clip 1).mp4"), "a short", day(3));
  await write(join(location, "video", "Client A", "2026", "raw.MOV"), "raw footage", day(2));
  await write(join(location, "video", "notes.txt"), "not media", day(4));
  await write(join(location, "video", ".hidden.mp4"), "hidden", day(5));
  await write(join(location, "video", `${TEMPORARY_PREFIX}1234`), "a save under way", day(5));
  await write(join(location, "video", ".private", "secret.mp4"), "hidden folder", day(5));
  await write(join(location, "video", ".geeksocial-library.json"), "an old marker", day(5));
  await write(join(location, "Images", "generated", "made.avif"), "avif", day(2));
  await write(join(location, "Images", "logo.png"), "png", day(1));
  await write(join(location, "Ads", "spring sale.JPG"), "jpeg", day(1));
  await write(join(location, "Ads", "summer.jpeg"), "jpeg too", day(2));
  await write(join(location, "Post-History", "old post.mp4"), "past", day(6));
  await write(join(location, "at the top.mp4"), "not in a folder", day(6));
  await write(join(root, "outside.mp4"), "outside the library");
  await symlink(join(root, "outside.mp4"), join(location, "video", "linked.mp4"));
  await symlink(root, join(location, "video", "linked folder"));
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);

  const video = await library.list(chosen, "video");
  assert.equal(video.kind, "listed");
  if (video.kind !== "listed") return;
  assert.deepEqual(
    video.files.map((file) => ({ ...file, id: "x" })),
    [
      { id: "x", libraryName: "video/shorts/talk.mp4 (clip 1).mp4", name: "talk.mp4 (clip 1).mp4", kind: "video", type: "video/mp4", bytes: 7, modifiedAt: day(3).toISOString() },
      { id: "x", libraryName: "video/Client A/2026/raw.MOV", name: "raw.MOV", kind: "video", type: "video/quicktime", bytes: 11, modifiedAt: day(2).toISOString() },
      { id: "x", libraryName: "video/sample-10s.mp4", name: "sample-10s.mp4", kind: "video", type: "video/mp4", bytes: 11, modifiedAt: day(1).toISOString() },
    ],
  );
  for (const file of video.files) assert.match(file.id, /^[0-9a-f]{32}$/);
  assert.equal(new Set(video.files.map((file) => file.id)).size, 3);
  assert.equal(JSON.stringify(video).includes(root), false, "no path is listed");

  const names = async (folderName: "Images" | "Documents" | "Ads") => {
    const listed = await library.list(chosen, folderName);
    return listed.kind === "listed" ? listed.files.map((file) => `${file.libraryName} ${file.kind} ${file.type}`) : listed;
  };
  assert.deepEqual(await names("Images"), ["Images/generated/made.avif image image/avif", "Images/logo.png image image/png"]);
  assert.deepEqual(await names("Ads"), ["Ads/summer.jpeg image image/jpeg", "Ads/spring sale.JPG image image/jpeg"]);
  assert.deepEqual(await names("Documents"), [], "a folder not made yet holds nothing");
  assert.deepEqual(await snapshot(location), before, "listing wrote, removed and renamed nothing");
});

test("Post-History is never read: the library lists and chooses with it unreadable", async (t) => {
  const { location, library, chooseFolder } = await setUp(t);
  await write(join(location, "video", "talk.mp4"), "talk");
  await write(join(location, "Post-History", "old.mp4"), "past");
  const chosen = await chooseFolder(location);
  await chmod(join(location, "Post-History"), 0o000);
  try {
    for (const folderName of ["video", "Images", "Documents", "Ads"] as const) assert.equal((await library.list(chosen, folderName)).kind, "listed");
    const listed = await library.list(chosen, "video");
    const id = listed.kind === "listed" ? listed.files[0].id : assert.fail();
    assert.equal((await library.choose(chosen, id)).kind, "chosen");
  } finally {
    await chmod(join(location, "Post-History"), 0o755);
  }
});

test("a library folder that is a link is not followed: it cannot be listed or saved into", async (t) => {
  const { root, location, library, chooseFolder, media } = await setUp(t);
  const elsewhere = join(root, "elsewhere");
  await write(join(elsewhere, "away.mp4"), "away");
  await symlink(elsewhere, join(location, "video"));
  const chosen = await chooseFolder(location);
  const before = { library: await snapshot(location), elsewhere: await snapshot(elsewhere) };
  await assert.rejects(library.list(chosen, "video"), /^LibraryReadError: "video" in the library is not a folder \(it is a file or a link\), so it cannot be listed\.$/);
  media.files.set(tokenOf(1), { bytes: Buffer.from("a short"), type: "video/mp4" });
  assert.deepEqual(await library.save(chosen, request(1, { folder: "video/shorts" })), { kind: "failed", why: '"video" in the library is not a folder (it is a file or a link), so nothing was saved.' });
  assert.deepEqual({ library: await snapshot(location), elsewhere: await snapshot(elsewhere) }, before, "nothing was written through the link");
});

test("choosing a listed file makes it the one to upload, exactly as the file picker does, and a changed file is refused", async (t) => {
  const { location, library, files, chooseFolder } = await setUp(t);
  await write(join(location, "Ads", "spring sale.png"), "an ad");
  await write(join(location, "Documents", "carousel.pdf"), "a pdf");
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);
  const listed = await library.list(chosen, "Ads");
  const ad = listed.kind === "listed" ? listed.files[0] : assert.fail();

  const answer = await library.choose(chosen, ad.id);
  assert.equal(answer.kind, "chosen");
  if (answer.kind !== "chosen") return;
  assert.deepEqual({ ...answer.file, id: "x" }, { id: "x", name: "spring sale.png", bytes: 5, type: "image/png" });
  assert.equal(files.get(answer.file.id)?.path, join(location, "Ads", "spring sale.png"));
  assert.equal(JSON.stringify(answer).includes(location), false);
  assert.deepEqual(await snapshot(location), before);

  await appendFile(join(location, "Ads", "spring sale.png"), " changed");
  const gone = "That file is not in the library as it was listed: it was changed, moved or removed. Look at the library again.";
  assert.deepEqual(await library.choose(chosen, ad.id), { kind: "refused", why: gone });
  assert.deepEqual(await library.choose(chosen, "0123456789abcdef0123456789abcdef"), { kind: "refused", why: gone });
});

test("a save fetches the file whole, writes it under a hidden name and then its own, and changes nothing else in the library", async (t) => {
  const { location, temporary, library, media, chooseFolder } = await setUp(t);
  await write(join(location, "video", "sample-10s.mp4"), "ten seconds");
  const chosen = await chooseFolder(location);
  const before = await snapshot(location, false);
  const short = Buffer.alloc(2_000_000, "a short cut from the talk ");
  media.files.set(tokenOf(1), { bytes: short, type: "video/mp4" });

  assert.deepEqual(await library.save(chosen, request(1)), { kind: "saved", libraryName: "video/shorts/talk.mp4 (clip 1).mp4" });
  const saved = join(location, "video", "shorts", "talk.mp4 (clip 1).mp4");
  assert.ok((await readFile(saved)).equals(short), "the saved file is the fetched file, byte for byte");
  const after = await snapshot(location, false);
  assert.deepEqual(
    after.filter((entry) => !before.includes(entry)).map((entry) => entry.replace(/ file .*$/, " file")),
    [".geek-social-v2 folder", ".geek-social-v2/saved.json file", "video/shorts folder", "video/shorts/talk.mp4 (clip 1).mp4 file"],
    "the save added its file, the folder it goes in, and the library's hidden list of saved files, and nothing else",
  );
  assert.deepEqual(before.filter((entry) => !after.includes(entry)), [], "nothing in the library was removed, renamed or changed");
  assert.deepEqual(await readdir(temporary), [], "the fetched copy on this computer is gone");
});

test("a save never goes over another file: a name taken gets (2), (3), and every kind goes in its own folder", async (t) => {
  const { location, library, media, chooseFolder } = await setUp(t);
  await write(join(location, "Images", "made.png"), "the person's own image");
  await write(join(location, "Images", "made (2).png"), "another of theirs");
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);
  media.files.set(tokenOf(1), { bytes: Buffer.from("an AI image"), type: "image/png" });
  media.files.set(tokenOf(2), { bytes: Buffer.from("a carousel"), type: "application/pdf" });
  media.files.set(tokenOf(3), { bytes: Buffer.from("a person's video"), type: "video/quicktime" });
  media.files.set(tokenOf(4), { bytes: Buffer.from("another AI image"), type: "image/png" });

  assert.deepEqual(await library.save(chosen, request(1, { folder: "Images", name: "made.png", contentType: "image/png" })), { kind: "saved", libraryName: "Images/made (3).png" });
  assert.deepEqual(await library.save(chosen, request(2, { folder: "Documents", name: "Carousel", contentType: "application/pdf" })), { kind: "saved", libraryName: "Documents/Carousel.pdf" });
  assert.deepEqual(await library.save(chosen, request(3, { folder: "video", name: "launch.mov", contentType: "video/quicktime" })), { kind: "saved", libraryName: "video/launch.mov" });
  assert.deepEqual(await library.save(chosen, request(4, { folder: "Images", name: "made.png", contentType: "image/png" })), { kind: "saved", libraryName: "Images/made (4).png" });

  const after = await snapshot(location);
  for (const entry of before.filter((one) => one.includes(" file "))) assert.ok(after.includes(entry), `${entry} is untouched`);
  assert.equal(await readFile(join(location, "Images", "made.png"), "utf8"), "the person's own image");
  assert.equal(await readFile(join(location, "Images", "made (3).png"), "utf8"), "an AI image");
  assert.equal(after.some((entry) => entry.includes(TEMPORARY_PREFIX)), false);
});

test("a file the website made is written into Logos under its name, beside a taken one as (2), never over it, and nothing else is changed", async (t) => {
  const { location, library, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const logo = { folder: "Logos", name: "LinkedIn Page white logo 300x300.png", contentType: "image/png", bytes: new Uint8Array(png) } as const;

  assert.deepEqual(await library.write(chosen, logo), { kind: "saved", libraryName: "Logos/LinkedIn Page white logo 300x300.png" });
  assert.ok((await readFile(join(location, "Logos", "LinkedIn Page white logo 300x300.png"))).equals(png));
  assert.deepEqual(await library.write(chosen, { ...logo, bytes: new Uint8Array([9]) }), { kind: "saved", libraryName: "Logos/LinkedIn Page white logo 300x300 (2).png" });
  assert.ok((await readFile(join(location, "Logos", "LinkedIn Page white logo 300x300.png"))).equals(png), "the first file is as it was");
  assert.deepEqual((await readdir(join(location, "Logos"))).toSorted(), ["LinkedIn Page white logo 300x300 (2).png", "LinkedIn Page white logo 300x300.png"]);

  // Beside logos kept in Images/Logos, as Jeff keeps them.
  assert.deepEqual(await library.write(chosen, { ...logo, folder: "Images/Logos" }), { kind: "saved", libraryName: "Images/Logos/LinkedIn Page white logo 300x300.png" });
  assert.ok((await readFile(join(location, "Images", "Logos", "LinkedIn Page white logo 300x300.png"))).equals(png));

  const misnamed = await library.write(chosen, { ...logo, name: "logo.jpg" });
  assert.equal(misnamed.kind, "failed");
  assert.deepEqual((await readdir(join(location, "Logos"))).length, 2, "a refused write writes nothing");
});

test("the folder window opens in the library, and a folder chosen inside it is answered by its path below it", async (t) => {
  const asked: string[] = [];
  let answer: string | null = null;
  const { location, library, chooseFolder } = await setUp(t, { askFolderIn: async (start) => (asked.push(start), answer) });
  const chosen = await chooseFolder(location);

  answer = join(location, "Images", "Logos");
  assert.deepEqual(await library.chooseFolder(chosen), { kind: "chosen", folder: "Images/Logos" });
  assert.deepEqual(asked, [location]);

  answer = null;
  assert.deepEqual(await library.chooseFolder(chosen), { kind: "cancelled" });
  answer = location;
  assert.equal((await library.chooseFolder(chosen)).kind, "refused");
  answer = join(location, "..");
  assert.equal((await library.chooseFolder(chosen)).kind, "refused");
  answer = join(location, "Post-History", "Logos");
  assert.equal((await library.chooseFolder(chosen)).kind, "refused");
});

test("a save is done once per file: asked again it answers the same name and writes nothing, until that file is gone or changed", async (t) => {
  const { location, appData, library, media, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  media.files.set(tokenOf(1), { bytes: Buffer.from("a short"), type: "video/mp4" });
  const name = "video/shorts/talk.mp4 (clip 1).mp4";

  // Asked twice at once (the layout's pass and a MediaMade notice), the file is fetched and saved once.
  const both = await Promise.all([library.save(chosen, request(1)), library.save(chosen, request(1))]);
  assert.deepEqual(both, [
    { kind: "saved", libraryName: name },
    { kind: "saved", libraryName: name },
  ]);
  assert.deepEqual(media.fetched, [tokenOf(1)]);

  // GeekAPI could not be told: the next pass asks again, and nothing is written.
  const before = await snapshot(location);
  assert.deepEqual(await library.save(chosen, request(1)), { kind: "saved", libraryName: name });
  assert.deepEqual(media.fetched, [tokenOf(1)]);
  assert.deepEqual(await snapshot(location), before);
  // The list of saved files is the library's own, shared with Chrome; the app's settings keep only the locations.
  const kept = await readFile(join(location, ".geek-social-v2", "saved.json"), "utf8");
  assert.match(kept, /"libraryName": "video\/shorts\/talk\.mp4 \(clip 1\)\.mp4"/);
  assert.doesNotMatch(await readFile(join(appData, "media-library.json"), "utf8"), /"saved"/);

  // The person changed it: it is saved again as a new file, and theirs is left as it is.
  await appendFile(join(location, ...name.split("/")), ", trimmed by hand");
  assert.deepEqual(await library.save(chosen, request(1)), { kind: "saved", libraryName: "video/shorts/talk.mp4 (clip 1) (2).mp4" });
  assert.equal(await readFile(join(location, ...name.split("/")), "utf8"), "a short, trimmed by hand");

  // The person removed it: it is saved again.
  await unlink(join(location, "video", "shorts", "talk.mp4 (clip 1) (2).mp4"));
  assert.deepEqual(await library.save(chosen, request(1)), { kind: "saved", libraryName: "video/shorts/talk.mp4 (clip 1) (2).mp4" });
  assert.deepEqual(media.fetched, [tokenOf(1), tokenOf(1), tokenOf(1)]);
});

test("a save that cannot be done writes nothing into the library, and says why", async (t) => {
  const { location, temporary, library, media, chooseFolder } = await setUp(t);
  await write(join(location, "video", "sample-10s.mp4"), "ten seconds");
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);
  media.files.set(tokenOf(1), { bytes: Buffer.from("a short"), type: "video/mp4" });
  media.files.set(tokenOf(2), { bytes: Buffer.from("a png"), type: "image/png" });

  for (const [asked, why] of [
    [request(1, { name: "../outside.mp4" }), "The file's name has a folder in it, so it was not saved."],
    [request(1, { name: "..\\outside.mp4" }), "The file's name has a folder in it, so it was not saved."],
    [request(1, { name: ".hidden.mp4" }), 'The file\'s name ".hidden.mp4" would hide it, so it was not saved.'],
    [request(1, { name: "ta\u0007lk.mp4" }), "The file's name has a control character in it, so it was not saved."],
    [request(1, { folder: "Images" }), 'A video/mp4 file does not go in "Images", so it was not saved.'],
    [request(2, { folder: "Images", name: "ad.jpg", contentType: "image/png" }), "The file is named as image/jpeg, but the media server keeps it as image/png, so it was not saved."],
    [request(1, { fetchUrl: "https://evil.example/m/a.b.c" }), "The file's address is not the media server's, so nothing was fetched."],
    [request(9), "The media server refused the fetch (HTTP 404): The file is no longer on the media server."],
    [request(2, { folder: "Images", name: "ad.png", contentType: "image/jpeg" }), "The file is named as image/png, but the media server keeps it as image/jpeg, so it was not saved."],
    [request(1, { folder: "Images", name: "ad", contentType: "image/png" }), "The media server says the file is video/mp4, not image/png, so it was not saved."],
  ] as const) {
    assert.deepEqual(await library.save(chosen, asked), { kind: "failed", why }, JSON.stringify(asked));
  }

  media.answerWith((_token, response) => {
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": 1000 });
    response.write("only part of it", () => response.socket?.destroy());
  });
  const cut = await library.save(chosen, request(3));
  assert.equal(cut.kind, "failed");
  assert.match(cut.kind === "failed" ? cut.why : "", /^The fetch stopped after 15 bytes of 1 KB/);

  assert.deepEqual(await snapshot(location), before, "nothing was written, removed or renamed in the library");
  assert.deepEqual(await readdir(temporary), [], "nothing is left in the computer's temporary folder");
});

test("a drive taken out while its file is fetched is missing, and nothing is written", async (t) => {
  const { root, drive, location, temporary, library, media, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);
  media.answerWith(async (_token, response) => {
    await rename(drive, join(root, "out"));
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": 7 }).end("a short");
  });
  assert.deepEqual(await library.save(chosen, request(1)), { kind: "missing", why: "The library's folder cannot be found: its drive is out, or the folder was moved or renamed." });
  await rename(join(root, "out"), drive);
  assert.deepEqual(await snapshot(location), before);
  assert.deepEqual(await readdir(temporary), []);
});

test("closing the app stops a save under way, and the save leaves nothing behind", async (t) => {
  const { location, temporary, library, media, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const before = await snapshot(location);
  const started = Promise.withResolvers<void>();
  media.answerWith((_token, response) => {
    response.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": 1_000_000 });
    response.write(Buffer.alloc(1000), () => started.resolve());
  });
  const saving = library.save(chosen, request(1));
  await started.promise;
  assert.equal(library.saving, true);
  await library.cancelSaves();
  const answer = await saving;
  assert.equal(answer.kind, "failed");
  assert.match(answer.kind === "failed" ? answer.why : "", /^The save was cancelled after .* had been fetched, so nothing was saved\.$/);
  assert.equal(library.saving, false);
  assert.deepEqual(await snapshot(location), before);
  assert.deepEqual(await readdir(temporary), []);
});

test("the name a staged file is saved under: its own, given its type's ending when it has none", () => {
  for (const [name, contentType, folderName, saved] of [
    ["talk.mp4 (clip 1)", "video/mp4", "video/shorts", "talk.mp4 (clip 1).mp4"],
    ["talk.mp4", "video/mp4", "video", "talk.mp4"],
    ["talk.M4V", "video/mp4", "video", "talk.M4V"],
    ["launch", "video/quicktime", "video", "launch.mov"],
    ["made", "image/webp", "Images", "made.webp"],
    ["ad.JPEG", "image/jpeg", "Images", "ad.JPEG"],
    ["Carousel 3 Dec", "application/pdf", "Documents", "Carousel 3 Dec.pdf"],
  ] as const) {
    assert.deepEqual(savedName({ name, contentType, folder: folderName }), { kind: "ok", name: saved }, name);
  }
  for (const [contentType, folderName] of [
    ["video/mp4", "Images"],
    ["video/mp4", "Documents"],
    ["image/png", "video"],
    ["image/png", "video/shorts"],
    ["application/pdf", "Images"],
  ] as const) {
    assert.equal(savedName({ name: "x", contentType, folder: folderName }).kind, "failed", `${contentType} in ${folderName}`);
  }
});

test("only changes in the four folders are told: nothing hidden, nothing of a save under way, nothing in Post-History", async (t) => {
  const { location, library, ears, watches, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const watchId = randomUUID();
  await library.watch(watchId, chosen);
  const [folderWatch] = watches.open();
  assert.equal(folderWatch.path, location);

  for (const filename of ["video/recorded.mp4", "video/shorts/talk.mp4 (clip 1).mp4", `video\\Client A\\raw.mov`, "Images/made.webp", "Documents/carousel.pdf", "Ads/spring.png", "Ads", null]) {
    folderWatch.heard(filename);
  }
  assert.deepEqual(
    ears.told.map((told) => told.change.kind),
    ["files", "files", "files", "files", "files", "files", "files", "files"],
  );
  ears.told.length = 0;
  for (const filename of [
    "Post-History/old post.mp4",
    "Post-History",
    "at the top.mp4",
    "Other/elsewhere.mp4",
    ".DS_Store",
    "video/.DS_Store",
    `video/shorts/${TEMPORARY_PREFIX}0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f`,
    "video/.private/secret.mp4",
  ]) {
    folderWatch.heard(filename);
  }
  assert.deepEqual(ears.told, []);
});

test("the folder going away is told as a change of drive, and a check that finds it here listens again", async (t) => {
  const { location, library, ears, watches, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const watchId = randomUUID();
  await library.watch(watchId, chosen);
  const [first] = watches.open();

  first.emit("error", Object.assign(new Error("watch ended"), { code: "EPERM" }));
  assert.deepEqual(ears.told, [{ watchId, change: { kind: "drive" } }]);
  assert.equal(first.closed, true);
  first.heard("video/late.mp4");
  assert.equal(ears.told.length, 1, "a watch that ended says nothing more");

  assert.deepEqual(await library.check(chosen), { kind: "here" });
  const [second] = watches.open();
  assert.notEqual(second, first);
  second.heard("video/after.mp4");
  assert.deepEqual(ears.told.at(-1), { watchId, change: { kind: "files" } });
});

test("a drive going out and coming back is heard in /Volumes: the library is checked again, and the page told", async (t) => {
  const { root, volumes, drive, location, library, ears, watches, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const watchId = randomUUID();
  await library.watch(watchId, chosen);
  const [drivesWatch] = watches.drives;
  assert.equal(drivesWatch.path, volumes);
  const [folderWatch] = watches.open();

  await rename(drive, join(root, "out"));
  let told = ears.next(watchId, "drive");
  drivesWatch.heard(null);
  await told;
  assert.equal(folderWatch.closed, true, "the folder of a drive that is out is not listened to");
  assert.deepEqual(watches.open(), []);

  await rename(join(root, "out"), drive);
  told = ears.next(watchId, "drive");
  drivesWatch.heard(null);
  await told;
  assert.equal(watches.open().length, 1, "the folder is listened to again once its drive is back");
  assert.deepEqual(await library.check(chosen), { kind: "here" });
});

test("unwatching stops the telling, and the last watch stopped stops hearing /Volumes", async (t) => {
  const { location, library, ears, watches, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const first = randomUUID();
  const second = randomUUID();
  await library.watch(first, chosen);
  await library.watch(second, chosen);
  assert.equal(watches.drives.length, 1, "one watch of /Volumes serves every page");
  const [firstFolder, secondFolder] = watches.open();

  library.unwatch(first);
  assert.equal(firstFolder.closed, true);
  firstFolder.heard("video/new.mp4");
  secondFolder.heard("video/new.mp4");
  assert.deepEqual(ears.told, [{ watchId: second, change: { kind: "files" } }]);
  assert.equal(watches.drives[0].closed, false);

  library.unwatch(second);
  library.unwatch(second);
  assert.equal(secondFolder.closed, true);
  assert.equal(watches.drives[0].closed, true);
  secondFolder.heard("video/newer.mp4");
  watches.drives[0].heard(null);
  assert.equal(ears.told.length, 1);
});

test("a page that goes stops every one of its watches", async (t) => {
  const { location, library, ears, watches, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  for (let n = 0; n < 3; n += 1) await library.watch(randomUUID(), chosen);
  assert.equal(watches.open().length, 3);
  library.unwatchAll();
  assert.deepEqual(watches.open(), []);
  assert.equal(watches.drives[0].closed, true);
  for (const watcher of watches.folders) watcher.heard("video/new.mp4");
  assert.deepEqual(ears.told, []);
});

test("a folder that cannot be listened to is told as a change of drive, and a fault in listening is said to the person", async (t) => {
  for (const [code, troubled] of [
    ["ENOENT", false],
    ["EMFILE", true],
  ] as const) {
    const watchFolder = () => {
      throw Object.assign(new Error("could not watch"), { code });
    };
    const { location, library, ears, troubles, chooseFolder } = await setUp(t, { watchFolder });
    const chosen = await chooseFolder(location);
    const watchId = randomUUID();
    await library.watch(watchId, chosen);
    assert.deepEqual(ears.told, [{ watchId, change: { kind: "drive" } }], code);
    assert.deepEqual(troubles.length > 0, troubled, code);
  }
  const watchDrives = () => {
    throw Object.assign(new Error("could not watch"), { code: "EACCES" });
  };
  const { location, library, troubles, chooseFolder } = await setUp(t, { watchDrives });
  await library.watch(randomUUID(), await chooseFolder(location));
  assert.deepEqual(troubles, ["The app cannot hear drives come and go (EACCES). Look at the library again after plugging its drive in or out."]);
});

test("a watch the app refuses is refused loudly: the same watch twice", async (t) => {
  const { location, library, chooseFolder } = await setUp(t);
  const chosen = await chooseFolder(location);
  const watchId = randomUUID();
  await library.watch(watchId, chosen);
  await assert.rejects(library.watch(watchId, chosen), /That watch is already listening\./);
});

test("a page listening before this computer has chosen the folder is told once it is chosen, and listened to", async (t) => {
  const { location, library, ears, watches, folders } = await setUp(t);
  const workspace: LibraryLocation = { location, volumeId: SEAGATE };
  const watchId = randomUUID();
  await library.watch(watchId, workspace);
  assert.equal((await library.check(workspace)).kind, "missing");
  assert.deepEqual(watches.open(), [], "a folder not chosen here is not listened to");

  const told = ears.next(watchId, "drive");
  folders.push(location);
  assert.deepEqual(await library.chooseLocation(), { kind: "chosen", location: workspace });
  await told;
  const [folderWatch] = watches.open();
  assert.equal(folderWatch.path, location);
  folderWatch.heard("Images/downloaded.webp");
  assert.deepEqual(ears.told.at(-1), { watchId, change: { kind: "files" } });
});

test("the website never learns a path through the bridge, and the location it is given is the one it chose", async (t) => {
  const { root, location, library, files, media, ears, folders } = await setUp(t);
  await write(join(location, "Ads", "Acme Secret Client ad.png"), "an ad");
  media.files.set(tokenOf(1), { bytes: Buffer.from("a short"), type: "video/mp4" });
  const website = "https://geek-social.geekatyourspot.com";
  const caller: Caller = { senderFrame: { url: `${website}/library`, parent: null } };
  const handlers = new Map<string, (event: Caller, ...values: unknown[]) => unknown>();
  const uploader = new Uploader({ files, progress: () => undefined, awake: (work) => work() });
  registerCalls((channel, handler) => handlers.set(channel, handler), { website, files, uploader, library });
  const answers: unknown[] = [];
  const ask = async (channel: string, ...values: unknown[]) => {
    const answer = await handlers.get(channel)?.(caller, ...values);
    answers.push(answer);
    return answer;
  };

  folders.push(location);
  const chosen = (await ask(CHANNEL.libraryChooseLocation)) as { kind: "chosen"; location: LibraryLocation };
  assert.deepEqual(chosen, { kind: "chosen", location: { location, volumeId: SEAGATE } });
  const watchId = randomUUID();
  await ask(CHANNEL.libraryWatch, watchId, chosen.location);
  await ask(CHANNEL.libraryCheck, chosen.location);
  const listed = (await ask(CHANNEL.libraryList, chosen.location, "Ads")) as { kind: "listed"; files: { id: string }[] };
  await ask(CHANNEL.libraryChoose, chosen.location, listed.files[0].id);
  await ask(CHANNEL.librarySave, chosen.location, request(1));
  await ask(CHANNEL.libraryUnwatch, watchId);

  const everything = JSON.stringify([...answers.slice(1), ...ears.told]);
  assert.equal(everything.includes(root), false, "no path below or beside the location was told");
  assert.match(everything, /Acme Secret Client ad\.png/, "names below the location are told, as GeekAPI's library_name");
});

test("the app's own record that cannot be read is said, never taken as empty", async (t) => {
  const { appData, location, library } = await setUp(t);
  await mkdir(appData);
  await writeFile(join(appData, "media-library.json"), "not json");
  await assert.rejects(library.check({ location, volumeId: SEAGATE }), /The app's own record of the Media Library is not JSON, so it cannot be read\./);
  await writeFile(join(appData, "media-library.json"), JSON.stringify({ locations: [{ location }], saved: [] }));
  await assert.rejects(library.check({ location, volumeId: SEAGATE }), /holds something it does not write/);
});
