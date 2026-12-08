import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { CHANNEL, TOLD, type ChooseAnswer, type LibraryLocation, type SaveRequest, type UploadProgress, type UploadTicket } from "../shared/desktop.ts";
import { folder } from "../test/helpers.ts";
import { ChosenFiles } from "./chosen-file.ts";
import { isWebsite, registerCalls, type Caller, type Parts } from "./ipc.ts";
import { sendFile } from "./media-upload.ts";
import { Uploader } from "./uploader.ts";

const WEBSITE = "https://geek-social.geekatyourspot.com";
const OURS: Caller = { senderFrame: { url: `${WEBSITE}/uploads`, parent: null } };
const FILE_ID = "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00";
const LOCATION: LibraryLocation = { location: "/Volumes/Seagate/library", volumeId: "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F" };
const LISTED_ID = "0123456789abcdef0123456789abcdef";
const WATCH_ID = "3b241101-e2bb-4255-8caf-4136c566a962";
const SAVE: SaveRequest = {
  mediaId: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  fetchUrl: "https://geek-media.geekatyourspot.com/m/eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  folder: "video/shorts",
  name: "talk.mp4 (clip 1)",
  contentType: "video/mp4",
};
const TICKET: UploadTicket = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://geek-media.geekatyourspot.com/upload",
  token: "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  expiresAt: "2026-12-03T18:15:00+00:00",
  maxBytes: 1000,
};

/** An account's logo file the website made (plans/workflow-ready-to-test.md Step 2a, Phase E). */
const WRITE = { folder: "Logos", name: "LinkedIn Page white logo 300x300.png", contentType: "image/png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) };

function setUp(changes: Partial<Parts> = {}) {
  const handlers = new Map<string, (event: Caller, ...values: unknown[]) => unknown>();
  const did: string[] = [];
  let busy = false;
  registerCalls((channel, handler) => handlers.set(channel, handler), {
    website: WEBSITE,
    files: {
      choose: async () => {
        did.push("choose");
        return { kind: "cancelled" } satisfies ChooseAnswer;
      },
    },
    uploader: {
      get busy() {
        return busy;
      },
      start: async (fileId, ticket) => {
        did.push(`upload ${fileId} ${ticket.mediaId}`);
        return { kind: "failed", why: "x" };
      },
      cancel: () => void did.push("cancel upload"),
    },
    library: {
      chooseLocation: async () => {
        did.push("choose location");
        return { kind: "cancelled" };
      },
      check: async (location) => {
        did.push(`check ${location.location}`);
        return { kind: "here" };
      },
      list: async (location, folder) => {
        did.push(`list ${location.location} ${folder}`);
        return { kind: "listed", files: [] };
      },
      choose: async (location, fileId) => {
        did.push(`choose ${location.location} ${fileId}`);
        return { kind: "cancelled" };
      },
      save: async (location, request) => {
        did.push(`save ${location.location} ${request.mediaId} ${request.folder} ${request.name}`);
        return { kind: "saved", libraryName: `${request.folder}/${request.name}.mp4` };
      },
      write: async (location, request) => {
        did.push(`write ${location.location} ${request.folder} ${request.name} ${request.contentType} ${request.bytes.byteLength}`);
        return { kind: "saved", libraryName: `${request.folder}/${request.name}` };
      },
      chooseFolder: async (location) => {
        did.push(`choose folder in ${location.location}`);
        return { kind: "chosen", folder: "Images/Logos" };
      },
      watch: async (watchId, location) => void did.push(`watch ${watchId} ${location.volumeId}`),
      unwatch: (watchId) => void did.push(`unwatch ${watchId}`),
    },
    ...changes,
  });
  const ask = async (channel: string, values: unknown[] = [], from: Caller = OURS) => handlers.get(channel)?.(from, ...values);
  return { handlers, did, ask, setBusy: (now: boolean) => (busy = now) };
}

test("every call the website can make is answered, and no other", () => {
  const { handlers } = setUp();
  assert.deepEqual([...handlers.keys()].toSorted(), Object.values(CHANNEL).filter((channel) => !TOLD.includes(channel)).toSorted());
});

test("only the window's main frame showing the website is heard: not GeekOAuth's pages, another site, or a frame inside a page", async () => {
  const { ask, did } = setUp();
  for (const senderFrame of [
    null,
    { url: "https://auth.geekatyourspot.com/Account/Login", parent: null },
    { url: "https://evil.example/", parent: null },
    { url: "https://geek-social.geekatyourspot.com.evil.example/uploads", parent: null },
    { url: "http://geek-social.geekatyourspot.com/uploads", parent: null },
    { url: `${WEBSITE}/uploads`, parent: {} },
    { url: "file:///index.html", parent: null },
    { url: "nonsense", parent: null },
  ]) {
    assert.equal(isWebsite({ senderFrame }, WEBSITE), false, JSON.stringify(senderFrame));
    for (const channel of Object.values(CHANNEL)) {
      if (TOLD.includes(channel)) continue;
      await assert.rejects(ask(channel, [], { senderFrame }), /did not come from the Geek-Social-v2 website/);
    }
  }
  assert.equal(isWebsite(OURS, WEBSITE), true);
  assert.deepEqual(did, []);
});

test("a call that carries anything else is refused before anything is done", async () => {
  const { ask, did } = setUp();
  for (const [channel, values] of [
    [CHANNEL.fileChoose, ["/etc/passwd"]],
    [CHANNEL.uploadStart, ["/Users/someone/talk.mp4", TICKET]],
    [CHANNEL.uploadStart, [FILE_ID]],
    [CHANNEL.uploadStart, [FILE_ID, "https://evil.example/upload"]],
    [CHANNEL.uploadStart, [FILE_ID, { ...TICKET, extra: "x" }]],
    [CHANNEL.uploadStart, [FILE_ID, { ...TICKET, mediaId: "not-an-id" }]],
    [CHANNEL.uploadStart, [FILE_ID, { ...TICKET, token: "not a token" }]],
    [CHANNEL.uploadStart, [FILE_ID, { ...TICKET, maxBytes: -1 }]],
    [CHANNEL.uploadStart, [FILE_ID, { ...TICKET, expiresAt: "tomorrow" }]],
    [CHANNEL.uploadStart, [FILE_ID, TICKET, "extra"]],
    [CHANNEL.uploadStart, []],
    [CHANNEL.uploadCancel, ["now"]],
    [CHANNEL.libraryChooseLocation, ["/Users/someone"]],
    [CHANNEL.libraryCheck, []],
    [CHANNEL.libraryCheck, ["/Volumes/Seagate/library"]],
    [CHANNEL.libraryCheck, [{ location: LOCATION.location }]],
    [CHANNEL.libraryCheck, [{ ...LOCATION, extra: "x" }]],
    [CHANNEL.libraryCheck, [{ ...LOCATION, location: "" }]],
    [CHANNEL.libraryCheck, [{ ...LOCATION, location: `/${"a".repeat(1024)}` }]],
    [CHANNEL.libraryCheck, [{ ...LOCATION, volumeId: "v".repeat(65) }]],
    [CHANNEL.libraryList, [LOCATION, "Post-History"]],
    [CHANNEL.libraryList, [LOCATION, "video/shorts"]],
    [CHANNEL.libraryList, [LOCATION, "../.."]],
    [CHANNEL.libraryList, [LOCATION]],
    [CHANNEL.libraryChoose, [LOCATION, "/Volumes/Seagate/library/video/talk.mp4"]],
    [CHANNEL.libraryChoose, [LOCATION, LISTED_ID.toUpperCase()]],
    [CHANNEL.libraryChoose, [LOCATION, `${LISTED_ID}0`]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, folder: "Ads" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, folder: "Post-History" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, folder: "../elsewhere" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, mediaId: "not-an-id" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, contentType: "text/html" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, name: "" }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, name: "a".repeat(256) }]],
    [CHANNEL.librarySave, [LOCATION, { ...SAVE, extra: "x" }]],
    [CHANNEL.librarySave, [LOCATION, { fetchUrl: SAVE.fetchUrl, folder: SAVE.folder, name: SAVE.name, contentType: SAVE.contentType }]],
    [CHANNEL.librarySave, [LOCATION]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, folder: "Images/Logos/../.." }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, folder: "../elsewhere" }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, contentType: "image/svg+xml" }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, bytes: "PNG" }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, bytes: new Uint8Array() }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, bytes: new Uint8Array(20 * 1024 * 1024 + 1) }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, name: "" }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, extra: "x" }]],
    [CHANNEL.libraryWrite, [LOCATION]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, folder: "Post-History" }]],
    [CHANNEL.libraryWrite, [LOCATION, { ...WRITE, folder: "Images/.hidden" }]],
    [CHANNEL.libraryChooseFolder, []],
    [CHANNEL.libraryChooseFolder, ["/Volumes/Seagate/library"]],
    [CHANNEL.libraryWatch, ["not-an-id", LOCATION]],
    [CHANNEL.libraryWatch, [WATCH_ID]],
    [CHANNEL.libraryUnwatch, ["/Volumes/Seagate/library"]],
  ] as const) {
    await assert.rejects(ask(channel, [...values]), /carries something the Geek-Social-v2 website does not send/, `${channel} ${JSON.stringify(values)}`);
  }
  assert.deepEqual(did, []);
});

test("each call does what it says", async () => {
  const { ask, did } = setUp();
  await ask(CHANNEL.fileChoose);
  await ask(CHANNEL.uploadStart, [FILE_ID, TICKET]);
  await ask(CHANNEL.uploadCancel);
  await ask(CHANNEL.libraryChooseLocation);
  await ask(CHANNEL.libraryCheck, [LOCATION]);
  for (const folder of ["video", "Images", "Documents", "Ads"]) await ask(CHANNEL.libraryList, [LOCATION, folder]);
  await ask(CHANNEL.libraryChoose, [LOCATION, LISTED_ID]);
  assert.deepEqual(await ask(CHANNEL.librarySave, [LOCATION, SAVE]), { kind: "saved", libraryName: "video/shorts/talk.mp4 (clip 1).mp4" });
  for (const folder of ["video", "Images", "Documents"]) await ask(CHANNEL.librarySave, [LOCATION, { ...SAVE, folder }]);
  assert.deepEqual(await ask(CHANNEL.libraryWrite, [LOCATION, WRITE]), { kind: "saved", libraryName: `Logos/${WRITE.name}` });
  await ask(CHANNEL.libraryWrite, [LOCATION, { ...WRITE, folder: "Images/Logos" }]);
  assert.deepEqual(await ask(CHANNEL.libraryChooseFolder, [LOCATION]), { kind: "chosen", folder: "Images/Logos" });
  await ask(CHANNEL.libraryWatch, [WATCH_ID, LOCATION]);
  await ask(CHANNEL.libraryUnwatch, [WATCH_ID]);
  assert.deepEqual(did, [
    "choose",
    `upload ${FILE_ID} ${TICKET.mediaId}`,
    "cancel upload",
    "choose location",
    `check ${LOCATION.location}`,
    `list ${LOCATION.location} video`,
    `list ${LOCATION.location} Images`,
    `list ${LOCATION.location} Documents`,
    `list ${LOCATION.location} Ads`,
    `choose ${LOCATION.location} ${LISTED_ID}`,
    `save ${LOCATION.location} ${SAVE.mediaId} video/shorts ${SAVE.name}`,
    `save ${LOCATION.location} ${SAVE.mediaId} video ${SAVE.name}`,
    `save ${LOCATION.location} ${SAVE.mediaId} Images ${SAVE.name}`,
    `save ${LOCATION.location} ${SAVE.mediaId} Documents ${SAVE.name}`,
    `write ${LOCATION.location} Logos ${WRITE.name} image/png 4`,
    `write ${LOCATION.location} Images/Logos ${WRITE.name} image/png 4`,
    `choose folder in ${LOCATION.location}`,
    `watch ${WATCH_ID} ${LOCATION.volumeId}`,
    `unwatch ${WATCH_ID}`,
  ]);
});

test("another file cannot be chosen, in the picker or in the library, while one is being uploaded", async () => {
  const { ask, did, setBusy } = setUp();
  setBusy(true);
  const busy = { kind: "refused", why: "Wait for the upload to finish, or cancel it, before choosing another file." };
  assert.deepEqual(await ask(CHANNEL.fileChoose), busy);
  assert.deepEqual(await ask(CHANNEL.libraryChoose, [LOCATION, LISTED_ID]), busy);
  assert.deepEqual(did, []);
});

/** The media server, storing what it is sent. */
async function mediaServer(t: TestContext, mediaId: string) {
  const authorizations: (string | undefined)[] = [];
  const server = createServer();
  server.on("checkContinue", (request: IncomingMessage, response: ServerResponse) => {
    authorizations.push(request.headers.authorization);
    response.writeContinue();
    let bytes = 0;
    request.on("data", (part: Buffer) => (bytes += part.length));
    request.on("end", () => response.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ mediaId, bytes })));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { authorizations, port };
}

test("the website never receives a path, through a whole upload, and the ticket it handed over reaches the media server", async (t) => {
  const root = await folder(t);
  const where = join(root, "Clients", "Acme Secret Project");
  await mkdir(where, { recursive: true });
  const path = join(where, "Launch talk.mp4");
  await writeFile(path, Buffer.alloc(200_000, 7));
  const media = await mediaServer(t, TICKET.mediaId);

  const told: unknown[] = [];
  const files = new ChosenFiles({ ask: async () => path });
  const uploader = new Uploader({
    files,
    progress: (now: UploadProgress) => told.push(now),
    awake: (work) => work(),
    send: (order) => sendFile({ ...order, open: (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port: media.port, path: url.pathname }, answered) }),
  });
  const handlers = new Map<string, (event: Caller, ...values: unknown[]) => unknown>();
  const library: Parts["library"] = {
    chooseLocation: () => assert.fail("the library was asked"),
    check: () => assert.fail("the library was asked"),
    list: () => assert.fail("the library was asked"),
    choose: () => assert.fail("the library was asked"),
    save: () => assert.fail("the library was asked"),
    write: () => assert.fail("the library was asked"),
    chooseFolder: () => assert.fail("the library was asked"),
    watch: () => assert.fail("the library was asked"),
    unwatch: () => assert.fail("the library was asked"),
  };
  registerCalls((channel, handler) => handlers.set(channel, handler), { website: WEBSITE, files, uploader, library });
  const ask = async (channel: string, ...values: unknown[]) => {
    const answer = await handlers.get(channel)?.(OURS, ...values);
    told.push(answer);
    return answer;
  };

  const chosen = (await ask(CHANNEL.fileChoose)) as ChooseAnswer;
  assert.equal(chosen.kind, "chosen");
  if (chosen.kind !== "chosen") return;
  const outcome = await ask(CHANNEL.uploadStart, chosen.file.id, { ...TICKET, maxBytes: 200_000 });
  assert.deepEqual(outcome, { kind: "uploaded", mediaId: TICKET.mediaId, name: "Launch talk.mp4", bytes: 200_000 });

  // The token did reach the media server, so its absence below means something.
  assert.deepEqual(media.authorizations, [`Bearer ${TICKET.token}`]);
  const everything = JSON.stringify(told);
  for (const secret of [root, where, path, "Acme Secret Project", TICKET.token, "Bearer"]) {
    assert.equal(everything.includes(secret), false, `the website was told ${secret}`);
  }
});
