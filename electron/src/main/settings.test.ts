import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTH_ORIGIN, DEV_WEBSITE, LIBRARY_SETTINGS_FILE, MEDIA_ORIGIN, MEDIA_UPLOAD, WEBSITE, isMediaFetch, isMediaUpload, startOf, websiteOf } from "./settings.ts";

test("the app shows the website at its own address, and the one on this computer only while it is not packaged", () => {
  assert.equal(WEBSITE, "https://geek-social.geekatyourspot.com");
  assert.equal(DEV_WEBSITE, "http://localhost:3008");
  assert.equal(AUTH_ORIGIN, "https://auth.geekatyourspot.com");
  assert.equal(websiteOf(true), WEBSITE);
  assert.equal(websiteOf(false), DEV_WEBSITE);
  for (const origin of [WEBSITE, DEV_WEBSITE, AUTH_ORIGIN]) assert.equal(new URL(origin).origin, origin, `${origin} is an origin and nothing more`);
});

test("the window opens on the app behind sign-in, not the public home page", () => {
  assert.equal(startOf(true), "https://geek-social.geekatyourspot.com/welcome");
  assert.equal(startOf(false), "http://localhost:3008/welcome");
});

test("a file goes only to the media server's upload address, exactly", () => {
  assert.equal(MEDIA_UPLOAD, "https://geek-media.geekatyourspot.com/upload");
  assert.equal(isMediaUpload("https://geek-media.geekatyourspot.com/upload"), true);
  for (const address of [
    "http://geek-media.geekatyourspot.com/upload",
    "https://geek-media.geekatyourspot.com/upload/",
    "https://geek-media.geekatyourspot.com/upload?x=1",
    "https://geek-media.geekatyourspot.com/upload#x",
    "https://MEDIA.geekatyourspot.com/upload",
    "https://geek-media.geekatyourspot.com:443/upload",
    "https://geek-media.geekatyourspot.com:8443/upload",
    "https://geek-media.geekatyourspot.com.evil.example/upload",
    "https://person:word@geek-media.geekatyourspot.com/upload",
    "https://geek-media.geekatyourspot.com/internal/slices",
    "https://geek-media.geekatyourspot.com/upload/../internal",
    "https://evil.example/upload",
    "file:///etc/passwd",
    "not an address",
    "",
  ]) {
    assert.equal(isMediaUpload(address), false, address);
  }
});

test("a staged file is fetched only from the media server's own signed /m/{token} address", () => {
  const token = "eyJhbGciOiJFUzI1NiJ9.eyJtZWRpYV9pZCI6IngifQ.c2lnbmF0dXJl";
  assert.equal(MEDIA_ORIGIN, "https://geek-media.geekatyourspot.com");
  assert.equal(isMediaFetch(`https://geek-media.geekatyourspot.com/m/${token}`), true);
  for (const address of [
    `http://geek-media.geekatyourspot.com/m/${token}`,
    `https://MEDIA.geekatyourspot.com/m/${token}`,
    `https://geek-media.geekatyourspot.com:443/m/${token}`,
    `https://geek-media.geekatyourspot.com:8443/m/${token}`,
    `https://person:word@geek-media.geekatyourspot.com/m/${token}`,
    `https://geek-media.geekatyourspot.com.evil.example/m/${token}`,
    `https://evil.example/m/${token}`,
    `https://geek-media.geekatyourspot.com/m/${token}?download=1`,
    `https://geek-media.geekatyourspot.com/m/${token}#x`,
    `https://geek-media.geekatyourspot.com/m/${token}/more`,
    `https://geek-media.geekatyourspot.com/m/../upload`,
    "https://geek-media.geekatyourspot.com/m/not-a-token",
    "https://geek-media.geekatyourspot.com/upload",
    "https://geek-media.geekatyourspot.com/internal/push",
    `https://geek-media.geekatyourspot.com/m/${"a".repeat(8400)}.b.c`,
    "file:///etc/passwd",
    "not an address",
    "",
  ]) {
    assert.equal(isMediaFetch(address), false, address.slice(0, 120));
  }
});

test("the app's own record of the library is a file of its own name, never one in the library", () => {
  assert.equal(LIBRARY_SETTINGS_FILE, "media-library.json");
});
