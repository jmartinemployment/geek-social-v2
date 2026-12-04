import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { APP_SECTIONS } from "@/components/AppNav";
import { SiteNavbar } from "@/components/SiteNavbar";

afterEach(cleanup);

/** A chosen section's link does not leave the test's page: jsdom cannot load another document. The link's own click still runs. */
document.addEventListener("click", (event) => event.preventDefault(), { capture: true });

function shown(path: string) {
  return render(
    <PathnameContext.Provider value={path}>
      <SiteNavbar end={<a href="/api/auth/login">Sign in</a>} />
    </PathnameContext.Provider>,
  );
}

const button = () => screen.getByRole("button", { name: /Dashboard/ });
const menu = () => document.getElementById("dashboard-menu")!;
const scrim = () => menu().nextElementSibling as HTMLElement;

test("the app's sections are behind the one Dashboard item, closed until it is chosen, with the page's own end beside it", () => {
  shown("/planner");

  assert.equal(button().getAttribute("aria-expanded"), "false");
  assert.equal(button().getAttribute("aria-controls"), "dashboard-menu");
  assert.equal(menu().hidden, true);
  assert.equal(scrim().hidden, true);
  assert.equal(screen.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/api/auth/login");
  assert.equal(screen.getByRole("link", { name: "Geek-Social-v2 home" }).getAttribute("href"), "/");
});

test("opened, it lists every section in order with the current one marked, and holds the page still", () => {
  shown("/planner");

  fireEvent.click(button());

  assert.equal(button().getAttribute("aria-expanded"), "true");
  assert.equal(menu().hidden, false);
  assert.equal(scrim().hidden, false);
  const links = [...menu().querySelectorAll("a")];
  assert.deepEqual(
    links.map((link) => [link.textContent, link.getAttribute("href")]),
    APP_SECTIONS.map((section) => [section.label, section.href]),
  );
  assert.deepEqual(
    links.filter((link) => link.getAttribute("aria-current") === "page").map((link) => link.textContent),
    ["Planner"],
  );
  assert.equal(document.body.style.overflow, "hidden");
  assert.equal(document.documentElement.style.overflow, "hidden");
});

test("Escape, the scrim, a chosen section or the item again each close it, and the page scrolls again", () => {
  shown("/runs");
  const closes: Array<() => void> = [
    () => fireEvent.keyDown(document, { key: "Escape" }),
    () => fireEvent.click(scrim()),
    () => fireEvent.click(screen.getByRole("link", { name: "Accounts", hidden: true })),
    () => fireEvent.click(button()),
  ];

  for (const close of closes) {
    fireEvent.click(button());
    assert.equal(menu().hidden, false);
    act(close);
    assert.equal(menu().hidden, true);
    assert.equal(button().getAttribute("aria-expanded"), "false");
    assert.equal(document.body.style.overflow, "");
    assert.equal(document.documentElement.style.overflow, "");
  }
});

test("a run's own page marks Runs and not New run, and New run marks only itself", () => {
  shown("/runs/6f1c9e0a-1b2c-4d3e-8f4a-5b6c7d8e9f00");
  fireEvent.click(button());
  assert.deepEqual(
    [...menu().querySelectorAll('a[aria-current="page"]')].map((link) => link.textContent),
    ["Runs"],
  );
  cleanup();

  shown("/runs/new");
  fireEvent.click(button());
  assert.deepEqual(
    [...menu().querySelectorAll('a[aria-current="page"]')].map((link) => link.textContent),
    ["New run"],
  );
});
