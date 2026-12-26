import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LibrarySaverRunner, type LibrarySaverActions } from "@/components/LibrarySaver";
import { LiveContext, type LiveEventName } from "@/components/LiveProvider";
import { ToastProvider } from "@/components/Toaster";
import type { GeekSocialApp } from "@/lib/browser/app-bridge";
import type { Outcome } from "@/lib/api-error";
import type { MediaLibraryLocation } from "@/lib/geekapi/library-types";

afterEach(cleanup);

function makeApp() {
  let onChangeCalls = 0;
  const app: GeekSocialApp = {
    chooseMedia: async () => ({ kind: "cancelled" }),
    upload: async () => ({ kind: "cancelled", why: "unused" }),
    cancel: async () => undefined,
    onProgress: () => () => undefined,
    library: {
      chooseLocation: async () => ({ kind: "cancelled" }),
      check: async () => ({ kind: "here" }),
      list: async () => ({ kind: "listed", files: [] }),
      choose: async () => ({ kind: "cancelled" }),
      save: async () => ({ kind: "saved", libraryName: "Images/file.png" }),
      onChange: () => {
        onChangeCalls += 1;
        return () => undefined;
      },
    },
  };
  return { app, getOnChangeCalls: () => onChangeCalls };
}

function makeLiveBus() {
  const listeners = new Map<LiveEventName, Set<(body: unknown) => void>>();
  return {
    value: {
      state: { kind: "live" as const },
      subscribe: (name: LiveEventName, listener: (body: unknown) => void) => {
        let set = listeners.get(name);
        if (!set) {
          set = new Set();
          listeners.set(name, set);
        }
        set.add(listener);
        return () => {
          listeners.get(name)?.delete(listener);
        };
      },
      reconnect: () => undefined,
    },
    emit: (name: LiveEventName, body: unknown = null) => {
      for (const listener of listeners.get(name) ?? []) listener(body);
    },
  };
}

const LOCATION: MediaLibraryLocation = {
  location: "/Volumes/Seagate/library",
  volumeId: "VOL-1",
  setAt: "2026-12-26T00:00:00Z",
};

test("LibrarySaverRunner reads library location once on mount and wires drive watching without a second request", async () => {
  let reads = 0;
  const { app, getOnChangeCalls } = makeApp();
  const live = makeLiveBus();
  const actions: LibrarySaverActions = {
    readLocation: async () => {
      reads += 1;
      return { ok: true, value: LOCATION };
    },
    readUnsaved: async () => ({ ok: true, value: [] }),
    markSaved: async () => ({ ok: true }),
  };

  render(
    <ToastProvider>
      <LiveContext.Provider value={live.value}>
        <LibrarySaverRunner app={app} actions={actions} />
      </LiveContext.Provider>
    </ToastProvider>,
  );

  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

  assert.equal(reads, 1);
  assert.equal(getOnChangeCalls(), 1);
  assert.equal(screen.queryAllByRole("alert").length, 0);
});

test("LibrarySaverRunner stops back-to-back failure loops, suppresses repeated identical outage toasts, and reports again after recovery", async () => {
  let reads = 0;
  let answer: Outcome<MediaLibraryLocation | null> = {
    ok: false,
    error: { message: "GeekRepository could not be reached.", status: 503, code: "store_unavailable" },
  };
  const { app } = makeApp();
  const live = makeLiveBus();
  const actions: LibrarySaverActions = {
    readLocation: async () => {
      reads += 1;
      return answer;
    },
    readUnsaved: async () => ({ ok: true, value: [] }),
    markSaved: async () => ({ ok: true }),
  };

  render(
    <ToastProvider>
      <LiveContext.Provider value={live.value}>
        <LibrarySaverRunner app={app} actions={actions} />
      </LiveContext.Provider>
    </ToastProvider>,
  );

  // Trigger another live event while the initial pass is in flight; on failure it should not immediately loop again.
  await act(async () => {
    live.emit("resync");
    await Promise.resolve();
    await Promise.resolve();
  });

  assert.equal(reads, 1);
  assert.equal(screen.getAllByRole("alert").length, 1);
  screen.getByText("Your Media Library could not be read: GeekRepository could not be reached.");

  // Dismiss the alert and trigger focus while the same outage persists: should not re-spam the same toast.
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  assert.equal(screen.queryAllByRole("alert").length, 0);

  await act(async () => {
    fireEvent.focus(window);
    await Promise.resolve();
    await Promise.resolve();
  });
  assert.equal(screen.queryAllByRole("alert").length, 0);

  // Recover on the next pass, then fail again later: the new failure should surface cleanly once.
  answer = { ok: true, value: LOCATION };
  await act(async () => {
    live.emit("MediaStored");
    await Promise.resolve();
    await Promise.resolve();
  });

  answer = {
    ok: false,
    error: { message: "GeekRepository could not be reached.", status: 503, code: "store_unavailable" },
  };
  await act(async () => {
    live.emit("resync");
    await Promise.resolve();
    await Promise.resolve();
  });

  assert.equal(screen.getAllByRole("alert").length, 1);
});
