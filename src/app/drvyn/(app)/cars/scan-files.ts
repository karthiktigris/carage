"use client";

// Getting photos and PDFs ready to send for reading, in the browser.

const MAX_SIDE = 2000;
export const SCAN_PICK_MAX = 3;
const PDF_PAGES = 2;

function canvasToJpeg(canvas: HTMLCanvasElement, name: string): Promise<File | null> {
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob ? new File([blob], name, { type: "image/jpeg" }) : null), "image/jpeg", 0.85),
  );
}

/** Phone photos are large; shrink them to a size that reads well and uploads fast. */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return (await canvasToJpeg(canvas, "scan.jpg")) ?? file;
  } catch {
    return file;
  }
}

/** Turns the first pages of a PDF into photos, so any reading service can take them. */
async function pdfToImages(file: File): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pages: File[] = [];
  try {
    const doc = await task.promise;
    for (let n = 1; n <= Math.min(doc.numPages, PDF_PAGES); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(base.width, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const jpeg = await canvasToJpeg(canvas, `page-${n}.jpg`);
      if (jpeg) pages.push(jpeg);
    }
  } finally {
    await task.destroy();
  }
  return pages;
}

/** Shrinks photos and turns PDFs into page photos, ready to send for reading. */
export async function prepareScanFiles(picked: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const file of picked) {
    if (file.type === "application/pdf") {
      try {
        out.push(...(await pdfToImages(file)));
      } catch {
        out.push(file); // let the server say it can't read it
      }
    } else out.push(await shrinkImage(file));
  }
  return out.slice(0, SCAN_PICK_MAX);
}
