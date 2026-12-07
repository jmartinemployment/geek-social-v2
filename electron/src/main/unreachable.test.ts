import assert from "node:assert/strict";
import { test } from "node:test";
import { showsUnreachable, unreachablePage } from "./unreachable.ts";

const START = "https://geek-social.geekatyourspot.com/welcome";

test("the page says the website cannot be reached and Reload goes to the window's start, with nothing loaded from anywhere", () => {
  const page = unreachablePage(START);
  assert.ok(page.startsWith("data:text/html;charset=utf-8,"));
  const html = decodeURIComponent(page.slice(page.indexOf(",") + 1));
  assert.match(html, /<h1>Can't reach Geek-Social-v2<\/h1>/);
  assert.match(html, /Check the internet connection, then Reload\./);
  assert.match(html, /<a href="https:\/\/geek-social\.geekatyourspot\.com\/welcome">Reload<\/a>/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<script/);
  assert.equal(unreachablePage(START), page, "one fixed page per start address");
});

test("only the main frame's load failing for want of the website shows it: not a load stopped on purpose, a frame's, or its own", () => {
  const page = unreachablePage(START);
  assert.equal(showsUnreachable({ errorCode: -106, isMainFrame: true, address: START }, page), true);
  assert.equal(showsUnreachable({ errorCode: -105, isMainFrame: true, address: `${START}?x` }, page), true);
  assert.equal(showsUnreachable({ errorCode: -3, isMainFrame: true, address: START }, page), false);
  assert.equal(showsUnreachable({ errorCode: -20, isMainFrame: true, address: START }, page), false);
  assert.equal(showsUnreachable({ errorCode: -106, isMainFrame: false, address: START }, page), false);
  assert.equal(showsUnreachable({ errorCode: -2, isMainFrame: true, address: page }, page), false);
});
