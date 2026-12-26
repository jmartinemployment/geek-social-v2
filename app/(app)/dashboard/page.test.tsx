import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import Dashboard from "@/app/(app)/dashboard/page";

afterEach(cleanup);

test("the dashboard lists every section of the app, in order, each a link to its page, and Runs is the one run screen", () => {
  render(<Dashboard />);

  assert.deepEqual(
    within(screen.getByRole("list")).getAllByRole("link").map((link) => [link.querySelector("span")?.textContent, link.getAttribute("href")]),
    [
      ["Post", "/post"],
      ["Videos", "/videos"],
      ["Calendar", "/planner"],
      ["Smart Queues", "/queues"],
      ["Analytics", "/analytics"],
      ["Inbox", "/inbox"],
      ["Ideas", "/ideas"],
      ["Brand Brain", "/brand"],
      ["Team", "/team"],
      ["Media Library", "/library"],
      ["Media Server", "/uploads"],
      ["CTA library", "/ctas"],
      ["Accounts", "/accounts"],
      ["Clients", "/agency"],
    ],
  );
});
