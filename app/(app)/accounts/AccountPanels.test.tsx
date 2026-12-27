import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { AccountPanels } from "@/app/(app)/accounts/AccountPanels";
import { ToastProvider } from "@/components/Toaster";
import type { AccountsView, SocialAccount } from "@/lib/geekapi/publishing/types";

afterEach(cleanup);

const account = (change: Partial<SocialAccount>): SocialAccount => ({
  id: "acc-1",
  workspaceId: "ws-1",
  platform: "linkedin_organization",
  platformAccountId: "urn:li:organization:1",
  displayName: "Juniper Ledger",
  canRenew: true,
  accessExpiresAt: null,
  refreshExpiresAt: null,
  status: "connected",
  statusReason: null,
  connectedAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  demo: false,
  ...change,
});

const PLATFORMS = ["linkedin_organization", "linkedin_member", "facebook", "instagram", "instagram_direct", "threads", "youtube", "google_business"].map((platform) => ({
  platform,
  configured: true,
  problem: null,
}));

function shown(view: AccountsView, demo: boolean) {
  return render(
    <ToastProvider>
      <AccountPanels view={view} demo={demo} />
    </ToastProvider>,
  );
}

const panel = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;

test("outside the demo, each kind of account offers its network's sign-in and no demo connection", () => {
  shown({ accounts: [account({})], platforms: PLATFORMS }, false);
  screen.getByRole("button", { name: "Connect a LinkedIn Page" });
  screen.getByRole("button", { name: "Connect a YouTube channel" });
  screen.getByRole("button", { name: "Connect Instagram (no Facebook Page)" });
  screen.getByRole("button", { name: "Connect a Threads account" });
  assert.equal(screen.queryByRole("button", { name: "Add a demo connection" }), null);
  within(panel("LinkedIn Page")).getByText("Connected");
});

test("Google Business Profile has its own panel, last, with its Google sign-in, and says GeekAPI's reason when it cannot be connected", () => {
  shown({ accounts: [account({ platform: "google_business", platformAccountId: "accounts/111/locations/9001", displayName: "Geek @ Your Spot (Miami)" })], platforms: PLATFORMS }, false);
  const business = within(panel("Google Business Profile"));
  business.getByRole("button", { name: "Connect a Google Business Profile" });
  business.getByText("Geek @ Your Spot (Miami)");
  const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
  assert.equal(headings.at(-1), "Google Business Profile");
  cleanup();

  const problem = "Google Business Profile is not configured: it signs in through GeekSocial's Google OAuth client, and GEEK_SOCIAL_YOUTUBE_CLIENT_ID is not set.";
  shown(
    {
      accounts: [],
      platforms: PLATFORMS.map((p) => (p.platform === "google_business" ? { ...p, configured: false, problem } : p)),
    },
    false,
  );
  const unset = within(panel("Google Business Profile"));
  unset.getByText(problem);
  assert.equal(unset.queryByRole("button", { name: "Connect a Google Business Profile" }), null);
  unset.getByText("No Google Business Profile is connected.");
});

test("in the demo, each kind of account offers a demo connection by name and no network sign-in", () => {
  shown({ accounts: [], platforms: PLATFORMS }, true);
  assert.equal(screen.getAllByRole("button", { name: "Add a demo connection" }).length, 8);
  assert.equal(screen.queryByRole("button", { name: /^Connect / }), null);
  const youTube = within(panel("YouTube channel"));
  youTube.getByRole("textbox", { name: "Name of the demo YouTube channel" });
  youTube.getByText("No demo YouTube channel yet.");
});

test("a demo connection is worded as one that never sends, with no sign-in and no Connect again", () => {
  shown(
    {
      accounts: [
        account({
          id: "acc-demo",
          platform: "facebook",
          platformAccountId: "demo-5d1f0c1e-0000-4000-8000-000000000001",
          displayName: "Juniper Ledger",
          canRenew: false,
          demo: true,
        }),
      ],
      platforms: PLATFORMS,
    },
    true,
  );
  const facebook = within(panel("Facebook Page"));
  facebook.getByText("Demo connection: never sends");
  facebook.getByText("None: it is not signed in at the network");
  assert.equal(facebook.queryByRole("button", { name: "Connect again" }), null);
  facebook.getByRole("button", { name: "Disconnect" });
});
