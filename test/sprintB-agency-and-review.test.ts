import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACTIVE_WORKSPACE_COOKIE,
  clearActiveWorkspaceId,
  isValidWorkspaceId,
  readActiveWorkspaceId,
  writeActiveWorkspaceId,
} from "@/lib/server/active-workspace";
import { SAMPLE_BULK_CSV, parseBulkCsv, parseCsvRecords } from "@/lib/csv-import";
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

test("parseBulkCsv parses SAMPLE_BULK_CSV cleanly and flags invalid rows deterministically", () => {
  const sample = parseBulkCsv(SAMPLE_BULK_CSV);
  assert.equal(sample.headerError, null);
  assert.equal(sample.rows.length, 3);
  assert.deepEqual(sample.rows.map((r) => r.errors), [[], [], []]);
  assert.equal(sample.rows[0].platform, "linkedin");
  assert.equal(sample.rows[0].utmParams?.campaign, "q1-cash-flow");

  const quoted = parseCsvRecords('platform,caption\nlinkedin,"Line 1, ""quoted""\nLine 2"');
  assert.equal(quoted.length, 2);
  assert.equal(quoted[1][1], 'Line 1, "quoted"\nLine 2');

  const mixed = parseBulkCsv(
    [
      "platform,caption,scheduled_for,link_url,utm_campaign",
      'gbp,"Open Saturday 9am",2026-12-30T14:00:00Z,https://example.com,Winter Promo',
      'tiktok,"Unsupported network",not-a-date,ftp://bad-link,',
    ].join("\n"),
  );
  assert.equal(mixed.headerError, null);
  assert.equal(mixed.rows[0].platform, "google_business");
  assert.equal(mixed.rows[0].errors.length, 0);
  assert.equal(mixed.rows[0].utmParams?.campaign, "winter-promo");
  assert.ok(mixed.rows[1].errors.length >= 3);
});
