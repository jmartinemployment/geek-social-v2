import assert from "node:assert/strict";
import { test } from "node:test";
import { brandCssVars, getTenantBrand } from "@/lib/tenant/brand-config";
import { resolveEntitlements } from "@/lib/tenant/entitlements";

test("getTenantBrand applies safe white-label overrides and rejects unsafe hex/URL values", () => {
  const brand = getTenantBrand({
    appName: "Acme Social",
    primaryColor: "#112233",
    accentColor: "not-a-color",
    supportEmail: "help@acme.example",
  });

  assert.equal(brand.appName, "Acme Social");
  assert.equal(brand.primaryColor, "#112233");
  // Invalid hex falls back safely to default.
  assert.equal(brand.accentColor, "#c83803");
  assert.equal(brand.supportEmail, "help@acme.example");

  const vars = brandCssVars(brand);
  assert.equal(vars["--brand-primary"], "#112233");
  assert.equal(vars["--brand-accent"], "#c83803");
});

test("resolveEntitlements returns expected white-label flags per plan tier", () => {
  assert.equal(resolveEntitlements("starter").whiteLabelEnabled, false);
  assert.equal(resolveEntitlements("pro").whiteLabelEnabled, true);
  assert.equal(resolveEntitlements("agency").customDomainEnabled, true);
  assert.equal(resolveEntitlements("agency").directMessagesEnabled, true);
});
