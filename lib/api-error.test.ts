import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, readAccepted, readAnswer, refusalFrom } from "@/lib/api-error";

test("GeekAPI's own sentence and code are kept", () => {
  const err = refusalFrom(409, "Conflict", JSON.stringify({ error: "You already have a workspace.", code: "conflict" }));
  assert.equal(err.message, "You already have a workspace.");
  assert.equal(err.code, "conflict");
  assert.equal(err.status, 409);
});

test("a bodiless 403 is named as the missing permission, and a bodiless 401 as the sign-in", () => {
  assert.match(refusalFrom(403, "Forbidden", "").message, /geek-social-v2\.manage/);
  assert.match(refusalFrom(401, "Unauthorized", "").message, /Sign in again/);
});

test("anything else says the status and what came back", () => {
  assert.equal(refusalFrom(502, "Bad Gateway", "").message, "GeekAPI answered 502: 502 Bad Gateway");
});

test("a 2xx with no body, or one that is not JSON, is a failure, not an empty answer", async () => {
  await assert.rejects(readAnswer(new Response("", { status: 200 })), /no body/);
  await assert.rejects(readAnswer(new Response("<html>", { status: 200 })), /not JSON/);
  assert.deepEqual(await readAnswer(new Response('{"a":1}', { status: 200 })), { a: 1 });
});

test("an answer whose body is not used is accepted on any 2xx and refused otherwise", async () => {
  await readAccepted(new Response(null, { status: 204 }));
  await assert.rejects(readAccepted(new Response('{"error":"Gone.","code":"not_found"}', { status: 404 })), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.equal(err.code, "not_found");
    return true;
  });
});
