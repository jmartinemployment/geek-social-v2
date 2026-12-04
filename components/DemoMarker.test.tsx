import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen } from "@testing-library/react";
import { DemoBar, DemoPill } from "@/components/DemoMarker";

afterEach(cleanup);

test("the demo account's workspace shows the Demo account pill and the bar saying nothing it schedules is published", () => {
  render(
    <>
      <DemoPill demo />
      <DemoBar demo />
    </>,
  );
  screen.getByText("Demo account", { selector: "span" });
  const bar = screen.getByRole("note", { name: "Demo account" });
  assert.match(bar.textContent ?? "", /^This is the demo account\. Nothing it schedules is published/);
});

test("any other workspace shows neither", () => {
  const { container } = render(
    <>
      <DemoPill demo={false} />
      <DemoBar demo={false} />
    </>,
  );
  assert.equal(container.innerHTML, "");
  assert.equal(screen.queryByText("Demo account"), null);
});
