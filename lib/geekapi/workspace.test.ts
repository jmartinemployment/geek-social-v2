import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@/lib/api-error";
import { workspaceApi } from "@/lib/geekapi/workspace";

const WORKSPACE = { id: "ws-1", ownerUserId: "user-1", name: "Juniper Ledger", storageQuotaBytes: 1, createdAt: "2026-12-04T00:00:00Z" };
const answering = (body: unknown) => workspaceApi(async () => new Response(JSON.stringify(body), { status: 200 }));

test("the workspace answer carries whether it is the demo account's", async () => {
  const view = await answering({ workspace: { ...WORKSPACE, demo: true }, ragAccess: true }).workspace();
  assert.equal(view.workspace.demo, true);
});

test("a workspace answer without demo is refused with the field named, never read as not the demo", async () => {
  await assert.rejects(answering({ workspace: WORKSPACE, ragAccess: false }).workspace(), (err: unknown) => {
    assert.ok(err instanceof ApiError);
    assert.match(err.message, /^GeekAPI's answer for your workspace is not what this app reads \(workspace\.demo: /);
    return true;
  });
});
