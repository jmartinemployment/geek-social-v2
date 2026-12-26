import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACTIVE_WORKSPACE_COOKIE,
  clearActiveWorkspaceId,
  isValidWorkspaceId,
  readActiveWorkspaceId,
  writeActiveWorkspaceId,
} from "@/lib/server/active-workspace";
import { memberDisplayLabel } from "@/lib/geekapi/team-types";

test("active-workspace validates UUIDs and reads, writes, and clears the HttpOnly cookie", () => {
  const validId = "123e4567-e89b-12d3-a456-426614174000";
  assert.equal(isValidWorkspaceId(validId), true);
  assert.equal(isValidWorkspaceId("not-a-uuid"), false);
  assert.equal(isValidWorkspaceId(""), false);
  assert.equal(isValidWorkspaceId(null), false);

  const backing = new Map<string, { value: string; options?: Record<string, unknown> }>();
  const jar = {
    get: (name: string) => {
      const hit = backing.get(name);
      return hit ? { value: hit.value } : undefined;
    },
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      backing.set(name, { value, options });
    },
    delete: (name: string) => {
      backing.delete(name);
    },
  };

  // Invalid values are ignored on write and read.
  writeActiveWorkspaceId(jar, "invalid");
  assert.equal(readActiveWorkspaceId(jar), null);

  writeActiveWorkspaceId(jar, validId);
  assert.equal(readActiveWorkspaceId(jar), validId);
  assert.equal(backing.get(ACTIVE_WORKSPACE_COOKIE)?.options?.httpOnly, true);
  assert.equal(backing.get(ACTIVE_WORKSPACE_COOKIE)?.options?.sameSite, "lax");

  clearActiveWorkspaceId(jar);
  assert.equal(readActiveWorkspaceId(jar), null);
});

test("memberDisplayLabel prefers displayName, then email, then short userId", () => {
  const uid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  assert.equal(
    memberDisplayLabel({ userId: uid, displayName: "Sam Reviewer", email: "sam@agency.com" }),
    "Sam Reviewer",
  );
  assert.equal(
    memberDisplayLabel({ userId: uid, displayName: "   ", email: "sam@agency.com" }),
    "sam@agency.com",
  );
  assert.equal(
    memberDisplayLabel({ userId: uid, displayName: null, email: null }),
    "User aaaaaaaa",
  );
});
