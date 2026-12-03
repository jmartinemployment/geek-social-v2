import assert from "node:assert/strict";
import { test } from "node:test";
import { LINKS, MEDIA_UPLOAD, isListedLink, isMediaUpload, isOnIssuer } from "./settings.ts";

test("a file goes only to the media server's upload address, exactly", () => {
  assert.equal(MEDIA_UPLOAD, "https://media.geekatyourspot.com/upload");
  assert.equal(isMediaUpload("https://media.geekatyourspot.com/upload"), true);
  for (const address of [
    "http://media.geekatyourspot.com/upload",
    "https://media.geekatyourspot.com/upload/",
    "https://media.geekatyourspot.com/upload?x=1",
    "https://media.geekatyourspot.com/upload#x",
    "https://MEDIA.geekatyourspot.com/upload",
    "https://media.geekatyourspot.com:443/upload",
    "https://media.geekatyourspot.com:8443/upload",
    "https://media.geekatyourspot.com.evil.example/upload",
    "https://person:word@media.geekatyourspot.com/upload",
    "https://media.geekatyourspot.com/internal/slices",
    "https://media.geekatyourspot.com/upload/../internal",
    "https://evil.example/upload",
    "file:///etc/passwd",
    "not an address",
    "",
  ]) {
    assert.equal(isMediaUpload(address), false, address);
  }
});

test("only the listed pages are opened, exactly", () => {
  assert.equal(LINKS.uploads, "https://geek-social-v2.geekatyourspot.com/uploads");
  assert.equal(isListedLink(LINKS.uploads), true);
  for (const address of ["https://geek-social-v2.geekatyourspot.com/uploads/", "https://geek-social-v2.geekatyourspot.com/", "http://geek-social-v2.geekatyourspot.com/uploads", "https://evil.example/uploads", "javascript:alert(1)", ""]) {
    assert.equal(isListedLink(address), false, address);
  }
});

test("the browser is sent to sign in on GeekOAuth only", () => {
  assert.equal(isOnIssuer("https://auth.geekatyourspot.com/connect/authorize?client_id=geek-social-v2"), true);
  for (const address of ["http://auth.geekatyourspot.com/connect/authorize", "https://auth.geekatyourspot.com.evil.example/connect/authorize", "https://person:word@auth.geekatyourspot.com/connect/authorize", "https://evil.example/", "file:///etc/passwd", "nonsense"]) {
    assert.equal(isOnIssuer(address), false, address);
  }
});
