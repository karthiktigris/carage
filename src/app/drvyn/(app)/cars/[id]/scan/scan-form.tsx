"use client";

import { useActionState, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { SCAN_KINDS, SCAN_KIND_LABEL, type Proposal, type ScanKind } from "@/lib/drvyn/scan";
import { formatDate } from "@/lib/format";
import { applyScan, scanDocument, type ScanState } from "./actions";

const MAX_SIDE = 2000;
const MAX_FILES = 3;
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

async function prepare(picked: File[]): Promise<File[]> {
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
  return out.slice(0, MAX_FILES);
}

const FUEL_LABEL: Record<string, string> = { petrol: "Petrol", diesel: "Diesel", cng: "CNG", lpg: "LPG", electric: "Electric", hybrid: "Hybrid" };

function show(p: Proposal, value: string | null) {
  if (!value) return "Not set";
  if (p.field.endsWith("_on")) return formatDate(value);
  if (p.field === "fuel_type") return FUEL_LABEL[value] ?? value;
  return value;
}

export function ScanForm({ carId, initialKind }: { carId: string; initialKind: ScanKind }) {
  const [kind, setKind] = useState<ScanKind>(initialKind);
  const [state, formAction, pending] = useActionState<ScanState, FormData>(scanDocument, {});
  const [preparing, setPreparing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = pending || preparing;

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    const form = formRef.current;
    if (picked.length === 0 || !form) return;
    setPreparing(true);
    const files = await prepare(picked);
    setPreparing(false);
    const fd = new FormData();
    fd.set("carId", carId);
    fd.set("kind", kind);
    for (const file of files) fd.append("file", file);
    e.target.value = "";
    formAction(fd);
  }

  const review = !busy && state.kind === kind ? state.review : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What are you scanning?">
        {SCAN_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${kind === k ? "border-primary bg-surface text-primary" : "border-line text-ink"}`}
          >
            {SCAN_KIND_LABEL[k].title}
          </button>
        ))}
      </div>

      <form ref={formRef} className="card flex flex-col gap-3 p-4" onSubmit={(e) => e.preventDefault()}>
        <p className="text-sm text-muted">
          {SCAN_KIND_LABEL[kind].hint}. You can pick up to {MAX_FILES} photos, like the front and back.
        </p>
        <label className={`btn-primary ${busy ? "pointer-events-none opacity-60" : ""}`}>
          <Icon name="camera" size={20} />
          {preparing ? "Preparing…" : pending ? "Reading…" : "Take a photo or choose a file"}
          <input type="file" accept="image/*,application/pdf" multiple className="sr-only" onChange={onFile} disabled={busy} />
        </label>
        {pending && <p className="text-sm text-muted">This takes a few seconds.</p>}
        {!busy && state.error && state.kind === kind && (
          <p role="alert" className="text-sm font-medium text-danger-ink">
            {state.error}
          </p>
        )}
        {!busy && state.error && !state.kind && (
          <p role="alert" className="text-sm font-medium text-danger-ink">
            {state.error}
          </p>
        )}
      </form>

      {review && (
        <form action={applyScan} className="card flex flex-col gap-3 p-4">
          <input type="hidden" name="carId" value={carId} />
          <h2 className="text-lg font-semibold">Check what we read</h2>
          {review.warnings.map((w) => (
            <p key={w} className="rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">
              {w}
            </p>
          ))}
          {review.proposals.length === 0 ? (
            <p className="text-sm text-muted">Nothing new to save from this one. Your car&apos;s details already match.</p>
          ) : (
            review.proposals.map((p) => (
              <label key={p.field} className="flex items-start gap-3 border-t border-line pt-3">
                <input type="checkbox" name={`use_${p.field}`} defaultChecked={p.checked} className="mt-1 size-5" />
                <span className="flex flex-1 flex-col gap-1">
                  <span className="font-semibold">{p.label}</span>
                  <input
                    name={p.field}
                    defaultValue={p.value}
                    type={p.field.endsWith("_on") ? "date" : "text"}
                    className="field num"
                    aria-label={p.label}
                  />
                  <span className="text-xs text-muted">Now: {show(p, p.current)}</span>
                  {p.note && <span className="text-xs text-muted">{p.note}</span>}
                </span>
              </label>
            ))
          )}
          {review.facts.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-sm">
              {review.facts.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="num">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {review.proposals.length > 0 && <button className="btn-primary">Save ticked details</button>}
        </form>
      )}
    </div>
  );
}
