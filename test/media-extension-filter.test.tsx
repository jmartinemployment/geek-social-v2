import "@/test/set-env";
import "@/test/dom";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MediaPickerField, mediaExtensionOf } from "@/components/planner/MediaPickerField";
import { ToastProvider } from "@/components/Toaster";
import type { MediaItem } from "@/lib/geekapi/runs/types";

afterEach(cleanup);

const sampleMedia: MediaItem[] = [
  { mediaId: "m-png", kind: "source", contentType: "image/png", bytes: 1000, name: "promo.png", createdAt: "2026-12-26T10:00:00Z" },
  { mediaId: "m-jpg", kind: "source", contentType: "image/jpeg", bytes: 1000, name: "hero.jpeg", createdAt: "2026-12-26T09:00:00Z" },
  { mediaId: "m-webp", kind: "source", contentType: "image/webp", bytes: 1000, name: "banner.webp", createdAt: "2026-12-26T08:00:00Z" },
  { mediaId: "m-svg", kind: "source", contentType: "image/svg+xml", bytes: 500, name: "logo.svg", createdAt: "2026-12-26T07:00:00Z" },
  { mediaId: "m-mp4", kind: "source", contentType: "video/mp4", bytes: 5000, name: "reel.mp4", createdAt: "2026-12-26T10:00:00Z" },
  { mediaId: "m-mov", kind: "source", contentType: "video/quicktime", bytes: 5000, name: "clip.mov", createdAt: "2026-12-26T09:00:00Z" },
  { mediaId: "m-pdf", kind: "source", contentType: "application/pdf", bytes: 3000, name: "deck.pdf", createdAt: "2026-12-26T10:00:00Z" },
];

describe("MediaPickerField extension filtering", () => {
  it("normalizes canonical extensions from MIME type and filename", () => {
    assert.equal(mediaExtensionOf({ name: "a.JPEG", contentType: "image/jpeg" }), "jpg");
    assert.equal(mediaExtensionOf({ name: "a.png", contentType: "image/png" }), "png");
    assert.equal(mediaExtensionOf({ name: "a.mov", contentType: "video/quicktime" }), "mov");
    assert.equal(mediaExtensionOf({ name: "a.mp4", contentType: "video/mp4" }), "mp4");
    assert.equal(mediaExtensionOf({ name: "a.webm", contentType: "video/webm" }), "webm");
    assert.equal(mediaExtensionOf({ name: "a.pdf", contentType: "application/pdf" }), "pdf");
  });

  it("filters image dropdown by extension and excludes SVG logos", () => {
    render(
      <ToastProvider>
        <MediaPickerField kind="image" allMedia={sampleMedia} onMediaAdded={() => {}} value="" onChange={() => {}} />
      </ToastProvider>,
    );

    const fileSelect = screen.getByLabelText(/Image file/) as HTMLSelectElement;
    // SVG logo excluded; png, jpg, webp shown
    assert.equal(fileSelect.options.length, 4);
    assert.ok(!Array.from(fileSelect.options).some((o) => o.textContent?.includes("logo.svg")));

    // Filter to .png only
    const extSelect = screen.getByLabelText("Filter by file extension");
    fireEvent.change(extSelect, { target: { value: "png" } });
    assert.equal(fileSelect.options.length, 2);
    assert.ok(fileSelect.options[1].textContent?.includes("[PNG] promo.png"));

    // Filter to .jpg / .jpeg only
    fireEvent.change(extSelect, { target: { value: "jpg" } });
    assert.equal(fileSelect.options.length, 2);
    assert.ok(fileSelect.options[1].textContent?.includes("[JPG] hero.jpeg"));
  });

  it("filters video dropdown by .mp4 vs .mov", () => {
    render(
      <ToastProvider>
        <MediaPickerField kind="video" allMedia={sampleMedia} onMediaAdded={() => {}} value="" onChange={() => {}} />
      </ToastProvider>,
    );

    const fileSelect = screen.getByLabelText(/Video file/) as HTMLSelectElement;
    assert.equal(fileSelect.options.length, 3);

    const extSelect = screen.getByLabelText("Filter by file extension");
    fireEvent.change(extSelect, { target: { value: "mp4" } });
    assert.equal(fileSelect.options.length, 2);
    assert.ok(fileSelect.options[1].textContent?.includes("[MP4] reel.mp4"));

    fireEvent.change(extSelect, { target: { value: "mov" } });
    assert.equal(fileSelect.options.length, 2);
    assert.ok(fileSelect.options[1].textContent?.includes("[MOV] clip.mov"));
  });
});
