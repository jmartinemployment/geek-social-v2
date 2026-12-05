import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen } from "@testing-library/react";
import { DemoPill } from "@/components/DemoMarker";

afterEach(cleanup);

test("the demo account's workspace shows the Demo account pill and no bar under the navbar", () => {
  render(<DemoPill demo />);
  screen.getByText("Demo account", { selector: "span" });
  assert.equal(screen.queryByRole("note"), null);
});

test("any other workspace shows no pill", () => {
  const { container } = render(<DemoPill demo={false} />);
  assert.equal(container.innerHTML, "");
  assert.equal(screen.queryByText("Demo account"), null);
});
