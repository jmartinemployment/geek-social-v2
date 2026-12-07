import { expect, test } from "@playwright/test";

// Signed-in pages, as listed in CLAUDE.md. A signed-out visitor must not see any of them.
const signedInPages = ["/dashboard", "/planner", "/library", "/uploads", "/post", "/accounts", "/ctas"];

for (const path of signedInPages) {
  test(`${path} is not shown to a signed-out visitor, and throws no page error`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(path, { waitUntil: "commit" });
    await page.waitForLoadState("domcontentloaded");

    // The visitor lands on the sign-in route, or on GeekOAuth's sign-in page: never on the signed-in page itself.
    expect(page.url()).toMatch(/\/api\/auth\/|^https:\/\/auth\.geekatyourspot\.com\//);
    expect(pageErrors).toEqual([]);
  });
}

test("the live route refuses a request with no sign-in", async ({ request }) => {
  const response = await request.get("/api/live", { maxRedirects: 0 });
  expect([307, 308, 401, 403]).toContain(response.status());
});
