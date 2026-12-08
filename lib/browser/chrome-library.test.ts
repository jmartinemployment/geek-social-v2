import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import type { UploadProgress } from "@/lib/browser/app-bridge";
import { createChromeApp, type ChromeAccess, type KeptFolder, type SendEvents, type SendRequest, type Sending } from "@/lib/browser/chrome-library";
import { MEDIA_UPLOAD, type UploadTicket } from "@/lib/upload/ticket";
import { FakeFolder } from "@/test/fake-folder";

/** Chrome as the library meets it: one folder to pick, the kept folder, the media server's answers, and the window's focus. */
function chrome(
  options: { pick?: FakeFolder | Error; inside?: (root: FakeFolder) => FakeFolder | Error; fetch?: typeof fetch; answer?: (request: SendRequest, events: SendEvents) => Sending } = {},
) {
  const root = new FakeFolder("Geek Media");
  let kept: KeptFolder | null = null;
  const focus = new Set<() => void>();
  const sent: SendRequest[] = [];
  const access: ChromeAccess = {
    pickFolder: async (start) => {
      const pick = start ? (options.inside?.(root) ?? root) : (options.pick ?? root);
      if (pick instanceof Error) throw pick;
      return pick;
    },
    pickFile: async () => {
      throw new DOMException("The person closed the picker.", "AbortError");
    },
    kept: { get: async () => kept, set: async (next) => void (kept = next) },
    fetch: options.fetch ?? (async () => new Response("", { status: 500 })),
    send: (request, events) => {
      sent.push(request);
      return options.answer ? options.answer(request, events) : { answer: Promise.reject(new Error("network")), abort: () => undefined };
    },
    onFocus: (listener) => {
      focus.add(listener);
      return () => focus.delete(listener);
    },
    keepAwake: async () => () => undefined,
    randomUuid: () => randomUUID(),
    sha256Hex: async (text) => createHash("sha256").update(text).digest("hex"),
  };
  return { app: createChromeApp(access), root, sent, focus: () => focus.forEach((listener) => listener()), kept: () => kept };
}

async function chosen(app: ReturnType<typeof chrome>["app"]) {
  const answer = await app.library.chooseLocation();
  assert.equal(answer.kind, "chosen");
  return (answer as Extract<typeof answer, { kind: "chosen" }>).location;
}

const ticketFor = (bytes: number): UploadTicket => ({
  mediaId: "11111111-2222-4333-8444-555555555555",
  uploadUrl: MEDIA_UPLOAD,
  token: "a.b.c",
  expiresAt: "2026-12-07T19:00:00Z",
  maxBytes: bytes,
});

// ----- Choosing the folder, and whether it is here -----

test("a folder chosen in Chrome is kept by its name with an id of its own, and choosing it again keeps the same id", async () => {
  const { app, kept } = chrome();
  const first = await chosen(app);
  assert.equal(first.location, "Geek Media");
  assert.match(first.volumeId, /^chrome-[0-9a-f]{32}$/);
  assert.equal(kept()?.volumeId, first.volumeId);

  const again = await chosen(app);
  assert.equal(again.volumeId, first.volumeId);
});

test("another folder chosen later gets a new id, so the library's saved location no longer matches it", async () => {
  const other = new FakeFolder("Elsewhere");
  const one = chrome();
  const first = await chosen(one.app);
  const two = chrome({ pick: other });
  const second = await chosen(two.app);
  assert.notEqual(first.volumeId, second.volumeId);
  assert.deepEqual(await one.app.library.check({ location: "Geek Media", volumeId: "chrome-elsewhere" }), {
    kind: "missing",
    why: "Another folder was chosen in this browser. Choose the library's folder again in the Library's settings.",
  });
});

test("closing Chrome's folder window is a cancel, not a refusal", async () => {
  const { app } = chrome({ pick: new DOMException("closed", "AbortError") });
  assert.deepEqual(await app.library.chooseLocation(), { kind: "cancelled" });
});

test("no folder chosen in this browser says so; a remembered folder that needs Chrome's permission again offers Unlock", async () => {
  const { app, root } = chrome();
  assert.deepEqual(await app.library.check({ location: "Geek Media", volumeId: "chrome-x" }), {
    kind: "missing",
    why: "This folder has not been chosen in this browser. Choose it in the Library's settings.",
  });

  const location = await chosen(app);
  assert.deepEqual(await app.library.check(location), { kind: "here" });

  root.permission = "prompt";
  const locked = await app.library.check(location);
  assert.equal(locked.kind, "missing");
  assert.equal(locked.kind === "missing" && locked.unlock, true);
  assert.match(locked.kind === "missing" ? locked.why : "", /press Unlock/);

  assert.deepEqual(await app.library.unlock!(location), { kind: "here" });
});

test("a folder Chrome is told never to open says where to allow it; a folder that is gone says so", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);

  root.permission = "denied";
  root.answerWhenAsked = "denied";
  const denied = await app.library.unlock!(location);
  assert.match(denied.kind === "missing" ? denied.why : "", /Chrome's site settings/);

  root.permission = "granted";
  root.gone = true;
  const gone = await app.library.check(location);
  assert.match(gone.kind === "missing" ? gone.why : "", /not there any more/);
});

// ----- The list -----

test("each folder lists the files the library keeps at any depth, newest first, passing over hidden ones and others", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);
  root.put("Images/older.png", "png", Date.UTC(2026, 11, 1));
  root.put("Images/Logos/white.webp", "webp", Date.UTC(2026, 11, 6));
  root.put("Images/notes.txt", "not a picture", Date.UTC(2026, 11, 7));
  root.put("Images/.hidden.png", "hidden", Date.UTC(2026, 11, 7));
  root.put(".geek-social-v2/saved.json", "{}");

  const answer = await app.library.list(location, "Images");
  assert.equal(answer.kind, "listed");
  const files = answer.kind === "listed" ? answer.files : [];
  assert.deepEqual(
    files.map((file) => [file.libraryName, file.type, file.kind, file.bytes]),
    [
      ["Images/Logos/white.webp", "image/webp", "image", 4],
      ["Images/older.png", "image/png", "image", 3],
    ],
  );
  for (const file of files) assert.match(file.id, /^[0-9a-f]{32}$/);
  assert.deepEqual(await app.library.list(location, "Documents"), { kind: "listed", files: [] });
});

test("a listed file is chosen to send; one changed since the listing is refused, and so is an empty one", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);
  const clip = root.put("video/talk.mp4", "0123456789");
  root.put("Documents/empty.pdf", "");

  const listed = await app.library.list(location, "video");
  const id = listed.kind === "listed" ? listed.files[0]!.id : "";
  const answer = await app.library.choose(location, id);
  assert.equal(answer.kind, "chosen");
  assert.deepEqual(answer.kind === "chosen" ? { name: answer.file.name, bytes: answer.file.bytes, type: answer.file.type } : null, {
    name: "talk.mp4",
    bytes: 10,
    type: "video/mp4",
  });

  clip.lastModified += 60_000;
  assert.deepEqual(await app.library.choose(location, id), {
    kind: "refused",
    why: "That file is not in the library as it was listed: it was changed, moved or removed. Look at the library again.",
  });

  const documents = await app.library.list(location, "Documents");
  const emptyId = documents.kind === "listed" ? documents.files[0]!.id : "";
  assert.deepEqual(await app.library.choose(location, emptyId), { kind: "refused", why: '"empty.pdf" is empty.' });
});

// ----- Sending to the media server -----

async function chosenFile(app: ReturnType<typeof chrome>["app"], root: FakeFolder) {
  const location = await chosen(app);
  root.put("Images/logo.png", "0123456789");
  const listed = await app.library.list(location, "Images");
  const answer = await app.library.choose(location, listed.kind === "listed" ? listed.files[0]!.id : "");
  return answer.kind === "chosen" ? answer.file : assert.fail("not chosen");
}

test("a file is sent with its ticket and its type, its progress is told, and a 201 naming it is stored", async () => {
  const { app, root, sent } = chrome({
    answer: (_request, events) => {
      events.sent(5);
      events.sent(10);
      events.bodyDone();
      return { answer: Promise.resolve({ status: 201, body: JSON.stringify({ mediaId: ticketFor(10).mediaId, bytes: 10 }) }), abort: () => undefined };
    },
  });
  const file = await chosenFile(app, root);
  const progress: UploadProgress[] = [];
  app.onProgress((step) => progress.push(step));

  const outcome = await app.upload(file.id, ticketFor(10));

  assert.deepEqual(outcome, { kind: "uploaded", mediaId: ticketFor(10).mediaId, name: "logo.png", bytes: 10 });
  assert.equal(sent[0]!.url, MEDIA_UPLOAD);
  assert.equal(sent[0]!.token, "a.b.c");
  assert.equal(sent[0]!.contentType, "image/png");
  assert.deepEqual(progress, [
    { phase: "sending", percent: 0 },
    { phase: "sending", percent: 50 },
    { phase: "sending", percent: 100 },
    { phase: "confirming" },
  ]);
});

test("a refusal says the media server's words; no answer at all says it could not be reached; a cancel says so", async () => {
  const refused = chrome({ answer: () => ({ answer: Promise.resolve({ status: 413, body: JSON.stringify({ error: "Too large." }) }), abort: () => undefined }) });
  const file = await chosenFile(refused.app, refused.root);
  assert.deepEqual(await refused.app.upload(file.id, ticketFor(10)), { kind: "failed", why: "The media server refused it (HTTP 413): Too large." });

  const offline = chrome();
  const second = await chosenFile(offline.app, offline.root);
  assert.deepEqual(await offline.app.upload(second.id, ticketFor(10)), {
    kind: "failed",
    why: "The media server could not be reached, so nothing was stored. Check the connection, then send it again.",
  });

  const cancelled = chrome({ answer: () => ({ answer: Promise.reject(new DOMException("cancelled", "AbortError")), abort: () => undefined }) });
  const third = await chosenFile(cancelled.app, cancelled.root);
  assert.equal((await cancelled.app.upload(third.id, ticketFor(10))).kind, "cancelled");
});

test("a ticket for another address, or for less than the whole file, sends nothing", async () => {
  const { app, root, sent } = chrome();
  const file = await chosenFile(app, root);
  assert.equal((await app.upload(file.id, { ...ticketFor(10), uploadUrl: "https://elsewhere.test/upload" })).kind, "failed");
  assert.equal((await app.upload(file.id, ticketFor(9))).kind, "failed");
  assert.equal(sent.length, 0);
});

// ----- Saving into the library -----

const FETCH_URL = "https://geek-media.geekatyourspot.com/m/aaa.bbb.ccc";

const serving = (body: string, type = "image/png", length = String(new TextEncoder().encode(body).byteLength)): typeof fetch =>
  async () => new Response(body, { status: 200, headers: { "content-type": type, "content-length": length } });

test("a stored file is saved under its own name with its ending, recorded in the library's saved list, and not written twice", async () => {
  let fetches = 0;
  const fetchOnce: typeof fetch = async (input, init) => {
    fetches += 1;
    return serving("PNGDATA")(input, init);
  };
  const { app, root } = chrome({ fetch: fetchOnce });
  const location = await chosen(app);
  const request = { mediaId: "m-1", fetchUrl: FETCH_URL, folder: "Images" as const, name: "ad spend", contentType: "image/png" as const };

  assert.deepEqual(await app.library.save(location, request), { kind: "saved", libraryName: "Images/ad spend.png" });
  assert.equal(root.at("Images/ad spend.png")?.text(), "PNGDATA");
  const saved = JSON.parse(root.at(".geek-social-v2/saved.json")!.text()) as { saved: { mediaId: string; libraryName: string; bytes: number }[] };
  assert.deepEqual(
    saved.saved.map(({ mediaId, libraryName, bytes }) => ({ mediaId, libraryName, bytes })),
    [{ mediaId: "m-1", libraryName: "Images/ad spend.png", bytes: 7 }],
  );

  assert.deepEqual(await app.library.save(location, request), { kind: "saved", libraryName: "Images/ad spend.png" });
  assert.equal(fetches, 1);
});

test("a name already taken is saved beside it as (2), never over it", async () => {
  const { app, root } = chrome({ fetch: serving("NEW") });
  const location = await chosen(app);
  root.put("Images/logo.png", "OLD");

  const answer = await app.library.save(location, { mediaId: "m-2", fetchUrl: FETCH_URL, folder: "Images", name: "logo.png", contentType: "image/png" });

  assert.deepEqual(answer, { kind: "saved", libraryName: "Images/logo (2).png" });
  assert.equal(root.at("Images/logo.png")?.text(), "OLD");
  assert.equal(root.at("Images/logo (2).png")?.text(), "NEW");
});

test("a file the media server sends short, or as another type, is not saved and leaves nothing behind", async () => {
  const short = chrome({ fetch: serving("ABC", "image/png", "10") });
  const location = await chosen(short.app);
  const answer = await short.app.library.save(location, { mediaId: "m-3", fetchUrl: FETCH_URL, folder: "Images", name: "cut.png", contentType: "image/png" });
  assert.deepEqual(answer, { kind: "failed", why: "The media server sent less than it said, so it was not saved." });
  assert.equal(short.root.at("Images/cut.png"), null);

  const wrong = chrome({ fetch: serving("ABC", "image/jpeg") });
  const there = await chosen(wrong.app);
  const refused = await wrong.app.library.save(there, { mediaId: "m-4", fetchUrl: FETCH_URL, folder: "Images", name: "x.png", contentType: "image/png" });
  assert.equal(refused.kind, "failed");
  assert.equal(wrong.root.at("Images/x.png"), null);
});

test("only the media server's /m/ addresses are fetched, and a file for another kind's folder is refused", async () => {
  const { app } = chrome({ fetch: serving("X") });
  const location = await chosen(app);
  assert.deepEqual(
    await app.library.save(location, { mediaId: "m-5", fetchUrl: "https://elsewhere.test/m/a.b.c", folder: "Images", name: "a.png", contentType: "image/png" }),
    { kind: "failed", why: "The address to fetch the file from is not the media server's, so it was not saved." },
  );
  assert.deepEqual(
    await app.library.save(location, { mediaId: "m-6", fetchUrl: FETCH_URL, folder: "Documents", name: "a.png", contentType: "image/png" }),
    { kind: "failed", why: 'A image/png file does not go in "Documents", so it was not saved.' },
  );
});

test("the library is read again when the window comes back to the front", async () => {
  const { app, focus } = chrome();
  const location = await chosen(app);
  const heard: string[] = [];
  const stop = app.library.onChange(location, (change) => heard.push(change.kind));
  focus();
  stop();
  focus();
  assert.deepEqual(heard, ["drive"]);
});

// ----- Files the page makes (each account's logo files, plans/workflow-ready-to-test.md Step 2a, Phase E) -----

test("a file the page made is written into Logos under its name, beside a taken one as (2), never over it", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

  const first = await app.library.write!(location, { folder: "Logos", name: "LinkedIn Page white logo 300x300.png", contentType: "image/png", bytes: png });
  assert.deepEqual(first, { kind: "saved", libraryName: "Logos/LinkedIn Page white logo 300x300.png" });
  assert.deepEqual(root.at("Logos/LinkedIn Page white logo 300x300.png")?.bytes, png);

  const again = await app.library.write!(location, { folder: "Logos", name: "LinkedIn Page white logo 300x300.png", contentType: "image/png", bytes: new Uint8Array([9]) });
  assert.deepEqual(again, { kind: "saved", libraryName: "Logos/LinkedIn Page white logo 300x300 (2).png" });
  assert.deepEqual(root.at("Logos/LinkedIn Page white logo 300x300.png")?.bytes, png);
});

test("a file the page made is written into Images/Logos, beside logos kept there, making the folder when it is missing", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);
  root.put("Images/Logos/GeekAtYourSpotWhite.svg", "<svg/>");

  const written = await app.library.write!(location, { folder: "Images/Logos", name: "Facebook Page white logo 320x320.png", contentType: "image/png", bytes: new Uint8Array([1, 2]) });
  assert.deepEqual(written, { kind: "saved", libraryName: "Images/Logos/Facebook Page white logo 320x320.png" });
  assert.deepEqual(root.at("Images/Logos/Facebook Page white logo 320x320.png")?.bytes, new Uint8Array([1, 2]));
  assert.equal(root.at("Images/Logos/GeekAtYourSpotWhite.svg")?.text(), "<svg/>");
});

test("a file the page made with a name for another type, or nothing in it, is not written; nor is one with no folder here", async () => {
  const { app, root } = chrome();
  const location = await chosen(app);

  const misnamed = await app.library.write!(location, { folder: "Logos", name: "logo.png", contentType: "image/jpeg", bytes: new Uint8Array([1]) });
  assert.equal(misnamed.kind, "failed");
  const empty = await app.library.write!(location, { folder: "Logos", name: "logo.jpg", contentType: "image/jpeg", bytes: new Uint8Array() });
  assert.equal(empty.kind, "failed");
  assert.equal(root.at("Logos/logo.png"), null);
  assert.equal(root.at("Logos/logo.jpg"), null);

  root.gone = true;
  const gone = await app.library.write!(location, { folder: "Logos", name: "logo.jpg", contentType: "image/jpeg", bytes: new Uint8Array([1]) });
  assert.equal(gone.kind, "missing");
});

// ----- The logos folder, chosen inside the library (Jeff, 8 Dec 2026: "Change how the logo folder is chosen") -----

test("a folder chosen inside the library is answered by its path below it, as Images/Logos", async () => {
  const { app } = chrome({ inside: (root) => root.folder("Images/Logos") });
  const location = await chosen(app);
  assert.deepEqual(await app.library.chooseFolder!(location), { kind: "chosen", folder: "Images/Logos" });
});

test("a folder outside the library, the library itself, or Post-History is refused, and closing the picker is a cancel", async () => {
  const elsewhere = new FakeFolder("Desktop");
  const outside = chrome({ inside: () => elsewhere });
  assert.deepEqual(await outside.app.library.chooseFolder!(await chosen(outside.app)), {
    kind: "refused",
    why: "That folder is not inside your library (Geek Media). Choose a folder inside it.",
  });

  const itself = chrome({ inside: (root) => root });
  assert.equal((await itself.app.library.chooseFolder!(await chosen(itself.app))).kind, "refused");

  const theirs = chrome({ inside: (root) => root.folder("Post-History/Logos") });
  assert.equal((await theirs.app.library.chooseFolder!(await chosen(theirs.app))).kind, "refused");

  const closed = chrome({ inside: () => new DOMException("The person closed the picker.", "AbortError") });
  assert.deepEqual(await closed.app.library.chooseFolder!(await chosen(closed.app)), { kind: "cancelled" });
});

test("a file the page made is not written into a folder outside the ones the library reads", async () => {
  const { app } = chrome();
  const location = await chosen(app);
  const refused = await app.library.write!(location, { folder: "Post-History", name: "logo.png", contentType: "image/png", bytes: new Uint8Array([1]) });
  assert.equal(refused.kind, "failed");
});
