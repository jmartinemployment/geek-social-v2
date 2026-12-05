import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen } from "@testing-library/react";
import { SiteFooter } from "@/components/SiteFooter";

afterEach(cleanup);

test("the footer is geekatyourspot.com's, and every link in it goes to geekatyourspot.com or its social pages", () => {
  render(<SiteFooter />);

  const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
  assert.ok(hrefs.length > 0);
  for (const href of hrefs) {
    assert.ok(
      href.startsWith("https://geekatyourspot.com") ||
        href.startsWith("https://www.facebook.com/") ||
        href.startsWith("https://www.linkedin.com/") ||
        href.startsWith("https://www.instagram.com/"),
      href,
    );
  }
  assert.ok(hrefs.includes("https://geekatyourspot.com/blog"));
  assert.ok(hrefs.includes("https://geekatyourspot.com/privacy-policy"));
  assert.ok(hrefs.includes("https://geekatyourspot.com/terms-and-conditions"));
  assert.equal(screen.getAllByText(/© 2026 Geek @ Your Spot LLC/).length, 2, "the phone and desktop blocks each carry it");
});
