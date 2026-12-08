import { LIBRARY_FOLDERS, type LibraryFile, type LibraryFolder, type LibraryLocation, type MediaLibrary } from "@/lib/browser/app-bridge";
import { isInFolder } from "@/lib/browser/library-rules";
import type { LogoColour } from "@/lib/geekapi/library-types";
import type { AccountRule } from "@/lib/geekapi/library-types";
import { accountPlatformWords } from "@/lib/words";

/**
 * Each account's logo files (plans/workflow-ready-to-test.md Step 2a, Phase E; Jeff, 7 Dec 2026: "different sizes and formats are
 * required depending on Account"): the chosen white and black logos drawn at the size and in the format each kind of account's rule
 * names, made by the page itself (the same in the Geek-Social-v2 window and in Chrome, both Chromium) and written into the library's
 * Logos folder.
 */

/** Every file in the logos folder the person chose, and the folders below it, or why it cannot be read. */
export async function listLogosFolder(
  library: Pick<MediaLibrary, "list">,
  location: LibraryLocation,
  folder: string,
): Promise<{ kind: "listed"; files: LibraryFile[] } | { kind: "missing"; why: string }> {
  const top = folder.split("/")[0]!;
  if (!(LIBRARY_FOLDERS as readonly string[]).includes(top)) return { kind: "missing", why: `The logos folder "${folder}" is not inside a folder the library reads. Choose it again.` };
  const answer = await library.list(location, top as LibraryFolder);
  if (answer.kind === "missing") return answer;
  return { kind: "listed", files: answer.files.filter((file) => isInFolder(file.libraryName, folder)) };
}

/** The navy every Ad is drawn on: what the white logo sits on in a JPEG, which has no transparency. */
export const NAVY = "#0B162A";

/** How much of the file's width and height the logo may take, centred: a margin is kept round it, as a profile picture needs. */
const FILL = 0.8;

export interface LogoFile {
  accountKind: string;
  colour: LogoColour;
  width: number;
  height: number;
  format: "png" | "jpeg";
  /** Its name in the folder it is written to. */
  name: string;
}

/** A logo file's name: the account, the colour and the size, such as "LinkedIn Page white logo 300x300.png". */
export function logoFileName(accountKind: string, colour: LogoColour, width: number, height: number, format: "png" | "jpeg"): string {
  return `${accountPlatformWords(accountKind)} ${colour} logo ${width}x${height}.${format === "png" ? "png" : "jpg"}`;
}

/** Every logo file the rules call for, for each colour chosen, in the rules' order, white before black. */
export function logoFilesWanted(rules: readonly AccountRule[], colours: readonly LogoColour[]): LogoFile[] {
  return rules.flatMap((rule) =>
    colours.map((colour) => ({
      accountKind: rule.accountKind,
      colour,
      width: rule.logoWidth,
      height: rule.logoHeight,
      format: rule.logoFormat,
      name: logoFileName(rule.accountKind, colour, rule.logoWidth, rule.logoHeight, rule.logoFormat),
    })),
  );
}

/**
 * An SVG whose root has no width or height (or a percentage) given them from its viewBox, so the browser draws it at its own shape
 * rather than at its default 300 by 150. An SVG with both, or with no viewBox to take them from, is left as it is.
 */
export function sizedSvg(svg: string): string {
  const root = /<svg\b[^>]*>/i.exec(svg);
  if (!root) return svg;
  const tag = root[0];
  const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  const sized = (name: string) => {
    const found = attribute(name);
    const value = found ? (found[2] ?? found[3] ?? "").trim() : "";
    return value !== "" && !value.endsWith("%");
  };
  if (sized("width") && sized("height")) return svg;
  const box = attribute("viewBox");
  const parts = (box ? (box[2] ?? box[3] ?? "") : "").trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || !parts.every(Number.isFinite) || parts[2]! <= 0 || parts[3]! <= 0) return svg;
  const withoutSize = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
  const next = withoutSize.replace(/^<svg\b/i, `<svg width="${parts[2]}" height="${parts[3]}"`);
  return svg.slice(0, root.index) + next + svg.slice(root.index + tag.length);
}

/** Where a picture of `width` by `height` is drawn inside a file of `boxWidth` by `boxHeight`: as large as fits within the margin, centred. */
export function fitInside(width: number, height: number, boxWidth: number, boxHeight: number): { x: number; y: number; width: number; height: number } {
  const scale = Math.min((boxWidth * FILL) / width, (boxHeight * FILL) / height);
  const drawnWidth = width * scale;
  const drawnHeight = height * scale;
  return { x: (boxWidth - drawnWidth) / 2, y: (boxHeight - drawnHeight) / 2, width: drawnWidth, height: drawnHeight };
}

/**
 * Draws one logo file from the chosen logo's own file: an SVG as SVG (sized from its viewBox when it has no size), any other image
 * as the browser decodes it (AVIF and WebP included). A PNG keeps transparency; a JPEG has none, so the white logo is set on navy and
 * the black on white. Only in a browser.
 */
export async function drawLogoFile(logo: Blob, file: LogoFile): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(file.width, file.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw a logo file.");
  if (file.format === "jpeg") {
    context.fillStyle = file.colour === "white" ? NAVY : "#FFFFFF";
    context.fillRect(0, 0, file.width, file.height);
  }

  if (logo.type === "image/svg+xml") {
    const url = URL.createObjectURL(new Blob([sizedSvg(await logo.text())], { type: "image/svg+xml" }));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error("The logo's SVG has no size to draw it at.");
      const at = fitInside(image.naturalWidth, image.naturalHeight, file.width, file.height);
      context.drawImage(image, at.x, at.y, at.width, at.height);
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    const bitmap = await createImageBitmap(logo);
    try {
      const at = fitInside(bitmap.width, bitmap.height, file.width, file.height);
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, at.x, at.y, at.width, at.height);
    } finally {
      bitmap.close();
    }
  }

  const made = await canvas.convertToBlob(file.format === "png" ? { type: "image/png" } : { type: "image/jpeg", quality: 0.92 });
  return new Uint8Array(await made.arrayBuffer());
}
