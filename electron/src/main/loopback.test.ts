import assert from "node:assert/strict";
import { connect } from "node:net";
import { test } from "node:test";
import { listenForAnswer } from "./loopback.ts";

/** Sends one request exactly as written, so its target can be one a browser would never send. */
function raw(redirectUri: string, target: string): Promise<string> {
  const { hostname, port, host } = new URL(redirectUri);
  return new Promise((resolve, reject) => {
    const socket = connect({ host: hostname, port: Number(port) }, () => socket.end(`GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
    let text = "";
    socket.setEncoding("latin1");
    socket.on("data", (part: string) => (text += part));
    socket.on("end", () => resolve(text));
    socket.on("error", reject);
  });
}

test("the browser is sent back to 127.0.0.1 on the callback path, and the answer is built on that address", async () => {
  const loopback = await listenForAnswer("the-state", 5_000);
  try {
    assert.match(loopback.redirectUri, /^http:\/\/127\.0\.0\.1:\d+\/api\/auth\/callback$/);
    const turnedAway = await raw(loopback.redirectUri, "http://evil.example/api/auth/callback?state=the-state&code=c");
    assert.match(turnedAway, /^HTTP\/1\.1 404/);
    const taken = await raw(loopback.redirectUri, "/api/auth/callback?state=the-state&code=c&iss=x");
    assert.match(taken, /^HTTP\/1\.1 200/);
    const answer = await loopback.answer;
    assert.equal(answer.origin + answer.pathname, loopback.redirectUri);
    assert.deepEqual([answer.searchParams.get("code"), answer.searchParams.get("state")], ["c", "the-state"]);
  } finally {
    loopback.close();
  }
});

test("another path and another state are each turned away, and giving up ends the wait", async () => {
  const loopback = await listenForAnswer("the-state", 5_000);
  try {
    const { host } = new URL(loopback.redirectUri);
    const origin = `http://${host}`;
    assert.equal((await fetch(`${origin}/callback?state=the-state`)).status, 404);
    assert.equal((await fetch(`${origin}/api/auth/callback?state=other`)).status, 400);
    assert.match(await raw(loopback.redirectUri, "/api/auth/callback/more?state=the-state"), /^HTTP\/1\.1 404/);
  } finally {
    loopback.close();
  }
  await assert.rejects(loopback.answer, /The sign-in was stopped/);
});

test("no answer in time ends the wait and says so", async () => {
  const loopback = await listenForAnswer("the-state", 20);
  await assert.rejects(loopback.answer, /Nothing came back from your browser/);
});
