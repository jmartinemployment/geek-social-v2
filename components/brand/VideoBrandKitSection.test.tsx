import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/Toaster";
import {
  VideoBrandKitSection,
  type VideoBrandActionResult,
} from "@/components/brand/VideoBrandKitSection";
import type { TenantBrand, UpsertTenantBrandInput } from "@/lib/geekapi/video/types";

afterEach(cleanup);

const EXISTING_BRAND: TenantBrand = {
  workspaceId: "ws-1",
  slug: "northstar-studio",
  customDomain: "studio.northstar.example",
  appName: "Northstar Studio",
  logoMediaId: null,
  faviconMediaId: null,
  watermarkMediaId: null,
  themeTokens: {
    canvasColor: "#0B162A",
    accentColor: "#C83803",
    accentHoverColor: "#A92F02",
    headingFont: "Sora",
    bodyFont: "Figtree",
    footerText: "Built for small businesses.",
  },
  defaultVoiceId: "am_mark",
  defaultFps: 30,
  defaultResolution: "1920x1080",
  brandAssets: {
    logo_light: "Images/logo-light.png",
    mascot_front: "Images/robot/robot-facing-front.png",
    mascot_left: "Images/robot/robot-facing-left.png",
    mascot_right: "Images/robot/robot-facing-right.png",
    mascot_greenscreen: "Images/robot/robot-greenscreen.mp4",
    outro_card: "Images/outro-card.png",
    custom_badge: "Images/custom-badge.png",
  },
  updatedAt: "2026-12-10T14:00:00Z",
};

function renderSection(options: {
  brand?: TenantBrand | null;
  role?: string;
  loadError?: string | null;
  onSave?: (input: UpsertTenantBrandInput) => Promise<VideoBrandActionResult>;
} = {}) {
  return render(
    <ToastProvider>
      <VideoBrandKitSection
        brand={options.brand === undefined ? EXISTING_BRAND : options.brand}
        role={options.role ?? "owner"}
        loadError={options.loadError ?? null}
        onSave={options.onSave ?? (async () => ({ ok: true, message: "Video brand kit saved." }))}
      />
    </ToastProvider>,
  );
}

test("renders existing video brand kit fields and submits edited values including theme tokens and brandAssets slots", async () => {
  const saved: UpsertTenantBrandInput[] = [];
  renderSection({
    onSave: async (input) => {
      saved.push(input);
      return { ok: true, message: "Video brand kit saved." };
    },
  });

  assert.equal((screen.getByLabelText("Video brand name") as HTMLInputElement).value, "Northstar Studio");
  assert.equal((screen.getByLabelText("Brand slug") as HTMLInputElement).value, "northstar-studio");
  assert.equal((screen.getByLabelText("Default voice ID") as HTMLInputElement).value, "am_mark");
  assert.equal((screen.getByLabelText("Default frame rate (FPS)") as HTMLSelectElement).value, "30");
  assert.equal((screen.getByLabelText("Default resolution") as HTMLSelectElement).value, "1920x1080");
  assert.equal((screen.getByLabelText("Canvas color") as HTMLInputElement).value, "#0B162A");
  assert.equal((screen.getByLabelText("Accent color") as HTMLInputElement).value, "#C83803");
  assert.equal((screen.getByLabelText("Mascot front") as HTMLInputElement).value, "Images/robot/robot-facing-front.png");

  fireEvent.change(screen.getByLabelText("Video brand name"), { target: { value: "Harbor Guide" } });
  fireEvent.change(screen.getByLabelText("Default voice ID"), { target: { value: "af_bella" } });
  fireEvent.change(screen.getByLabelText("Default frame rate (FPS)"), { target: { value: "60" } });
  fireEvent.change(screen.getByLabelText("Default resolution"), { target: { value: "2560x1440" } });
  fireEvent.change(screen.getByLabelText("Canvas color"), { target: { value: "#102030" } });
  fireEvent.change(screen.getByLabelText("Accent color"), { target: { value: "#D9480F" } });
  fireEvent.change(screen.getByLabelText("Outro card"), { target: { value: "Images/new-outro.png" } });
  fireEvent.change(screen.getByLabelText("Mascot left"), { target: { value: "" } });

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save video brand kit" }));
  });

  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], {
    slug: "northstar-studio",
    appName: "Harbor Guide",
    customDomain: "studio.northstar.example",
    logoMediaId: null,
    faviconMediaId: null,
    watermarkMediaId: null,
    defaultVoiceId: "af_bella",
    defaultFps: 60,
    defaultResolution: "2560x1440",
    themeTokens: {
      canvasColor: "#102030",
      accentColor: "#D9480F",
      accentHoverColor: "#A92F02",
      headingFont: "Sora",
      bodyFont: "Figtree",
      footerText: "Built for small businesses.",
    },
    brandAssets: {
      logo_light: "Images/logo-light.png",
      mascot_front: "Images/robot/robot-facing-front.png",
      mascot_right: "Images/robot/robot-facing-right.png",
      mascot_greenscreen: "Images/robot/robot-greenscreen.mp4",
      outro_card: "Images/new-outro.png",
      custom_badge: "Images/custom-badge.png",
    },
  });
});

test("unconfigured brand renders neutral empty defaults without hardcoded platform names", () => {
  renderSection({ brand: null });

  screen.getByText(/No video brand kit is saved for this workspace yet/);
  assert.equal((screen.getByLabelText("Video brand name") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Brand slug") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Default voice ID") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Default frame rate (FPS)") as HTMLSelectElement).value, "30");
  assert.equal((screen.getByLabelText("Default resolution") as HTMLSelectElement).value, "1920x1080");
  assert.equal((screen.getByLabelText("Light logo") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Mascot front") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Mascot greenscreen") as HTMLInputElement).value, "");
  assert.equal((screen.getByLabelText("Outro card") as HTMLInputElement).value, "");

  assert.equal(document.body.textContent?.includes("Geek @ Your Spot"), false);
  assert.equal(document.body.textContent?.includes("Geek-Video"), false);

  const inputs = [...document.querySelectorAll("input")];
  for (const input of inputs) {
    const combined = `${input.value} ${input.getAttribute("placeholder") ?? ""}`.toLowerCase();
    for (const hex of ["#0b162a", "#c83803", "#a92f02"]) {
      assert.equal(combined.includes(hex), false, `expected no hardcoded tenant color ${hex} in input`);
    }
  }
  for (const label of ["Canvas color", "Accent color", "Accent hover color"]) {
    assert.equal((screen.getByLabelText(label) as HTMLInputElement).getAttribute("placeholder"), "#RRGGBB");
    assert.equal((screen.getByLabelText(`${label} swatch`) as HTMLInputElement).value, "#000000");
  }
});

test("non-admin roles see read-only controls and no save button", () => {
  for (const role of ["editor", "reviewer", "client_guest"] as const) {
    renderSection({ role });
    const appNameInput = screen.getByLabelText("Video brand name") as HTMLInputElement;
    assert.equal(appNameInput.matches(":disabled"), true, `expected inputs disabled for ${role}`);
    assert.equal(screen.queryByRole("button", { name: "Save video brand kit" }), null);
    screen.getByText(/Only workspace owners and admins can edit the video brand kit/);
    cleanup();
  }
});

test("shows inline error when saving fails or initial load returned a non-404 error", async () => {
  renderSection({
    loadError: "The video brand service is temporarily unavailable.",
    onSave: async () => ({ ok: false, error: "Invalid canvas hex color." }),
  });

  screen.getByText("The video brand service is temporarily unavailable.");

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save video brand kit" }));
  });

  screen.getByText("Invalid canvas hex color.");
});
