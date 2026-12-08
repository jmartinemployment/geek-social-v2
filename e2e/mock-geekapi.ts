import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";

/**
 * A stand-in for GeekAPI for the Playwright library suite: the routes the Media Library's pages and their Server Actions call, kept
 * in memory, answering in GeekAPI's shapes and error form (`{ error, code }`). `/__test/*` lets a test set what is waiting to be
 * saved and read back what the site told GeekAPI. Any other route answers 404, as GeekAPI does for an unknown one.
 */

export const MEDIA_UPLOAD = "https://geek-media.geekatyourspot.com/upload";

interface Unsaved {
  mediaId: string;
  kind: "video" | "image" | "pdf";
  origin: "person" | "ai";
  name: string;
  contentType: string;
  folder: string;
  fetchUrl: string;
  fetchExpiresAt: string;
}

interface State {
  library: { location: string; volumeId: string; setAt: string; logosFolder: string | null } | null;
  unsaved: Unsaved[];
  saved: { mediaId: string; libraryName: string }[];
  tickets: { fileName: string; contentType: string; bytes: number; libraryName?: string; mediaId: string }[];
  logos: { colour: string; mediaId: string; fileName: string; contentType: string; chosenAt: string }[];
}

const fresh = (): State => ({ library: null, unsaved: [], saved: [], tickets: [], logos: [] });

/** What the stand-in answers as a chosen logo's file: a white mark, sized only by its viewBox, as many exported logos are. */
const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#fff"/></svg>';

/** What two kinds of account take, as GeekRepository's published defaults say: one PNG logo file, one JPEG. */
const RULES = [
  { accountKind: "linkedin_organization", adWidth: 1080, adHeight: 1080, adFormat: "jpeg", adLogo: "white", logoWidth: 300, logoHeight: 300, logoFormat: "png", edited: false, updatedAt: "2026-12-07T12:00:00Z" },
  { accountKind: "youtube", adWidth: null, adHeight: null, adFormat: null, adLogo: null, logoWidth: 800, logoHeight: 800, logoFormat: "jpeg", edited: false, updatedAt: "2026-12-07T12:00:00Z" },
];

async function body(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : null;
}

export async function startMockGeekApi(port: number): Promise<Server> {
  let state = fresh();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
    const method = request.method ?? "GET";
    const json = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    const none = () => {
      response.writeHead(204);
      response.end();
    };

    // ----- The test's own door -----
    if (path === "/__test/reset" && method === "POST") return ((state = fresh()), none());
    if (path === "/__test/state" && method === "GET") return json(200, state);
    if (path === "/__test/unsaved" && method === "POST") {
      state.unsaved.push((await body(request)) as Unsaved);
      return none();
    }

    if (!request.headers.authorization?.startsWith("Bearer ")) return json(401, { error: "Sign in again.", code: "unauthorized" });

    // ----- The workspace and its library -----
    if (path === "/api/workspace" && method === "GET") {
      return json(200, {
        workspace: { id: "11111111-1111-4111-8111-111111111111", ownerUserId: "6f1c1a52-6b7a-4d43-9a9a-2a3e8f9c0b11", name: "Ada", storageQuotaBytes: 50_000_000_000, createdAt: "2026-12-01T00:00:00Z", demo: false },
        ragAccess: false,
      });
    }
    if (path === "/api/workspace/library" && method === "GET") {
      return state.library ? json(200, state.library) : json(404, { error: "No Media Library is set.", code: "not_found" });
    }
    if (path === "/api/workspace/library" && method === "PUT") {
      const asked = (await body(request)) as { location: string; volumeId: string };
      state.library = { location: asked.location, volumeId: asked.volumeId, setAt: new Date().toISOString(), logosFolder: state.library?.logosFolder ?? null };
      return json(200, state.library);
    }
    if (path === "/api/workspace/library/logos-folder" && method === "PUT") {
      if (!state.library) return json(404, { error: "Choose your Media Library's folder first; the logos folder is a folder inside it.", code: "not_found" });
      state.library = { ...state.library, logosFolder: ((await body(request)) as { folder: string }).folder };
      return json(200, state.library);
    }

    // ----- What each account takes -----
    if (path === "/api/workspace/account-rules" && method === "GET") return json(200, RULES);

    // ----- The logos -----
    if (path === "/api/workspace/logos" && method === "GET") return json(200, state.logos);
    const logoMatch = /^\/api\/workspace\/logos\/(white|black)(\/file)?$/.exec(path);
    if (logoMatch && !logoMatch[2] && method === "PUT") {
      const asked = (await body(request)) as { mediaId: string; fileName: string; contentType: string };
      const logo = { colour: logoMatch[1]!, ...asked, chosenAt: new Date().toISOString() };
      state.logos = [...state.logos.filter((kept) => kept.colour !== logo.colour), logo];
      return json(200, logo);
    }
    if (logoMatch && logoMatch[2] && method === "GET") {
      if (!state.logos.some((kept) => kept.colour === logoMatch[1])) return json(404, { error: "No logo is chosen.", code: "not_found" });
      response.writeHead(200, { "content-type": "image/svg+xml" });
      return response.end(LOGO_SVG);
    }

    // ----- Stored files -----
    const base = "/api/geek-content-creator/media";
    if (path === `${base}/unsaved` && method === "GET") {
      const saved = new Set(state.saved.map((entry) => entry.mediaId));
      return json(200, { media: state.unsaved.filter((item) => !saved.has(item.mediaId)) });
    }
    const savedMatch = /^\/api\/geek-content-creator\/media\/([^/]+)\/saved$/.exec(path);
    if (savedMatch && method === "POST") {
      const { libraryName } = (await body(request)) as { libraryName: string };
      state.saved.push({ mediaId: savedMatch[1]!, libraryName });
      return none();
    }
    if (path === `${base}/upload-tokens` && method === "POST") {
      const asked = (await body(request)) as { fileName: string; contentType: string; bytes: number; libraryName?: string };
      const mediaId = randomUUID();
      state.tickets.push({ ...asked, mediaId });
      return json(200, { mediaId, uploadUrl: MEDIA_UPLOAD, token: "head.body.sign", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), maxBytes: asked.bytes });
    }

    return json(404, { error: "No such route in the GeekAPI stand-in.", code: "not_found" });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return server;
}
