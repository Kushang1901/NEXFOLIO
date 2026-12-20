"use client";

let pdfjsPromise = null;

/**
 * Lazily loads pdfjs-dist once on the client and configures its local worker.
 * Returns a cached promise so concurrent calls never race or fail with
 * "PDF engine is initializing".
 */
export function loadPdfJs() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("PDF engine can only run in the browser."));
  }
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist")
      .then((pdfjs) => {
        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        }
        return pdfjs;
      })
      .catch((err) => {
        pdfjsPromise = null;
        throw err;
      });
  }
  return pdfjsPromise;
}

/**
 * Opens a PDF document from an ArrayBuffer without detaching the caller's buffer.
 * Also attaches a safe `cleanup()` / `loadingTask` reference so callers can
 * cleanly release worker resources via `closePdfDocument(pdf)`.
 */
const pdfTaskMap = new WeakMap();

export async function openPdfDocument(pdfjsLib, arrayBuffer) {
  const safeCopy = new Uint8Array(arrayBuffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: safeCopy,
    useSystemFonts: true,
    isEvalSupported: false,
  });
  const pdf = await loadingTask.promise;
  pdfTaskMap.set(pdf, loadingTask);
  return pdf;
}

/**
 * Safely cleans up a PDF.js document proxy and its underlying loading task.
 * Works across pdfjs-dist v4/v5/v6 where `PDFDocumentProxy.destroy()` was removed.
 */
export async function closePdfDocument(pdf) {
  if (!pdf) return;
  try {
    if (typeof pdf.cleanup === "function") {
      await pdf.cleanup();
    }
  } catch {
    // ignore cleanup errors
  }
  try {
    const loadingTask = pdfTaskMap.get(pdf);
    if (loadingTask && typeof loadingTask.destroy === "function") {
      await loadingTask.destroy();
    } else if (typeof pdf.destroy === "function") {
      await pdf.destroy();
    }
  } catch {
    // ignore destroy errors
  } finally {
    pdfTaskMap.delete(pdf);
  }
}

/**
 * Renders a PDF.js page onto a new HTMLCanvasElement.
 * Uses `canvas` parameter (recommended by pdfjs-dist v5/v6) and optionally
 * fills with white first so transparent pages don't turn black in JPEG exports.
 */
export async function renderPageToCanvas(
  page,
  { scale = 2.0, fillWhite = false, maxDimension = 4096 } = {}
) {
  let viewport = page.getViewport({ scale });

  // Prevent browser canvas crashes on unusually huge page sizes
  if (viewport.width > maxDimension || viewport.height > maxDimension) {
    const clampedScale =
      scale *
      Math.min(maxDimension / viewport.width, maxDimension / viewport.height);
    viewport = page.getViewport({ scale: clampedScale });
  }

  const width = Math.max(1, Math.floor(viewport.width));
  const height = Math.max(1, Math.floor(viewport.height));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d", { alpha: !fillWhite });
  if (!context) {
    throw new Error("Could not initialize 2D canvas context.");
  }

  if (fillWhite) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }

  await page.render({
    canvas,
    viewport,
    background: fillWhite ? "#ffffff" : undefined,
  }).promise;

  return { canvas, viewport };
}

/**
 * Converts a canvas to a Blob reliably (falls back to dataURL if needed).
 */
export function canvasToBlob(canvas, type = "image/png", quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode image as ${type}.`));
        }
      },
      type,
      quality
    );
  });
}

/**
 * Triggers a browser download for a Blob and revokes the object URL shortly after.
 */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Triggers a browser download for a data URL.
 */
export function downloadDataUrl(dataUrl, fileName) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Formats byte counts into human-readable strings (B, KB, MB).
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Checks whether a File object appears to be a PDF.
 */
export function isPdfFile(file) {
  return Boolean(
    file &&
      (file.type === "application/pdf" ||
        (file.name && file.name.toLowerCase().endsWith(".pdf")))
  );
}

/**
 * Checks whether a File object is a supported image.
 */
export function isImageFile(file) {
  if (!file) return false;
  const validTypes = [
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/svg+xml",
  ];
  return (
    validTypes.includes(file.type) ||
    /\.(jpg|jpeg|png|webp|gif|bmp|svg)$/i.test(file.name || "")
  );
}

/**
 * Returns a user-friendly error message for common PDF failures.
 */
export function getPdfErrorMessage(err, fallback = "Failed to process PDF.") {
  const name = err?.name || "";
  const msg = (err?.message || "").toLowerCase();
  if (
    name === "PasswordException" ||
    msg.includes("password") ||
    msg.includes("encrypted")
  ) {
    return "This PDF is password-protected or encrypted. Please unlock it first and try again.";
  }
  if (
    name === "InvalidPDFException" ||
    msg.includes("invalid pdf") ||
    msg.includes("corrupt")
  ) {
    return "This file appears to be corrupted or is not a valid PDF document.";
  }
  if (msg.includes("worker") || msg.includes("fetch")) {
    return "Failed to load the PDF engine worker. Please refresh the page and try again.";
  }
  return err?.message || fallback;
}
