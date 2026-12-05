import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { SiteNavbar } from "@/components/SiteNavbar";

afterEach(cleanup);

test("the navbar holds Home and Dashboard and nothing else, with the page's own end beside them", () => {
  render(<SiteNavbar end={<a href="/api/auth/login">Sign in</a>} />);

  const items = within(screen.getByRole("navigation", { name: "Site" })).getAllByRole("link");
  assert.deepEqual(
    items.map((link) => [link.textContent, link.getAttribute("href")]),
    [
      ["Home", "/"],
      ["Dashboard", "/dashboard"],
    ],
  );
  assert.equal(screen.queryByRole("button"), null, "no menu opens from the navbar");
  assert.equal(screen.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/api/auth/login");
  assert.equal(screen.getByRole("link", { name: "Geek-Social-v2 home" }).getAttribute("href"), "/");
});
