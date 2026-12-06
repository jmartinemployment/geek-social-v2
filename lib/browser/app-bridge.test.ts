import assert from "node:assert/strict";
import { test } from "node:test";
import { AppAnswerError, findApp, hasAnyApp, type LibraryChange, type LibraryLocation, type UploadProgress } from "@/lib/browser/app-bridge";
import type { UploadTicket } from "@/lib/upload/ticket";

const FILE = { id: "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00", name: "talk.mp4", bytes: 1000, type: "video/mp4" };
const AD = { id: "7a2d0f1b-2c3d-4e4f-9a5b-6c7d8e9f0a11", name: "spring.png", bytes: 2000, type: "image/png" };
const TICKET: UploadTicket = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://geek-media.geekatyourspot.com/upload",
  token: "a.b.c",
  expiresAt: "2026-12-03T18:15:00+00:00",
  maxBytes: 1000,
};
const LOCATION: LibraryLocation = { location: "/Volumes/Seagate/library", volumeId: "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F" };
const LISTED = {
  id: "9f86d081884c7d659a2feaa0c55ad015",
  libraryName: "Ads/spring.png",
  name: "spring.png",
  kind: "image",
  type: "image/png",
  bytes: 2000,
  modifiedAt: "2026-12-03T10:00:00.000Z",
};

function exposed(answers: { choose?: unknown; upload?: unknown; list?: unknown; save?: unknown; check?: unknown } = {}) {
  const did: string[] = [];
  let heard: ((value: unknown) => void) | null = null;
  let changed: ((value: unknown) => void) | null = null;
  const app = {
    chooseMedia: async () => answers.choose ?? { kind: "chosen", file: FILE },
    upload: async (fileId: string, ticket: UploadTicket) => {
      did.push(`upload ${fileId} ${ticket.mediaId}`);
      return answers.upload ?? { kind: "uploaded", mediaId: ticket.mediaId, name: FILE.name, bytes: FILE.bytes };
    },
    cancel: async () => void did.push("cancel"),
    onProgress: (listener: (value: unknown) => void) => {
      heard = listener;
      return () => {
        heard = null;
        did.push("stopped");
      };
    },
    library: {
      chooseLocation: async () => ({ kind: "chosen", location: LOCATION }),
      check: async () => answers.check ?? { kind: "here" },
      list: async (_location: LibraryLocation, folder: string) => {
        did.push(`list ${folder}`);
        return answers.list ?? { kind: "listed", files: [LISTED] };
      },
      choose: async (_location: LibraryLocation, fileId: string) => {
        did.push(`choose ${fileId}`);
        return { kind: "chosen", file: AD };
      },
      save: async () => answers.save ?? { kind: "saved", libraryName: "video/shorts/talk - Short 1.mp4" },
      onChange: (_location: LibraryLocation, listener: (value: unknown) => void) => {
        changed = listener;
        return () => {
          changed = null;
          did.push("unwatched");
        };
      },
    },
  };
  return {
    scope: { geekSocialApp: app },
    did,
    tell: (value: unknown) => heard?.(value),
    change: (value: unknown) => changed?.(value),
    listening: () => heard !== null,
    watching: () => changed !== null,
  };
}

test("an ordinary browser has no app, and neither has a page given something that is not the app", () => {
  assert.equal(findApp(undefined), null);
  assert.equal(findApp({}), null);
  assert.equal(findApp({ geekSocialApp: { chooseMedia: () => null } }), null);
  assert.equal(findApp({ geekSocialApp: "app" }), null);
  assert.equal(hasAnyApp(undefined), false);
  assert.equal(hasAnyApp({ geekSocialApp: "app" }), false);
});

test("an app from before the Media Library is not used, and is told apart from an ordinary browser", () => {
  const old = { chooseVideo: async () => null, upload: async () => null, cancel: async () => undefined, onProgress: () => () => undefined };
  assert.equal(findApp({ geekSocialApp: old }), null);
  assert.equal(hasAnyApp({ geekSocialApp: old }), true);
});

test("inside the app, a file is chosen and uploaded with the ticket, and the answers are read as the app gives them", async () => {
  const { scope, did } = exposed();
  const app = findApp(scope);
  assert.ok(app);
  assert.deepEqual(await app.chooseMedia(), { kind: "chosen", file: FILE });
  assert.deepEqual(await app.upload(FILE.id, TICKET), { kind: "uploaded", mediaId: TICKET.mediaId, name: "talk.mp4", bytes: 1000 });
  await app.cancel();
  assert.deepEqual(did, [`upload ${FILE.id} ${TICKET.mediaId}`, "cancel"]);
});

test("an image or a PDF is chosen like a video", async () => {
  for (const file of [AD, { ...AD, name: "deck.pdf", type: "application/pdf" }]) {
    assert.deepEqual(await findApp(exposed({ choose: { kind: "chosen", file } }).scope)!.chooseMedia(), { kind: "chosen", file });
  }
});

test("an answer from the app that this page cannot read is an error that says so, never a guess", async () => {
  const choose = findApp(exposed({ choose: { kind: "chosen", file: { ...FILE, path: undefined, type: "video/avi" } } }).scope);
  await assert.rejects(choose!.chooseMedia(), AppAnswerError);
  const upload = findApp(exposed({ upload: { kind: "uploaded" } }).scope);
  await assert.rejects(upload!.upload(FILE.id, TICKET), /The Geek-Social-v2 app answered the upload in a form this page cannot read/);
});

test("progress is heard until the listening is stopped, and a report this page cannot read is said as unreadable", () => {
  const { scope, tell, listening, did } = exposed();
  const heard: UploadProgress[] = [];
  const stop = findApp(scope)!.onProgress((progress) => heard.push(progress));
  tell({ phase: "waiting" });
  tell({ phase: "sending", percent: 40 });
  tell({ phase: "sending", percent: 400 });
  tell({ phase: "confirming" });
  stop();
  assert.equal(listening(), false);
  assert.deepEqual(did, ["stopped"]);
  assert.deepEqual(heard, [{ phase: "waiting" }, { phase: "sending", percent: 40 }, { phase: "unreadable" }, { phase: "confirming" }]);
});

test("the library is listed by folder, a listed file is chosen for upload, and a save answers the name it used", async () => {
  const { scope, did } = exposed();
  const library = findApp(scope)!.library;
  assert.deepEqual(await library.chooseLocation(), { kind: "chosen", location: LOCATION });
  assert.deepEqual(await library.check(LOCATION), { kind: "here" });
  assert.deepEqual(await library.list(LOCATION, "Ads"), { kind: "listed", files: [LISTED] });
  assert.deepEqual(await library.choose(LOCATION, LISTED.id), { kind: "chosen", file: AD });
  assert.deepEqual(
    await library.save(LOCATION, { mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f", fetchUrl: "https://geek-media.geekatyourspot.com/m/a.b.c", folder: "video/shorts", name: "talk - Short 1.mp4", contentType: "video/mp4" }),
    { kind: "saved", libraryName: "video/shorts/talk - Short 1.mp4" },
  );
  assert.deepEqual(did, ["list Ads", `choose ${LISTED.id}`]);
});

test("a library answer this page cannot read is an error: an absolute path, a name that leaves the library, or a missing reason", async () => {
  await assert.rejects(findApp(exposed({ list: { kind: "listed", files: [{ ...LISTED, libraryName: "/Volumes/Seagate/library/Ads/spring.png" }] } }).scope)!.library.list(LOCATION, "Ads"), AppAnswerError);
  await assert.rejects(findApp(exposed({ save: { kind: "saved", libraryName: "../elsewhere.mp4" } }).scope)!.library.save(LOCATION, {
    mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
    fetchUrl: "https://geek-media.geekatyourspot.com/m/a.b.c",
    folder: "video",
    name: "x.mp4",
    contentType: "video/mp4",
  }), AppAnswerError);
  await assert.rejects(findApp(exposed({ check: { kind: "missing" } }).scope)!.library.check(LOCATION), AppAnswerError);
});

test("library changes are heard until the listening is stopped, and one this page cannot read is said as unreadable", () => {
  const { scope, change, watching, did } = exposed();
  const heard: LibraryChange[] = [];
  const stop = findApp(scope)!.library.onChange(LOCATION, (value) => heard.push(value));
  change({ kind: "files" });
  change({ kind: "drive" });
  change({ kind: "everything" });
  stop();
  assert.equal(watching(), false);
  assert.deepEqual(did, ["unwatched"]);
  assert.deepEqual(heard, [{ kind: "files" }, { kind: "drive" }, { kind: "unreadable" }]);
});
