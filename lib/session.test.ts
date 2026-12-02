import "@/test/set-env";
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { jarFrom } from "@/test/cookies";
import {
  SESSION_COOKIE,
  TRANSACTION_COOKIE,
  clearSession,
  planSessionWrite,
  readSession,
  readTransaction,
  sealSessionCookies,
  writeTransaction,
  type CookieOptions,
  type Session,
} from "@/lib/session";

const session: Session = {
  accessToken: "a".repeat(1200),
  refreshToken: "r".repeat(1200),
  idToken: "i".repeat(1200),
  accessTokenExpiresAt: Math.floor(Date.now() / 1000) + 900,
  user: { sub: "user-1", name: "Ada", email: "ada@example.com" },
};

function headerOf(cookies: { name: string; value: string }[]): string {
  return cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
}

test("a session too big for one cookie is split across numbered cookies and read back whole", async () => {
  const cookies = await sealSessionCookies(session);
  assert.ok(cookies.length > 1);
  assert.deepEqual(
    cookies.map((cookie) => cookie.name),
    cookies.map((_, i) => `${SESSION_COOKIE}.${i}`),
  );
  assert.deepEqual(await readSession(jarFrom(headerOf(cookies))), session);
});

test("the cookies hold ciphertext only", async () => {
  const text = headerOf(await sealSessionCookies(session));
  assert.ok(!text.includes("aaaa") && !text.includes("rrrr") && !text.includes("ada@example.com"));
});

test("an altered session cookie is treated as signed out, and the log says why", async () => {
  const cookies = await sealSessionCookies(session);
  cookies[0] = { ...cookies[0], value: `x${cookies[0].value.slice(1)}` };
  const warn = mock.method(console, "warn", () => {});
  try {
    assert.equal(await readSession(jarFrom(headerOf(cookies))), null);
    assert.equal(warn.mock.callCount(), 1);
  } finally {
    warn.mock.restore();
  }
});

test("a transaction cookie can never be read as a session", async () => {
  const written = new Map<string, string>();
  await writeTransaction({ set: (name, value) => written.set(name, value) }, {
    codeVerifier: "v",
    state: "s",
    nonce: "n",
    flow: "login",
    returnTo: "/repurpose",
  });
  const sealed = written.get(TRANSACTION_COOKIE)!;
  const warn = mock.method(console, "warn", () => {});
  try {
    assert.equal(await readSession(jarFrom(`${SESSION_COOKIE}.0=${sealed}`)), null);
  } finally {
    warn.mock.restore();
  }
  assert.equal((await readTransaction(jarFrom(`${TRANSACTION_COOKIE}=${sealed}`)))?.state, "s");
});

test("storing a smaller session removes the chunks the larger one used", async () => {
  const big = await sealSessionCookies(session);
  const small: Session = { ...session, accessToken: "a", refreshToken: "r", idToken: "i" };
  const plan = await planSessionWrite(jarFrom(headerOf(big)), small);
  assert.equal(plan.set.length, 1);
  assert.deepEqual(
    plan.remove.map((cookie) => cookie.name),
    big.slice(1).map((cookie) => cookie.name),
  );
  assert.ok(plan.remove.every((cookie) => cookie.options.maxAge === 0));
});

test("clearing removes every chunk present", async () => {
  const big = await sealSessionCookies(session);
  const cleared: { name: string; options: CookieOptions }[] = [];
  clearSession({ set: (name, _value, options) => cleared.push({ name, options }) }, jarFrom(headerOf(big)));
  assert.deepEqual(
    cleared.map((cookie) => cookie.name),
    big.map((cookie) => cookie.name),
  );
});
