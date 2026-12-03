import "@/test/set-env";
import assert from "node:assert/strict";
import { test } from "node:test";
import { jarFrom } from "@/test/cookies";
import {
  CONNECT_COOKIE,
  MAX_VALUE_LENGTH,
  type ConnectResult,
  connectResultForPage,
  readConnectResult,
  writeConnectResult,
} from "@/lib/server/connect-result";

const NOW = Date.parse("2026-12-14T09:00:00Z");
const CHOICE_ID = "6f1c2b8e-3d4a-4e5f-9a0b-1c2d3e4f5a6b";

function recorder() {
  const set: { name: string; value: string; options: { httpOnly: boolean; path: string; maxAge: number; sameSite: string } }[] = [];
  return { set, jar: { set: (name: string, value: string, options: (typeof set)[number]["options"]) => set.push({ name, value, options }) } };
}

const choice = (notices: string[] = ["One Page was left out: you cannot post to it."]): ConnectResult => ({
  platform: "facebook",
  connected: [],
  notices,
  error: null,
  choice: { id: CHOICE_ID, expiresAt: new Date(NOW + 15 * 60_000).toISOString() },
});

function stored(set: ReturnType<typeof recorder>["set"]): ConnectResult {
  const read = readConnectResult(jarFrom(`${CONNECT_COOKIE}=${set[0].value}`));
  assert.equal(read.kind, "result");
  if (read.kind !== "result") throw new Error("unreachable");
  return read.result;
}

test("a choice is kept as GeekAPI's id for it in one HttpOnly cookie under /accounts until it lapses, and read back whole", () => {
  const { set, jar } = recorder();
  writeConnectResult(jar, choice(), NOW);

  const [cookie] = set;
  assert.equal(cookie.name, CONNECT_COOKIE);
  assert.deepEqual([cookie.options.httpOnly, cookie.options.path, cookie.options.sameSite, cookie.options.maxAge], [true, "/accounts", "lax", 900]);
  assert.deepEqual(readConnectResult(jarFrom(`${CONNECT_COOKIE}=${cookie.value}`)), { kind: "result", result: choice() });
  assert.ok(cookie.value.length < 400);
});

test("the page is handed the result without the choice's id", () => {
  const page = connectResultForPage(choice());
  assert.equal(JSON.stringify(page).includes(CHOICE_ID), false);
  assert.deepEqual(page.notices, choice().notices);
});

test("notes too long for one cookie are replaced by one that says so, and the choice is kept", () => {
  const { set, jar } = recorder();
  const notices = Array.from({ length: 60 }, (_, i) => `You cannot create content on the Page Number ${i}, so it was left out.`);
  writeConnectResult(jar, choice(notices), NOW);

  const result = stored(set);
  assert.deepEqual(result.choice, choice().choice);
  assert.deepEqual(result.notices, ["What the sign-in said about the accounts (60 notes) is too long to show here."]);
});

test("connected names too long for one cookie are replaced by how many were connected and where they are", () => {
  const { set, jar } = recorder();
  const connected = Array.from({ length: 80 }, (_, i) => `A Page With A Fairly Long Name ${i}`);
  writeConnectResult(jar, { platform: "facebook", connected, notices: [], error: null, choice: null }, NOW);

  const result = stored(set);
  assert.deepEqual(result.connected, []);
  assert.equal(result.error, "80 accounts were connected, but their names are too long to show here. They are in the list below.");
  assert.equal(set[0].options.maxAge, 600);
  assert.ok(set[0].value.length <= MAX_VALUE_LENGTH);
});

test("no cookie is none, and an altered one is said to be unreadable rather than taken as none", () => {
  assert.deepEqual(readConnectResult(jarFrom("")), { kind: "none" });
  assert.deepEqual(readConnectResult(jarFrom(`${CONNECT_COOKIE}=%7Bnot-json`)), { kind: "unreadable" });
  assert.deepEqual(readConnectResult(jarFrom(`${CONNECT_COOKIE}=${encodeURIComponent(JSON.stringify({ platform: "x" }))}`)), { kind: "unreadable" });
  const notAnId = { ...choice(), choice: { id: "not-an-id", expiresAt: choice().choice!.expiresAt } };
  assert.deepEqual(readConnectResult(jarFrom(`${CONNECT_COOKIE}=${encodeURIComponent(JSON.stringify(notAnId))}`)), { kind: "unreadable" });
});
