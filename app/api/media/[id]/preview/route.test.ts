import "@/test/set-env";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { GET } from "@/app/api/media/[id]/preview/route";
import { ApiError } from "@/lib/api-error";
import { routeApi } from "@/lib/geekapi/server";

const VALID_ID = "55555555-5555-4555-8555-555555555555";
const originalMediaPreview = routeApi.mediaPreview;

afterEach(() => {
  routeApi.mediaPreview = originalMediaPreview;
});

function callGet(id: string, range?: string) {
  const headers = range ? { range } : undefined;
  return GET(new Request(`http://localhost:3008/api/media/${id}/preview`, { headers }), {
    params: Promise.resolve({ id }),
  } as never);
}

test("returns 400 when media preview id is not a valid UUID", async () => {
  let called = false;
  routeApi.mediaPreview = async () => {
    called = true;
    return new Response("ok");
  };

  const res = await callGet("not-a-uuid");
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(called, false);
});

test("streams preview bytes with Content-Type, private cache-control, and Range forwarding", async () => {
  let seenRange: string | null | undefined;
  routeApi.mediaPreview = async (_id, range) => {
    seenRange = range;
    return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
      status: 200,
      headers: {
        "content-type": "image/jpeg",
        "accept-ranges": "bytes",
      },
    });
  };

  const res = await callGet(VALID_ID, "bytes=0-2");
  assert.equal(res.status, 200);
  assert.equal(seenRange, "bytes=0-2");
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.equal(res.headers.get("accept-ranges"), "bytes");
  assert.equal(res.headers.get("cache-control"), "private, max-age=300");
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.deepEqual(Array.from(bytes), [0xff, 0xd8, 0xff]);
});

test("returns 404 when GeekAPI reports the media file is missing", async () => {
  routeApi.mediaPreview = async () => {
    throw new ApiError("That file was not found on the media server.", 404, "not_found");
  };

  const res = await callGet(VALID_ID);
  assert.equal(res.status, 404);
  const body = (await res.json()) as { code?: string };
  assert.equal(body.code, "not_found");
});
