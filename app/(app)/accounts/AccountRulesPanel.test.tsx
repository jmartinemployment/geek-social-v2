import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { AccountRulesPanel } from "@/app/(app)/accounts/AccountRulesPanel";
import { ToastProvider } from "@/components/Toaster";
import type { AccountRule } from "@/lib/geekapi/library-types";

afterEach(cleanup);

const rule = (accountKind: string, change: Partial<AccountRule> = {}): AccountRule => ({
  accountKind,
  adWidth: 1080,
  adHeight: 1080,
  adFormat: "jpeg",
  adLogo: "white",
  logoWidth: 300,
  logoHeight: 300,
  logoFormat: "png",
  edited: false,
  updatedAt: "2026-12-07T12:00:00Z",
  ...change,
});

test("each kind of account shows its Ad's size, format and logo and its logo's size, and whose rule it is", () => {
  render(
    <ToastProvider>
      <AccountRulesPanel
        rules={[
          rule("linkedin_organization"),
          rule("instagram", { adWidth: 1080, adHeight: 1350, edited: true }),
          rule("youtube", { adWidth: null, adHeight: null, adFormat: null, adLogo: null, logoWidth: 800, logoHeight: 800 }),
        ]}
      />
    </ToastProvider>,
  );

  const linkedIn = within(screen.getByRole("row", { name: "LinkedIn Page" }));
  assert.equal((linkedIn.getByRole("textbox", { name: "LinkedIn Page Ad width" }) as HTMLInputElement).value, "1080");
  assert.equal((linkedIn.getByRole("combobox", { name: "LinkedIn Page Ad logo" }) as HTMLSelectElement).value, "white");
  linkedIn.getByText("Published default");

  const instagram = within(screen.getByRole("row", { name: "Instagram account" }));
  assert.equal((instagram.getByRole("textbox", { name: "Instagram account Ad height" }) as HTMLInputElement).value, "1350");
  instagram.getByText("Yours");

  const youtube = within(screen.getByRole("row", { name: "YouTube channel" }));
  youtube.getByText("Takes no Ads");
  assert.equal((youtube.getByRole("textbox", { name: "YouTube channel logo width" }) as HTMLInputElement).value, "800");
});
