import assert from "node:assert/strict";
import { test } from "node:test";
import { CancelledError, GeekApiError, uploadTokens, type TokenRequest } from "./geekapi.ts";
import { StorageRefusedError } from "./locked-file.ts";
import { SignInFailure, SignedOutError } from "./sign-in.ts";

const FILE: TokenRequest = { fileName: "Launch talk.mp4", contentType: "video/mp4", bytes: 1_234_567 };
const TICKET = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  uploadUrl: "https://media.geekatyourspot.com/upload",
  token: "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl",
  expiresAt: "2026-12-02T18:15:00+00:00",
  maxBytes: 1_234_567,
};

type Answer = Response | Error | ((init: RequestInit) => Promise<Response>);

function setUp(answers: Answer[], token: (renew?: boolean) => Promise<string> = async (renew) => (renew ? "second" : "first"), timeoutMs?: number) {
  const asked: { url: string; init: RequestInit }[] = [];
  const call = uploadTokens(
    token,
    (async (url: string, init: RequestInit) => {
      asked.push({ url, init });
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      if (typeof answer === "function") return answer(init);
      return answer;
    }) as typeof fetch,
    timeoutMs,
  );
  return { call, asked };
}

const refusal = async (work: Promise<unknown>) => {
  const err = await work.then(
    () => assert.fail("it was not refused"),
    (thrown: unknown) => thrown,
  );
  assert.ok(err instanceof GeekApiError, String(err));
  return err;
};

/** A GeekAPI that never answers, as a hung connection does. Like fetch, the call ends when its signal is aborted, even before it began. */
const hang = (init: RequestInit) =>
  new Promise<Response>((_, reject) => {
    const signal = init.signal;
    if (!signal) return;
    if (signal.aborted) return reject(signal.reason as Error);
    signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true });
  });

test("the call goes to GeekAPI's upload-tokens route with the sign-in and the file's facts, follows no redirect and has a timeout", async () => {
  const { call, asked } = setUp([Response.json(TICKET)]);
  assert.deepEqual(await call(FILE), TICKET);
  assert.equal(asked[0].url, "https://api.geekatyourspot.com/api/repurposing/media/upload-tokens");
  const { init } = asked[0];
  assert.deepEqual([init.method, init.redirect, init.body], ["POST", "error", JSON.stringify({ fileName: "Launch talk.mp4", contentType: "video/mp4", bytes: 1_234_567 })]);
  assert.deepEqual(init.headers, { Authorization: "Bearer first", "Content-Type": "application/json", Accept: "application/json" });
  assert.ok(init.signal instanceof AbortSignal);
});

test("a 401 renews the sign-in once and asks once more", async () => {
  const { call, asked } = setUp([new Response(null, { status: 401 }), Response.json(TICKET)]);
  assert.deepEqual(await call(FILE), TICKET);
  assert.deepEqual(asked.map(({ init }) => (init.headers as Record<string, string>).Authorization), ["Bearer first", "Bearer second"]);
  const twice = setUp([new Response(null, { status: 401 }), new Response(null, { status: 401 })]);
  const err = await refusal(twice.call(FILE));
  assert.deepEqual([err.status, err.message], [401, "GeekAPI did not accept your sign-in (HTTP 401). Sign out, then sign in again."]);
  assert.equal(twice.asked.length, 2);
});

test("each refusal says GeekAPI's own sentence and code", async () => {
  for (const [status, code, sentence] of [
    [400, "invalid_request", "The file is one of video/mp4, video/quicktime, video/webm."],
    [403, "forbidden", "Create your Geek-Social-v2 workspace first."],
    [409, "conflict", "That file would take your workspace past its 50 GB: 49.5 GB is in use. Delete files you no longer need on Uploads, then try again."],
    [503, "not_configured", "The media server is not set up."],
    [503, "media_unavailable", "The media server did not answer."],
    [503, "store_unavailable", "The store did not answer."],
  ] as const) {
    const { call } = setUp([Response.json({ error: sentence, code }, { status })]);
    const err = await refusal(call(FILE));
    assert.deepEqual([err.message, err.status, err.code], [sentence, status, code]);
  }
});

test("a body that is not GeekAPI's refusal is never shown", async () => {
  for (const [answer, words] of [
    [new Response("<html>Internal secret stack trace</html>", { status: 500 }), "GeekAPI refused the upload (HTTP 500)."],
    [new Response(null, { status: 403 }), "Your sign-in is not allowed to upload to Geek-Social-v2 (HTTP 403)."],
    [Response.json({ error: "x".repeat(2000), code: "invalid_request" }, { status: 400 }), "GeekAPI refused the upload (HTTP 400)."],
    [new Response(JSON.stringify({ error: "a", code: "b", padding: "y".repeat(70_000) }), { status: 400 }), "GeekAPI refused the upload (HTTP 400)."],
  ] as const) {
    const { call } = setUp([answer]);
    const err = await refusal(call(FILE));
    assert.equal(err.message, words);
    assert.doesNotMatch(err.message, /secret|xxxx/);
  }
});

test("a ticket that names any upload address but the media server's is refused", async () => {
  for (const uploadUrl of ["https://evil.example/upload", "https://media.geekatyourspot.com/upload/", "http://media.geekatyourspot.com/upload", "https://media.geekatyourspot.com/upload?x=1"]) {
    const { call } = setUp([Response.json({ ...TICKET, uploadUrl })]);
    const err = await refusal(call(FILE));
    assert.deepEqual([err.message, err.code], ["GeekAPI named an upload address other than the media server's, so nothing was sent.", "wrong_upload_url"]);
  }
});

test("an answer that is not a whole ticket, or one too small for the file, is refused", async () => {
  for (const answer of [
    { ...TICKET, mediaId: "not-an-id" },
    { ...TICKET, token: "" },
    { ...TICKET, expiresAt: "soon" },
    { ...TICKET, maxBytes: 0 },
    { mediaId: TICKET.mediaId, uploadUrl: TICKET.uploadUrl },
    "not json",
  ]) {
    const { call } = setUp([typeof answer === "string" ? new Response(answer, { status: 200 }) : Response.json(answer)]);
    assert.equal((await refusal(call(FILE))).code, "bad_answer", JSON.stringify(answer));
  }
  const small = setUp([Response.json({ ...TICKET, maxBytes: FILE.bytes - 1 })]);
  assert.equal((await refusal(small.call(FILE))).code, "ticket_too_small");
  const other = setUp([Response.json(TICKET, { status: 201 })]);
  assert.equal((await refusal(other.call(FILE))).message, "GeekAPI refused the upload (HTTP 201).");
});

test("a GeekAPI that does not answer in time is given up, and that is said", async () => {
  const { call } = setUp([hang], undefined, 30);
  const err = await refusal(call(FILE));
  assert.deepEqual([err.message, err.code], ["GeekAPI did not answer within 0.03 seconds, so nothing was uploaded.", "timeout"]);
});

test("a GeekAPI that cannot be reached is said, and so is a sign-in that cannot be renewed, without GeekAPI being asked", async () => {
  const lost = setUp([new TypeError("fetch failed")]);
  assert.equal((await refusal(lost.call(FILE))).code, "unreachable");
  for (const [reason, code] of [
    [new SignedOutError(), "signed_out"],
    [new StorageRefusedError(new Error("denied")), "signed_out"],
    [new TypeError("fetch failed"), "sign_in_unavailable"],
    [new SignInFailure("GeekOAuth named an address outside itself, so the uploader did not use it."), "sign_in_unavailable"],
  ] as const) {
    const never = setUp([], async () => Promise.reject(reason));
    assert.equal((await refusal(never.call(FILE))).code, code);
    assert.equal(never.asked.length, 0);
  }
  const outside = setUp([], async () => Promise.reject(new SignInFailure("GeekOAuth named an address outside itself, so the uploader did not use it.")));
  assert.equal((await refusal(outside.call(FILE))).message, "GeekOAuth named an address outside itself, so the uploader did not use it.");
});

test("cancelling while GeekAPI is asked gives up the call and says it was cancelled", async () => {
  const { call } = setUp([hang]);
  const controller = new AbortController();
  const asking = call(FILE, controller.signal);
  controller.abort();
  await assert.rejects(asking, CancelledError);
});
