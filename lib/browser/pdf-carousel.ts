/**
 * Browser-side PDF carousel inspection and slide rasterization built on pdfjs-dist.
 * Reads exact page counts, generates slide-1 cover thumbnails for visual PDF cards,
 * and converts 2-10 page PDF carousels into crisp 1080px PNG slide files for
 * Instagram, Facebook, and Threads.
 */

export interface PdfInspection {
  pageCount: number;
  coverDataUrl: string | null;
}

export const CAROUSEL_PDF_MIN_PAGES = 2;
export const CAROUSEL_PDF_MAX_PAGES = 10;

const inspectionCache = new Map<string, PdfInspection>();
const inflightInspections = new Map<string, Promise<PdfInspection>>();

type PdfJsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((mod) => {
      if (typeof window !== "undefined" && mod.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfjsPromise;
}

/** True when a PDF has 2 to 10 pages and can publish as an image carousel on Instagram, Facebook, and Threads. */
export function isCarouselPageCount(pageCount: number | null | undefined): boolean {
  return typeof pageCount === "number" && pageCount >= CAROUSEL_PDF_MIN_PAGES && pageCount <= CAROUSEL_PDF_MAX_PAGES;
}

export function getCachedPdfInspection(mediaId: string): PdfInspection | undefined {
  return inspectionCache.get(mediaId);
}

export function seedPdfInspectionCache(mediaId: string, info: PdfInspection): void {
  inspectionCache.set(mediaId, info);
}

async function renderPageToCanvas(
  pdfDoc: Awaited<ReturnType<PdfJsModule["getDocument"]>["promise"]>,
  pageNumber: number,
  targetWidth: number,
): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined") return null;
  const page = await pdfDoc.getPage(pageNumber);
  try {
    const baseViewport = page.getViewport({ scale: 1 });
    if (baseViewport.width <= 0 || baseViewport.height <= 0) return null;
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas;
  } finally {
    page.cleanup();
  }
}

/** Reads exact page count and optional cover thumbnail from raw PDF bytes. */
export async function inspectPdfBytes(bytes: Uint8Array, renderCover = true): Promise<PdfInspection> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes.slice() });
  const pdfDoc = await loadingTask.promise;
  try {
    const pageCount = pdfDoc.numPages;
    let coverDataUrl: string | null = null;
    if (renderCover && pageCount >= 1) {
      const canvas = await renderPageToCanvas(pdfDoc, 1, 320);
      if (canvas) {
        try {
          coverDataUrl = canvas.toDataURL("image/jpeg", 0.82);
        } catch {
          coverDataUrl = null;
        }
      }
    }
    return { pageCount, coverDataUrl };
  } finally {
    await loadingTask.destroy();
  }
}

/** Inspects a local File selected by the user before or right after upload. */
export async function inspectPdfFile(file: File): Promise<PdfInspection> {
  const buffer = await file.arrayBuffer();
  return inspectPdfBytes(new Uint8Array(buffer), true);
}

/** Inspects a PDF already stored on the Media Server (cached per mediaId for the session). */
export async function inspectPdfMedia(mediaId: string, previewUrl: string, signal?: AbortSignal): Promise<PdfInspection> {
  const cached = inspectionCache.get(mediaId);
  if (cached) return cached;

  const existing = inflightInspections.get(mediaId);
  if (existing) return existing;

  const task = (async () => {
    const response = await fetch(previewUrl, { signal, credentials: "same-origin" });
    if (!response.ok) {
      throw new Error(`Could not inspect PDF (${response.status}).`);
    }
    const buffer = await response.arrayBuffer();
    const info = await inspectPdfBytes(new Uint8Array(buffer), true);
    inspectionCache.set(mediaId, info);
    return info;
  })();

  inflightInspections.set(mediaId, task);
  try {
    return await task;
  } finally {
    inflightInspections.delete(mediaId);
  }
}

function cleanSlideStem(fileName: string): string {
  const stripped = fileName.replace(/\.pdf$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return (stripped || "carousel").slice(0, 64);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode PDF page as PNG."));
      },
      "image/png",
    );
  });
}

/**
 * Renders every page of a carousel PDF from the Media Server into crisp 1080px-wide PNG File objects
 * ready to upload as carousel slides for Instagram, Facebook, and Threads.
 */
export async function renderPdfMediaToPngFiles(
  previewUrl: string,
  baseFileName: string,
  options?: {
    targetWidth?: number;
    maxPages?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<File[]> {
  const targetWidth = options?.targetWidth ?? 1080;
  const maxPages = options?.maxPages ?? CAROUSEL_PDF_MAX_PAGES;
  const response = await fetch(previewUrl, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Could not download PDF for slide conversion (${response.status}).`);
  }
  const buffer = await response.arrayBuffer();
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;
  try {
    const total = pdfDoc.numPages;
    if (total < CAROUSEL_PDF_MIN_PAGES) {
      throw new Error(`This PDF has only ${total} page. Instagram, Facebook, and Threads carousels require at least 2 slides.`);
    }
    if (total > maxPages) {
      throw new Error(`This PDF has ${total} pages. Instagram, Facebook, and Threads carousels allow at most ${maxPages} slides.`);
    }
    const stem = cleanSlideStem(baseFileName);
    const files: File[] = [];
    for (let pageIndex = 1; pageIndex <= total; pageIndex++) {
      const canvas = await renderPageToCanvas(pdfDoc, pageIndex, targetWidth);
      if (!canvas) {
        throw new Error("This browser could not render PDF slides onto a canvas.");
      }
      const blob = await canvasToPngBlob(canvas);
      const padded = String(pageIndex).padStart(2, "0");
      files.push(new File([blob], `${stem}-slide-${padded}.png`, { type: "image/png" }));
      options?.onProgress?.(pageIndex, total);
    }
    return files;
  } finally {
    await loadingTask.destroy();
  }
}
