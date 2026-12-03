import assert from "node:assert/strict";
import { test } from "node:test";
import { AppAnswerError, findApp, type UploadProgress } from "@/lib/browser/app-bridge";
import type { UploadTicket } from "@/lib/upload/ticket";

const FILE = { id: "6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00", name: "talk.mp4", bytes: 1000, type: "video/mp4" };
const TICKET: UploadTicket = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://media.geekatyourspot.com/upload",
  token: "a.b.c",
  expiresAt: "2026-12-03T18:15:00+00:00",
  maxBytes: 1000,
};

function exposed(answers: { choose?: unknown; upload?: unknown } = {}) {
  const did: string[] = [];
  let heard: ((value: unknown) => void) | null = null;
  const app = {
    chooseVideo: async () => answers.choose ?? { kind: "chosen", file: FILE },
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
  };
  return { scope: { geekSocialApp: app }, did, tell: (value: unknown) => heard?.(value), listening: () => heard !== null };
}

test("an ordinary browser has no app, and neither has a page given something that is not the app", () => {
  assert.equal(findApp(undefined), null);
  assert.equal(findApp({}), null);
  assert.equal(findApp({ geekSocialApp: { chooseVideo: () => null } }), null);
  assert.equal(findApp({ geekSocialApp: "app" }), null);
});

test("inside the app, a video is chosen and uploaded with the ticket, and the answers are read as the app gives them", async () => {
  const { scope, did } = exposed();
  const app = findApp(scope);
  assert.ok(app);
  assert.deepEqual(await app.chooseVideo(), { kind: "chosen", file: FILE });
  assert.deepEqual(await app.upload(FILE.id, TICKET), { kind: "uploaded", mediaId: TICKET.mediaId, name: "talk.mp4", bytes: 1000 });
  await app.cancel();
  assert.deepEqual(did, [`upload ${FILE.id} ${TICKET.mediaId}`, "cancel"]);
});

test("an answer from the app that this page cannot read is an error that says so, never a guess", async () => {
  const choose = findApp(exposed({ choose: { kind: "chosen", file: { ...FILE, path: undefined, type: "video/avi" } } }).scope);
  await assert.rejects(choose!.chooseVideo(), AppAnswerError);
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
