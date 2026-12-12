import "@/test/set-env";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ApiError } from "@/lib/api-error";
import { routeApi } from "@/lib/geekapi/server";
import { GET } from "@/app/api/videos/media/[mediaId]/route";

const VALID_MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const SIGNED_URL = "https://geek-media.geekatyourspot.com/m/header.payload.signature";

const originalVideoMediaUrl = routeApi.videoMediaUrl;

afterEach(() => {
  routeApi.videoMediaUrl = originalVideoMediaUrl;
});

function callGet(mediaId: string) {
  return GET(new Request(`http://localhost:3008/api/videos/media/${mediaId}`), {
    params: Promise.resolve({ mediaId }),
  } as never);
}

test("returns 400 with Cache-Control: no-store when mediaId is not a valid UUID", async () => {
  let called = false;
  routeApi.videoMediaUrl = async () => {
    called = true;
    return { mediaId: VALID_MEDIA_ID, url: SIGNED_URL, expiresAt: "2026-12-12T19:50:00Z" };
  };

  const res = await callGet("not-a-uuid");
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(called, false);
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, "invalid_request");
});

test("returns 404 when GeekAPI reports the media file is missing or cross-tenant", async () => {
  routeApi.videoMediaUrl = async () => {
    throw new ApiError("Media file was not found in this workspace.", 404, "not_found");
  };

  const res = await callGet(VALID_MEDIA_ID);
  assert.equal(res.status, 404);
  const body = (await res.json()) as { code?: string; error?: string };
  assert.equal(body.code, "not_found");
  assert.match(body.error ?? "", /not found/i);
});

test("returns 502 with Cache-Control: no-store when GeekAPI returns an untrusted media fetch URL", async () => {
  routeApi.videoMediaUrl = async (mediaId) => ({
    mediaId,
    url: "https://evil.example/m/header.payload.signature",
    expiresAt: "2026-12-12T19:50:00Z",
  });

  const res = await callGet(VALID_MEDIA_ID);
  assert.equal(res.status, 502);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, "invalid_media_url");
});

test("returns 302 redirect with Cache-Control: no-store to validated geek-media signed fetch URL", async () => {
  const requestedIds: string[] = [];
  routeApi.videoMediaUrl = async (mediaId) => {
    requestedIds.push(mediaId);
    return {
      mediaId,
      url: SIGNED_URL,
      expiresAt: "2026-12-12T19:50:00Z",
    };
  };

  const res = await callGet(VALID_MEDIA_ID);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), SIGNED_URL);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(requestedIds, [VALID_MEDIA_ID]);
});
