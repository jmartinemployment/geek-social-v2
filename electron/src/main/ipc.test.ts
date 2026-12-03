import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { CHANNEL, TOLD, type ChooseAnswer, type SignInState, type UploadProgress } from "../shared/desktop.ts";
import { folder } from "../test/helpers.ts";
import { ChosenFiles } from "./chosen-file.ts";
import { uploadTokens } from "./geekapi.ts";
import { isOurWindow, registerCalls, type Caller, type Parts } from "./ipc.ts";
import { sendFile } from "./media-upload.ts";
import { Uploader } from "./uploader.ts";

const OURS: Caller = { senderFrame: { url: "geek-social-v2-window://app/index.html", parent: null } };
const FILE_ID = "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00";

function setUp(changes: Partial<Parts> = {}) {
  const handlers = new Map<string, (event: Caller, ...values: unknown[]) => unknown>();
  const did: string[] = [];
  const note =
    <T>(what: string, value: T) =>
    (...values: unknown[]) => {
      did.push([what, ...values.map((one) => (typeof one === "string" ? one : JSON.stringify(one)))].join(" "));
      return Promise.resolve(value);
    };
  const signedIn: SignInState = { kind: "signed-in", name: "Jeff", warning: null };
  let busy = false;
  registerCalls((channel, handler) => handlers.set(channel, handler), {
    signIn: { state: signedIn, start: note("sign in", { kind: "finished" }), cancel: () => void did.push("cancel sign-in"), out: note("sign out", undefined) },
    files: { choose: note("choose", { kind: "cancelled" } satisfies ChooseAnswer) },
    uploader: {
      get busy() {
        return busy;
      },
      start: note("upload", { kind: "failed", why: "x" }),
      cancel: () => void did.push("cancel upload"),
    },
    openLink: note("open", undefined),
    ...changes,
  });
  const ask = async (channel: string, values: unknown[] = [], from: Caller = OURS) => handlers.get(channel)?.(from, ...values);
  return { handlers, did, ask, setBusy: (now: boolean) => (busy = now) };
}

test("every call the window can make is answered, and no other", () => {
  const { handlers } = setUp();
  assert.deepEqual([...handlers.keys()].toSorted(), Object.values(CHANNEL).filter((channel) => !TOLD.includes(channel)).toSorted());
});

test("only the app's own window is heard, and no frame inside it", async () => {
  const { ask, did } = setUp();
  for (const senderFrame of [
    null,
    { url: "https://evil.example/", parent: null },
    { url: "geek-social-v2-window://other/index.html", parent: null },
    { url: "geek-social-v2-window://app/index.html", parent: {} },
    { url: "geek-social-v2-uploader://app/index.html", parent: null },
    { url: "file:///index.html", parent: null },
    { url: "nonsense", parent: null },
  ]) {
    assert.equal(isOurWindow({ senderFrame }), false);
    for (const channel of Object.values(CHANNEL)) {
      if (TOLD.includes(channel)) continue;
      await assert.rejects(ask(channel, [], { senderFrame }), /did not come from the uploader's window/);
    }
  }
  assert.deepEqual(did, []);
});

test("a call that carries anything else is refused before anything is done", async () => {
  const { ask, did } = setUp();
  for (const [channel, values] of [
    [CHANNEL.fileChoose, ["/etc/passwd"]],
    [CHANNEL.signInStart, [true]],
    [CHANNEL.uploadStart, ["/Users/someone/talk.mp4"]],
    [CHANNEL.uploadStart, ["../../etc/passwd"]],
    [CHANNEL.uploadStart, [FILE_ID, "https://evil.example/upload"]],
    [CHANNEL.uploadStart, [{ id: FILE_ID }]],
    [CHANNEL.uploadStart, []],
    [CHANNEL.linkOpen, ["https://evil.example"]],
    [CHANNEL.linkOpen, ["uploads", "extra"]],
    [CHANNEL.uploadCancel, ["now"]],
  ] as const) {
    await assert.rejects(ask(channel, [...values]), /carries something the uploader's window does not send/, `${channel} ${JSON.stringify(values)}`);
  }
  assert.deepEqual(did, []);
});

test("each call does what it says, and only listed links open, by name", async () => {
  const { ask, did } = setUp();
  assert.deepEqual(await ask(CHANNEL.signInState), { kind: "signed-in", name: "Jeff", warning: null });
  await ask(CHANNEL.signInStart);
  await ask(CHANNEL.signInCancel);
  await ask(CHANNEL.fileChoose);
  await ask(CHANNEL.uploadStart, [FILE_ID]);
  await ask(CHANNEL.uploadCancel);
  await ask(CHANNEL.linkOpen, ["uploads"]);
  await ask(CHANNEL.signOut);
  assert.deepEqual(did, ["sign in", "cancel sign-in", "choose", `upload ${FILE_ID}`, "cancel upload", "open uploads", "sign out"]);
});

test("another video cannot be chosen while one is being uploaded", async () => {
  const { ask, did, setBusy } = setUp();
  setBusy(true);
  assert.deepEqual(await ask(CHANNEL.fileChoose), { kind: "refused", why: "Wait for the upload to finish, or cancel it, before choosing another video." });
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

test("the window never receives a path, a token or an address, through a whole upload", async (t) => {
  const root = await folder(t);
  const where = join(root, "Clients", "Acme Secret Project");
  await mkdir(where, { recursive: true });
  const path = join(where, "Launch talk.mp4");
  await writeFile(path, Buffer.alloc(200_000, 7));
  const mediaId = "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f";
  const uploadToken = "eyJ1cGxvYWQiOiJzZWNyZXQifQ.eyJtZWRpYV9pZCI6InNlY3JldCJ9.c2VjcmV0LXNpZ25hdHVyZQ";
  const accessToken = "secret-access-token";
  const media = await mediaServer(t, mediaId);
  const asked: RequestInit[] = [];
  const tickets = uploadTokens(async () => accessToken, (async (_: string, init: RequestInit) => {
    asked.push(init);
    return Response.json({ mediaId, uploadUrl: "https://media.geekatyourspot.com/upload", token: uploadToken, expiresAt: "2026-12-02T18:15:00+00:00", maxBytes: 200_000 });
  }) as typeof fetch);

  const told: unknown[] = [];
  const files = new ChosenFiles({ ask: async () => path });
  const uploader = new Uploader({
    files,
    askForTicket: tickets,
    progress: (now: UploadProgress) => told.push(now),
    awake: (work) => work(),
    send: (order) => sendFile({ ...order, open: (url, options, answered) => httpRequest({ ...options, host: "127.0.0.1", port: media.port, path: url.pathname }, answered) }),
  });
  const handlers = new Map<string, (event: Caller, ...values: unknown[]) => unknown>();
  registerCalls((channel, handler) => handlers.set(channel, handler), {
    signIn: { state: { kind: "signed-in", name: "Jeff", warning: null }, start: async () => ({ kind: "finished" }), cancel: () => undefined, out: async () => undefined },
    files,
    uploader,
    openLink: async () => undefined,
  });
  const ask = async (channel: string, ...values: unknown[]) => {
    const answer = await handlers.get(channel)?.(OURS, ...values);
    told.push(answer);
    return answer;
  };

  const chosen = (await ask(CHANNEL.fileChoose)) as ChooseAnswer;
  assert.equal(chosen.kind, "chosen");
  if (chosen.kind !== "chosen") return;
  const outcome = await ask(CHANNEL.uploadStart, chosen.file.id);
  assert.deepEqual(outcome, { kind: "uploaded", name: "Launch talk.mp4", bytes: 200_000 });
  await ask(CHANNEL.signInState);

  // The token did reach the media server, and the sign-in did reach GeekAPI, so their absence below means something.
  assert.deepEqual(media.authorizations, [`Bearer ${uploadToken}`]);
  assert.equal((asked[0].headers as Record<string, string>).Authorization, `Bearer ${accessToken}`);
  const everything = JSON.stringify(told);
  for (const secret of [root, where, path, "Acme Secret Project", uploadToken, accessToken, "media.geekatyourspot.com", "api.geekatyourspot.com", "Bearer", "/upload"]) {
    assert.equal(everything.includes(secret), false, `the window was told ${secret}`);
  }
});
