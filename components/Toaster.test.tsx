import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "@/components/Toaster";

afterEach(cleanup);

function Harness() {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.error("Your Media Library could not be read: GeekRepository could not be reached.")}>
        Fire Error
      </button>
      <button type="button" onClick={() => toast.error("Another distinct error.")}>
        Fire Other Error
      </button>
      <button type="button" onClick={() => toast.success("Created and scheduled 4 posts.")}>
        Fire Success
      </button>
    </div>
  );
}

test("ToastProvider deduplicates identical active error toasts and allows re-showing after dismiss", () => {
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );

  const fireError = screen.getByRole("button", { name: "Fire Error" });
  fireEvent.click(fireError);
  fireEvent.click(fireError);
  fireEvent.click(fireError);

  assert.equal(screen.getAllByRole("alert").length, 1);

  // Distinct error still appears alongside it.
  fireEvent.click(screen.getByRole("button", { name: "Fire Other Error" }));
  assert.equal(screen.getAllByRole("alert").length, 2);

  // Dismissing the first error allows it to appear again if it recurs later.
  const dismissButtons = screen.getAllByRole("button", { name: "Dismiss" });
  fireEvent.click(dismissButtons[0]);
  assert.equal(screen.getAllByRole("alert").length, 1);

  fireEvent.click(fireError);
  assert.equal(screen.getAllByRole("alert").length, 2);
});

test("ToastProvider deduplicates identical active success toasts", () => {
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );

  const fireSuccess = screen.getByRole("button", { name: "Fire Success" });
  fireEvent.click(fireSuccess);
  fireEvent.click(fireSuccess);

  assert.equal(screen.getAllByRole("status").length, 1);
});
