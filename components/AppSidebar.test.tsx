import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { AppSidebarList, sectionOf } from "@/components/AppSidebar";
import { APP_SECTIONS } from "@/lib/app-sections";

afterEach(cleanup);

function marked(path: string | null): string[] {
  render(<AppSidebarList pathname={path} />);
  const links = within(screen.getByRole("navigation", { name: "Sections" })).getAllByRole("link");
  assert.deepEqual(
    links.map((link) => [link.textContent, link.getAttribute("href")]),
    APP_SECTIONS.map((section) => [section.label, section.href]),
  );
  const current = links.filter((link) => link.getAttribute("aria-current") === "page").map((link) => link.textContent ?? "");
  cleanup();
  return current;
}

test("the sidebar lists every section in order and marks the one the page is in", () => {
  assert.deepEqual(marked("/videos"), ["Videos"]);
  assert.deepEqual(marked("/videos/proj-1"), ["Videos"]);
  assert.deepEqual(marked("/planner"), ["Calendar"]);
  assert.deepEqual(marked("/library/settings"), ["Media Library"]);
  assert.deepEqual(marked("/accounts"), ["Accounts"]);
});

test("every run page is Runs: a new run, an earlier one, and the old list address", () => {
  assert.deepEqual(marked("/post"), ["Post"]);
  assert.deepEqual(marked("/post/6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00"), ["Post"]);
  assert.equal(sectionOf("/posts"), null);
});

test("the dashboard and an address before it is known mark nothing", () => {
  assert.deepEqual(marked("/dashboard"), []);
  assert.deepEqual(marked(null), []);
  assert.equal(sectionOf("/libraryx"), null, "a prefix of another word is not the section");
});
