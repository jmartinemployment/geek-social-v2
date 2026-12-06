import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaveAnswer, SaveRequest } from "@/lib/browser/app-bridge";
import type { UnsavedMedia } from "@/lib/geekapi/runs/types";
import { savePass, type SavePassParts } from "@/lib/browser/save-pass";

const LOCATION = { location: "/Volumes/Seagate/library", volumeId: "0A1B2C3D-4E5F-4061-8273-9A8B7C6D5E4F", setAt: "2026-12-03T10:00:00Z" };
const SHORT: UnsavedMedia = {
  mediaId: "0d9c3a52-7a4e-4f6e-9f1c-2b8f6c1d2e3f",
  kind: "video",
  origin: "ai",
  name: "talk - Short 1.mp4",
  contentType: "video/mp4",
  folder: "video/shorts",
  fetchUrl: "https://geek-media.geekatyourspot.com/m/a.b.c",
  fetchExpiresAt: "2026-12-03T11:00:00Z",
};
const PDF: UnsavedMedia = { ...SHORT, mediaId: "1e0d4b63-8b5f-4a7f-8a2d-3c9a7d2e3f40", kind: "pdf", name: "deck.pdf", contentType: "application/pdf", folder: "Documents" };

function parts(overrides: Partial<SavePassParts> & { answers?: SaveAnswer[] } = {}) {
  const did: string[] = [];
  const answers = [...(overrides.answers ?? [])];
  const made: SavePassParts = {
    library: {
      check: async () => ({ kind: "here" }),
      save: async (_location, request: SaveRequest) => {
        did.push(`save ${request.mediaId === SHORT.mediaId ? "short" : "pdf"} ${request.folder}/${request.name}`);
        return answers.shift() ?? { kind: "saved", libraryName: `${request.folder}/${request.name}` };
      },
    },
    readLocation: async () => ({ ok: true, value: LOCATION }),
    readUnsaved: async () => ({ ok: true, value: [SHORT, PDF] }),
    markSaved: async (mediaId, libraryName) => {
      did.push(`saved ${mediaId} ${libraryName}`);
      return { ok: true };
    },
    ...overrides,
  };
  return { parts: made, did };
}

test("every unsaved file is saved into its folder, and GeekAPI is told each one's name", async () => {
  const { parts: p, did } = parts();
  assert.deepEqual(await savePass(p), { saved: 2, stopped: null, problems: [] });
  assert.deepEqual(did, [
    "save short video/shorts/talk - Short 1.mp4",
    `saved ${SHORT.mediaId} video/shorts/talk - Short 1.mp4`,
    "save pdf Documents/deck.pdf",
    `saved ${PDF.mediaId} Documents/deck.pdf`,
  ]);
});

test("with no library set, or the library not on this computer, nothing is saved", async () => {
  const none = parts({ readLocation: async () => ({ ok: true, value: null }) });
  assert.deepEqual(await savePass(none.parts), { saved: 0, stopped: null, problems: [] });
  const away = parts();
  away.parts.library.check = async () => ({ kind: "missing", why: "The drive is not connected." });
  assert.deepEqual(await savePass(away.parts), { saved: 0, stopped: null, problems: [] });
  assert.deepEqual([...none.did, ...away.did], []);
});

test("a file that fails is reported and the next is tried; the drive going away stops the pass", async () => {
  const failing = parts({ answers: [{ kind: "failed", why: "The download was cut short." }] });
  const report = await savePass(failing.parts);
  assert.equal(report.saved, 1);
  assert.deepEqual(report.problems, ['"talk - Short 1.mp4" could not be saved to your Media Library: The download was cut short.']);

  const unplugged = parts({ answers: [{ kind: "missing", why: "The drive was disconnected." }] });
  assert.deepEqual(await savePass(unplugged.parts), { saved: 0, stopped: "The drive was disconnected.", problems: [] });
  assert.deepEqual(unplugged.did, ["save short video/shorts/talk - Short 1.mp4"]);
});

test("a file saved but not heard of by GeekAPI is reported, and asked for again by its id next time, which the app answers without writing", async () => {
  let refuse = true;
  const first = parts({
    readUnsaved: async () => ({ ok: true, value: [SHORT] }),
    markSaved: async () => (refuse ? { ok: false, error: "GeekAPI could not be reached." } : { ok: true }),
  });
  const report = await savePass(first.parts);
  assert.equal(report.saved, 0);
  assert.match(report.problems[0], /is in your Media Library as video\/shorts\/talk - Short 1\.mp4, but GeekAPI could not be told/);

  refuse = false;
  const again = await savePass(first.parts);
  assert.equal(again.saved, 1);
  assert.deepEqual(first.did, ["save short video/shorts/talk - Short 1.mp4", "save short video/shorts/talk - Short 1.mp4"]);
});

test("a refusal reading the library or the unsaved files stops the pass and says why", async () => {
  const unreadable = parts({ readLocation: async () => ({ ok: false, error: { message: "GeekAPI is down.", status: 503, code: null } }) });
  assert.equal((await savePass(unreadable.parts)).stopped, "Your Media Library could not be read: GeekAPI is down.");
  const noList = parts({ readUnsaved: async () => ({ ok: false, error: { message: "The media server is down.", status: 503, code: "media_unavailable" } }) });
  assert.equal((await savePass(noList.parts)).stopped, "The files waiting for your Media Library could not be read: The media server is down.");
});

test("a file of a type the library does not keep is reported, not saved", async () => {
  const odd = parts({ readUnsaved: async () => ({ ok: true, value: [{ ...PDF, contentType: "text/html", name: "page.html" }] }) });
  assert.deepEqual(await savePass(odd.parts), { saved: 0, stopped: null, problems: ['"page.html" is a text/html file, which the Media Library does not keep.'] });
  assert.deepEqual(odd.did, []);
});
