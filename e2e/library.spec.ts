import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The Media Library in Chromium, as Jeff uses it in Google Chrome (plans/workflow-ready-to-test.md, Step 2a, Phase A). Signed in
 * through the stand-in GeekOAuth, against the stand-in GeekAPI. Chrome's folder picker is stood in for with a real folder in Chrome's
 * own private storage (OPFS), which Chrome hands out as the same kind of handle; the media server is answered inside the browser,
 * with the CORS headers it sends Chrome (Phase B).
 */

const GEEK_API = "http://127.0.0.1:3019";
const SITE = "http://localhost:3018";
const FOLDER = "Geek Media";

test.describe.configure({ mode: "serial" });

interface StandInState {
  library: { location: string; volumeId: string; logosFolder: string | null } | null;
  saved: { mediaId: string; libraryName: string }[];
  tickets: { fileName: string; contentType: string; bytes: number; libraryName?: string; mediaId: string }[];
  logos: { colour: string; mediaId: string; fileName: string; contentType: string }[];
}

/** Text on screen, passing over any hidden copy Next holds while it streams a part. */
const shown = (page: Page, text: string): Locator => page.getByText(text, { exact: true }).filter({ visible: true });

const standIn = async (): Promise<StandInState> => (await fetch(`${GEEK_API}/__test/state`)).json() as Promise<StandInState>;

test.beforeEach(async ({ page }) => {
  await fetch(`${GEEK_API}/__test/reset`, { method: "POST" });
  // Chrome's pickers, answering with the test's folder in Chrome's private storage; opened inside it (the Logos folder's choice),
  // with Images/Logos in it, where Jeff keeps his logos.
  await page.addInitScript((name) => {
    const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
    const logos = async () => (await (await folder()).getDirectoryHandle("Images", { create: true })).getDirectoryHandle("Logos", { create: true });
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: async (options?: { startIn?: unknown }) => (options?.startIn ? logos() : folder()),
    });
  }, FOLDER);
});

/** Puts a file into the test's library folder, as if the person had put it there. */
async function putFile(page: Page, path: string, text: string): Promise<void> {
  await page.evaluate(
    async ({ name, path, text }) => {
      let here = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
      const parts = path.split("/");
      for (const part of parts.slice(0, -1)) here = await here.getDirectoryHandle(part, { create: true });
      const writable = await (await here.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
      await writable.write(text);
      await writable.close();
    },
    { name: FOLDER, path, text },
  );
}

/** A file's text in the test's library folder, or null when it is not there. */
async function readFile(page: Page, path: string): Promise<string | null> {
  return page.evaluate(
    async ({ name, path }) => {
      try {
        let here = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
        const parts = path.split("/");
        for (const part of parts.slice(0, -1)) here = await here.getDirectoryHandle(part);
        return await (await (await here.getFileHandle(parts.at(-1)!)).getFile()).text();
      } catch {
        return null;
      }
    },
    { name: FOLDER, path },
  );
}

/** Signs in (the stand-in approves straight away), opens Media Library settings and chooses the test's folder. */
async function chooseTheFolder(page: Page): Promise<void> {
  await page.goto("/library/settings");
  await expect(shown(page, "No folder chosen yet.")).toBeVisible();
  await page.getByRole("button", { name: "Choose a folder" }).click();
  await expect(shown(page, `${FOLDER}, chosen in Chrome`)).toBeVisible();
  await expect(shown(page, "The library is on this computer.")).toBeVisible();
}

const cors = { "access-control-allow-origin": SITE, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, HEAD, POST, OPTIONS" };

test("the library's folder is chosen in Chrome, kept with GeekAPI by its name, and shown as chosen in Chrome", async ({ page }) => {
  await chooseTheFolder(page);
  const state = await standIn();
  expect(state.library?.location).toBe(FOLDER);
  expect(state.library?.volumeId).toMatch(/^chrome-[0-9a-f]{32}$/);

  // Chrome remembers it: a new visit finds the same folder without choosing it again.
  await page.reload();
  await expect(shown(page, "The library is on this computer.")).toBeVisible();
});

test("the library lists its files by folder, Refresh shows a file added since, and a file is sent to the media server", async ({ page }) => {
  const uploads: { authorization: string | undefined; contentType: string | undefined; bytes: number }[] = [];
  await page.route("https://geek-media.geekatyourspot.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const bytes = request.postDataBuffer()?.length ?? 0;
    uploads.push({ authorization: request.headers().authorization, contentType: request.headers()["content-type"], bytes });
    const ticket = (await standIn()).tickets.at(-1)!;
    return route.fulfill({ status: 201, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ mediaId: ticket.mediaId, bytes }) });
  });

  await chooseTheFolder(page);
  await putFile(page, "Images/logo.png", "PNG-BYTES!");
  await page.goto("/library");
  await expect(shown(page, "logo.png")).toBeVisible();

  await putFile(page, "Documents/brief.pdf", "%PDF-1.7");
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(shown(page, "brief.pdf")).toBeVisible();

  const logoRow = page.getByRole("listitem").filter({ hasText: "logo.png" });
  await logoRow.getByRole("button", { name: "Send to the media server" }).click();
  await expect(shown(page, '"logo.png" is on the media server.')).toBeVisible();

  expect(uploads).toEqual([{ authorization: "Bearer head.body.sign", contentType: "image/png", bytes: 10 }]);
  const ticket = (await standIn()).tickets.at(-1)!;
  expect(ticket).toMatchObject({ fileName: "logo.png", contentType: "image/png", bytes: 10, libraryName: "Images/logo.png" });
});

test("a file AI made is saved into the library under its name, GeekAPI is told, and the shared saved list records it", async ({ page }) => {
  const picture = "AI-PICTURE";
  await page.route("https://geek-media.geekatyourspot.com/**", (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: { ...cors, "content-type": "image/png", "content-length": String(picture.length) }, body: picture });
  });

  await chooseTheFolder(page);
  const mediaId = randomUUID();
  await fetch(`${GEEK_API}/__test/unsaved`, {
    method: "POST",
    body: JSON.stringify({
      mediaId,
      kind: "image",
      origin: "ai",
      name: "ad spend 1",
      contentType: "image/png",
      folder: "Images",
      fetchUrl: "https://geek-media.geekatyourspot.com/m/aaa.bbb.ccc",
      fetchExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }),
  });

  await page.reload();
  await expect(shown(page, "Saved 1 file to your Media Library.")).toBeVisible();

  expect(await readFile(page, "Images/ad spend 1.png")).toBe(picture);
  expect((await standIn()).saved).toEqual([{ mediaId, libraryName: "Images/ad spend 1.png" }]);
  const savedList = JSON.parse((await readFile(page, ".geek-social-v2/saved.json")) ?? "{}") as { saved: { mediaId: string }[] };
  expect(savedList.saved.map((entry) => entry.mediaId)).toEqual([mediaId]);

  // The next visit saves nothing twice.
  await page.reload();
  await expect(shown(page, "The library is on this computer.")).toBeVisible();
  expect(await readFile(page, "Images/ad spend 1 (2).png")).toBeNull();
});

test("the white logo is chosen from Images/Logos, where Jeff keeps it, sent, kept with GeekAPI, and shown in settings", async ({ page }) => {
  await page.route("https://geek-media.geekatyourspot.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const bytes = request.postDataBuffer()?.length ?? 0;
    const ticket = (await standIn()).tickets.at(-1)!;
    return route.fulfill({ status: 201, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ mediaId: ticket.mediaId, bytes }) });
  });

  await chooseTheFolder(page);
  await putFile(page, "Images/Logos/white.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#fff"/></svg>');
  await putFile(page, "Images/Logos/notes.txt", "not a logo");
  await putFile(page, "Images/ad spend 1.png", "PNG");

  // The Logos folder is chosen first, in the folder picker opened inside the library.
  const white = page.getByRole("region", { name: "White logo" });
  await expect(white.getByText("Choose your Logos folder above first.")).toBeVisible();
  await page.getByRole("button", { name: "Choose the Logos folder" }).click();
  await expect(shown(page, "Your logos folder is Images/Logos.")).toBeVisible();
  expect((await standIn()).library?.logosFolder).toBe("Images/Logos");
  await expect(page.getByRole("region", { name: "Logos folder" }).getByText("Images/Logos", { exact: true })).toBeVisible();

  await expect(white.getByText("None chosen")).toBeVisible();
  await white.getByRole("button", { name: "Choose from your library" }).click();
  await expect(white.getByText("Images/Logos/white.svg", { exact: true })).toBeVisible();
  await expect(white.getByText("Images/Logos/notes.txt")).toHaveCount(0);
  await expect(white.getByText("Images/ad spend 1.png")).toHaveCount(0);
  await white.getByRole("button", { name: "Use as the white logo" }).click();
  await expect(shown(page, "Your white logo is white.svg.")).toBeVisible();

  const state = await standIn();
  const ticket = state.tickets.at(-1)!;
  expect(ticket).toMatchObject({ fileName: "white.svg", contentType: "image/svg+xml", libraryName: "Images/Logos/white.svg" });
  expect(state.logos).toEqual([expect.objectContaining({ colour: "white", mediaId: ticket.mediaId, fileName: "white.svg", contentType: "image/svg+xml" })]);

  await expect(white.getByRole("img", { name: "Your white logo" })).toBeVisible();
  await expect(white.getByText("white.svg", { exact: false })).toBeVisible();
});

test("each account's logo files are made from the chosen white logo at each account's size and format, and written into Logos", async ({ page }) => {
  await page.route("https://geek-media.geekatyourspot.com/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const bytes = request.postDataBuffer()?.length ?? 0;
    const ticket = (await standIn()).tickets.at(-1)!;
    return route.fulfill({ status: 201, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ mediaId: ticket.mediaId, bytes }) });
  });

  await chooseTheFolder(page);
  await putFile(page, "Images/Logos/white.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#fff"/></svg>');
  await page.reload();
  await expect(shown(page, "Choose your white or black logo above first: these files are made from it.")).toBeVisible();
  await page.getByRole("button", { name: "Choose the Logos folder" }).click();
  await expect(shown(page, "Your logos folder is Images/Logos.")).toBeVisible();

  const white = page.getByRole("region", { name: "White logo" });
  await white.getByRole("button", { name: "Choose from your library" }).click();
  await white.getByRole("button", { name: "Use as the white logo" }).click();
  await expect(shown(page, "Your white logo is white.svg.")).toBeVisible();
  await page.reload();

  await expect(shown(page, "Images/Logos/LinkedIn Page white logo 300x300.png")).toBeVisible();
  await expect(shown(page, "Images/Logos/YouTube channel white logo 800x800.jpg")).toBeVisible();
  await page.getByRole("button", { name: "Make the 2 missing files" }).click();
  await expect(shown(page, "Made 2 logo files in Images/Logos.")).toBeVisible();
  await expect(shown(page, "Every account's logo file is in your library.")).toBeVisible();

  // Each file as the browser reads it back from the folder: its size, and the colour at its middle and its corner.
  const read = (path: string) =>
    page.evaluate(
      async ({ name, path }) => {
        let here = await (await navigator.storage.getDirectory()).getDirectoryHandle(name);
        const parts = path.split("/");
        for (const part of parts.slice(0, -1)) here = await here.getDirectoryHandle(part);
        const file = await (await here.getFileHandle(parts.at(-1)!)).getFile();
        const bitmap = await createImageBitmap(file);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        const at = (x: number, y: number) => [...context.getImageData(x, y, 1, 1).data];
        return { type: file.type || (await file.slice(0, 4).text()), width: bitmap.width, height: bitmap.height, middle: at(bitmap.width / 2, bitmap.height / 2), corner: at(2, 2) };
      },
      { name: FOLDER, path },
    );
  const png = await read("Images/Logos/LinkedIn Page white logo 300x300.png");
  expect([png.width, png.height, png.middle, png.corner]).toEqual([300, 300, [255, 255, 255, 255], [0, 0, 0, 0]]);
  const jpeg = await read("Images/Logos/YouTube channel white logo 800x800.jpg");
  expect([jpeg.width, jpeg.height]).toEqual([800, 800]);
  expect(jpeg.middle.slice(0, 3).every((value) => value > 245)).toBe(true);
  // The white logo sits on the Ads' navy, #0B162A, in a JPEG.
  expect(jpeg.corner.slice(0, 3).map((value, i) => Math.abs(value - [11, 22, 42][i]!) <= 4)).toEqual([true, true, true]);
});

